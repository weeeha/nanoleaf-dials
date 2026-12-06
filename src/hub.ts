/**
 * The hub owns every light: what state each one is in, and the queue of
 * changes waiting to be sent. Actions (dials and keys) only talk to the hub,
 * never to a light directly.
 *
 * A "target" is a room ("room:Studio") or one light's Apple Home id. A missing
 * target, or the old "all", means the Studio: a dial never reaches every light
 * in the home by accident. Changes to a room set the same absolute value on
 * each light in it, so the room never drifts apart.
 */
import { clamp, wrapHue } from "./feel.js";
import type { Api, Listed, LightRef, StatePatch } from "./homeclaw.js";
import { CT_MAX, CT_MIN, CT_STEP, hueSatToKelvin, kelvinToHueSat } from "./whites.js";

export type HubDeps = {
  api: Api;
  now?: () => number;
  log?: (message: string) => void;
};

export type LightState = {
  on: boolean;
  /** 0..100 */
  brightness: number;
  /** 0..360 */
  hue: number;
  /** 0..100 */
  sat: number;
  /** The white the hue and saturation stand for, in Kelvin (last one, if in colour). */
  ct: number;
  /** "ct" when the hue and saturation are one of our whites, "hs" for a colour. */
  colorMode: "ct" | "hs";
};

/** What a dial can ask for: a plain patch, or a white given in Kelvin. */
export type Change = StatePatch & { ct?: number };

export type Summary = {
  /** Lights in this target. */
  total: number;
  /** Of those, how many Apple Home can reach. */
  reachable: number;
  /** True when HomeClaw itself did not answer the last time it was asked. */
  homeclawDown: boolean;
  on: boolean;
  brightness: number;
  ct: number;
  ctMin: number;
  ctMax: number;
  hue: number;
  sat: number;
  colorMode: "ct" | "hs";
};

type Entry = {
  ref: LightRef;
  state: LightState;
  /** False until hue and saturation were read once. */
  colorKnown: boolean;
  reachable: boolean;
  /** Changes not sent yet. Newer values overwrite older ones for the same key. */
  pending: StatePatch;
  busy: boolean;
  lastWrite: number;
  /** When a dial last showed this light; colour is only read for those. */
  watchedAt: number;
};

export const STUDIO = "room:Studio";
const ROOM = "room:";

/** `list` is cheap (HomeClaw keeps the values), so this is mostly about CPU. */
const POLL_EVERY_S = 8;
/** `get` asks the light itself and takes about 2 s. */
const COLOR_EVERY_S = 60;
/** Only read colour for lights a dial showed in the last few minutes. */
const WATCH_MS = 5 * 60_000;
/** After a write, wait this long before trusting a read again. */
const SETTLE_MS = 2500;

/** The target a setting really means: missing and "all" are the Studio. */
export function normalizeTarget(target: string | undefined): string {
  return !target || target === "all" ? STUDIO : target;
}

export class Hub {
  private readonly entries = new Map<string, Entry>();
  private readonly listeners = new Set<() => void>();
  private readonly errors = new Map<string, string>();
  private readonly now: () => number;
  private readonly log: (message: string) => void;
  private homeclawDown = false;
  private visible = 0;
  private seconds = 0;
  private timer?: ReturnType<typeof setInterval>;

  constructor(private readonly deps: HubDeps) {
    this.now = deps.now ?? Date.now;
    this.log = deps.log ?? (() => {});
  }

