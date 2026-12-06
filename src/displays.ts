/**
 * Brightness of the Mac's displays, through the small `displays` helper in
 * bin/ (native/displays.swift). It uses the same macOS call as the brightness
 * keys, so it works for displays macOS dims itself: built-in panels, Apple
 * displays and LG UltraFine. Each call takes a few milliseconds.
 */
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type Display = { id: number; main: boolean; brightness: number };

/** bin/displays, next to bin/plugin.js. */
export const HELPER =
  process.env.DISPLAYS_HELPER ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "displays");

export type Runner = (args: string[]) => Promise<string>;

export const runHelper: Runner = (args) =>
  new Promise((resolve, reject) => {
    execFile(HELPER, args, { timeout: 4000 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`displays ${args[0]}: ${(stderr || stdout || err.message).toString().trim()}`));
      else resolve(stdout.toString());
    });
  });

export function parseDisplays(output: string): Display[] {
  const raw = JSON.parse(output);
  if (!Array.isArray(raw)) throw new Error("displays: unexpected output");
  return raw.map((d: any) => ({ id: Number(d.id), main: d.main === true, brightness: Number(d.brightness) }));
}

/** The level the dial shows: the main display's, else the first one's. */
export function levelOf(displays: Display[]): number | null {
  const pick = displays.find((d) => d.main) ?? displays[0];
  return pick ? pick.brightness : null;
}

export type DisplaysApi = {
  read(): Promise<Display[]>;
  /** Set every dimmable display to one level, 0..100. */
  setAll(level: number): Promise<Display[]>;
  /** Sleep every display, or wake them if they are asleep. Returns the new state. */
  togglePower(): Promise<{ asleep: boolean }>;
  /** Lock the screen now. */
  lock(): Promise<void>;
};

export function displaysApi(run: Runner = runHelper): DisplaysApi {
  return {
    async read() {
      return parseDisplays(await run(["get"]));
    },
    async setAll(level) {
      return parseDisplays(await run(["set", String(Math.round(level))]));
    },
    async togglePower() {
      return JSON.parse(await run(["power"]));
    },
    async lock() {
      await run(["lock"]);
    },
  };
}

/**
 * Keeps one level for all displays and writes it without piling up calls:
 * while a write runs, later turns just move the target, and the newest value
 * goes out when the write finishes.
 */
export class DisplayLevel {
  level: number | null = null;
  count = 0;
  error: string | null = null;
  private readAt = 0;
  private busy = false;
  private wanted: number | null = null;
  private listeners: (() => void)[] = [];

  constructor(
    private readonly api: DisplaysApi,
    private readonly now: () => number = Date.now
  ) {}

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /** Re-read the real level, unless a read happened in the last `maxAgeMs`. */
  async refresh(maxAgeMs = 0): Promise<void> {
    if (this.busy || this.now() - this.readAt < maxAgeMs) return;
    try {
      this.take(await this.api.read());
    } catch (err) {
      this.error = String(err);
    }
    this.emit();
  }

  /** Move by `delta` percent from the level now shown (first turn matches all displays). */
  async nudge(delta: number): Promise<void> {
    await this.refresh(3000);
    if (this.level === null) return;
    await this.set(this.level + delta);
  }

  async set(level: number): Promise<void> {
    const target = Math.max(0, Math.min(100, Math.round(level)));
    this.level = target;
    this.wanted = target;
    this.emit();
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.wanted !== null) {
        const next = this.wanted;
        this.wanted = null;
        try {
          const after = await this.api.setAll(next);
          this.error = null;
          this.count = after.length;
          this.readAt = this.now();
        } catch (err) {
          this.error = String(err);
        }
      }
    } finally {
      this.busy = false;
    }
    this.emit();
  }

  private take(displays: Display[]): void {
    this.count = displays.length;
    this.level = levelOf(displays);
    this.error = null;
    this.readAt = this.now();
  }
}