  /** Read the lights once, then start the background loop. */
  async start(): Promise<void> {
    await this.pollList();
    // The Studio is what the dials show by default: have its colour right away.
    for (const e of this.group(STUDIO)) e.watchedAt = this.now();
    await this.pollColors(true);
    const studio = this.group(STUDIO).map((e) => e.ref.name);
    this.log(`${this.entries.size} Nanoleaf lights in Apple Home; Studio: ${studio.join(", ") || "none"}`);
    this.timer = setInterval(() => void this.tick(), 1000);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  /** Actions call these so the hub only polls while something is on screen. */
  retain(): void {
    this.visible++;
  }
  release(): void {
    this.visible = Math.max(0, this.visible - 1);
  }

  /** The "Lights" dropdown: the Studio first, then each light with its room. */
  targets(): { value: string; label: string }[] {
    const sorted = [...this.entries.values()].sort(
      (a, b) => a.ref.room.localeCompare(b.ref.room) || a.ref.name.localeCompare(b.ref.name)
    );
    const lights = sorted.map((e) => ({
      value: e.ref.id,
      label: `${e.ref.name} (${e.ref.room || "no room"})`,
    }));
    return [{ value: STUDIO, label: "Studio" }, ...lights];
  }

  labelFor(target: string | undefined): string {
    const t = normalizeTarget(target);
    if (t.startsWith(ROOM)) return t.slice(ROOM.length);
    return this.entries.get(t)?.ref.name ?? "Nanoleaf";
  }

  summary(target: string | undefined): Summary {
    const group = this.group(target);
    const at = this.now();
    for (const e of group) e.watchedAt = at;
    const live = group.filter((e) => e.reachable);
    const pool = live.length ? live : group;
    const first = pool[0]?.state;
    const avg = (pick: (s: LightState) => number) =>
      pool.length ? pool.reduce((sum, e) => sum + pick(e.state), 0) / pool.length : 0;
    return {
      total: group.length,
      reachable: live.length,
      homeclawDown: this.homeclawDown,
      on: pool.some((e) => e.state.on),
      brightness: Math.round(avg((s) => s.brightness)),
      ct: Math.round(avg((s) => s.ct) / CT_STEP) * CT_STEP,
      ctMin: CT_MIN,
      ctMax: CT_MAX,
      hue: first?.hue ?? 0,
      sat: first?.sat ?? 0,
      colorMode: first?.colorMode ?? "ct",
    };
  }

  /** Turn a dial: move one value by `delta`, and wake the lights if they are off. */
  adjust(target: string | undefined, key: "brightness" | "ct" | "hue", delta: number): void {
    const s = this.summary(target);
    const change: Change = {};
    if (key === "brightness") change.brightness = clamp(s.brightness + delta, 1, 100);
    if (key === "ct") change.ct = clamp(Math.round((s.ct + delta) / CT_STEP) * CT_STEP, CT_MIN, CT_MAX);
    if (key === "hue") {
      change.hue = wrapHue(s.hue + delta);
      // A hue on a nearly white light is invisible, so give it colour.
      if (s.sat < 30) change.sat = 100;
    }
    if (!s.on) change.on = true;
    this.apply(target, change);
  }

  toggle(target: string | undefined): void {
    this.apply(target, { on: !this.summary(target).on });
  }

  /** Set values now on screen (optimistic) and queue them for the lights. */
  apply(target: string | undefined, change: Change): void {
    const { ct, ...patch } = change;
    if (ct !== undefined) Object.assign(patch, kelvinToHueSat(ct));
    for (const entry of this.group(target)) {
      Object.assign(entry.pending, patch);
      Object.assign(entry.state, patch);
      if (ct !== undefined) {
        entry.state.ct = clamp(ct, CT_MIN, CT_MAX);
        entry.state.colorMode = "ct";
      } else if (patch.hue !== undefined || patch.sat !== undefined) {
        entry.state.colorMode = "hs";
      }
      void this.flush(entry);
    }
    this.emit();
  }

  /** One second of background work. Public so tests can drive time by hand. */
  async tick(): Promise<void> {
    this.seconds++;
    if (this.visible === 0) return;
    if (this.seconds % POLL_EVERY_S === 0) await this.pollList();
    if (this.seconds % COLOR_EVERY_S === 0) await this.pollColors(false);
  }

  private group(target: string | undefined): Entry[] {
    const t = normalizeTarget(target);
    if (t.startsWith(ROOM)) {
      const room = t.slice(ROOM.length);
      return [...this.entries.values()].filter((e) => e.ref.room === room);
    }
    const one = this.entries.get(t);
    return one ? [one] : [];
  }

  private settled(entry: Entry): boolean {
    return !entry.busy && this.now() - entry.lastWrite >= SETTLE_MS && Object.keys(entry.pending).length === 0;
  }

  /** Power, brightness, room and reachability for every light, in one cheap call. */
  private async pollList(): Promise<void> {
    let listed: Listed[];
    try {
      listed = await this.deps.api.list();
    } catch (err) {
      this.report("list", err);
      if (!this.homeclawDown) {
        this.homeclawDown = true;
        this.emit();
      }
      return;
    }
    this.errors.delete("list");
    this.homeclawDown = false;
    const seen = new Set<string>();
    for (const l of listed) {
      seen.add(l.id);
      const ref = { id: l.id, name: l.name, room: l.room };
      const entry = this.entries.get(l.id);
      if (!entry) {
        this.entries.set(l.id, {
          ref,
          state: { on: l.on, brightness: l.brightness, hue: 0, sat: 0, ct: CT_MAX, colorMode: "ct" },
          colorKnown: false,
          reachable: l.reachable,
          pending: {},
          busy: false,
          lastWrite: 0,
          watchedAt: 0,
        });
        continue;
      }
      entry.ref = ref;
      entry.reachable = l.reachable;
      // A dial may have moved while the read was in flight: keep the newer value.
      if (this.settled(entry)) {
        entry.state.on = l.on;
        entry.state.brightness = l.brightness;
      }
    }
    for (const id of [...this.entries.keys()]) if (!seen.has(id)) this.entries.delete(id);
    this.emit();
  }

  /** Hue and saturation, only for lights a dial is showing (each read is slow). */
  private async pollColors(force: boolean): Promise<void> {
    const at = this.now();
    const wanted = [...this.entries.values()].filter(
      (e) => e.reachable && at - e.watchedAt < WATCH_MS && (force || this.settled(e))
    );
    let changed = false;
    await Promise.all(
      wanted.map(async (entry) => {
        try {
          const { hue, sat } = await this.deps.api.readColor(entry.ref.id);
          this.errors.delete(entry.ref.id);
          if (!this.settled(entry) && entry.colorKnown) return;
          entry.state.hue = hue;
          entry.state.sat = sat;
          const kelvin = hueSatToKelvin(hue, sat);
          entry.state.colorMode = kelvin === null ? "hs" : "ct";
          if (kelvin !== null) entry.state.ct = kelvin;
          entry.colorKnown = true;
          changed = true;
        } catch (err) {
          this.report(entry.ref.id, err, entry.ref.name);
        }
      })
    );
    if (changed) this.emit();
  }

  /** Send whatever is queued for one light, one batch at a time. */
  private async flush(entry: Entry): Promise<void> {
    if (entry.busy) return;
    entry.busy = true;
    try {
      while (Object.keys(entry.pending).length > 0) {
        const patch = entry.pending;
        entry.pending = {};
        entry.lastWrite = this.now();
        await this.deps.api.setState(entry.ref.id, patch);
        entry.reachable = true;
        entry.lastWrite = this.now();
      }
      this.errors.delete(entry.ref.id);
    } catch (err) {
      entry.pending = {};
      entry.lastWrite = this.now();
      this.report(entry.ref.id, err, entry.ref.name);
      this.emit();
    } finally {
      entry.busy = false;
    }
  }

  /** Log a failure once per cause, not on every poll. */
  private report(key: string, err: unknown, name?: string): void {
    const message = (err as Error).message;
    if (this.errors.get(key) === message) return;
    this.errors.set(key, message);
    this.log(name ? `${name}: ${message}` : message);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}
