/**
 * Talks to the lights through Apple Home, by way of HomeClaw's command line
 * tool. No pairing and no tokens: anything Apple Home can drive, this can.
 *
 * Measured on 2026-11-30: `list --json` answers in about 0.02 s (HomeClaw keeps
 * the values), `get --json` takes about 2 s (it asks the light), and one `set`
 * about 0.35 s. So state comes from `list`, colour from `get` only now and then,
 * and every changed value is one `set`.
 *
 * Only power, brightness, hue and saturation are ever written. Nothing here
 * renames, removes or reconfigures anything in Apple Home.
 */
import { execFile } from "node:child_process";

export const CLI = process.env.HOMECLAW_CLI ?? "/Applications/HomeClaw.app/Contents/MacOS/homeclaw-cli";
const TIMEOUT_MS = 6000;

export type LightRef = {
  /** Apple Home accessory id (a UUID). */
  id: string;
  /** Name in Apple Home, e.g. "Main light". */
  name: string;
  /** Room in Apple Home, e.g. "Studio". */
  room: string;
};

/** One light as `list` reports it: cheap to read, no colour. */
export type Listed = LightRef & { reachable: boolean; on: boolean; brightness: number };

/** What one write can change. Keys left out stay as they are. */
export type StatePatch = {
  on?: boolean;
  /** 0..100 */
  brightness?: number;
  /** 0..360 */
  hue?: number;
  /** 0..100 */
  sat?: number;
};

export type Api = {
  /** Every Nanoleaf light in the home, with power and brightness. Fast. */
  list(): Promise<Listed[]>;
  /** Hue and saturation of one light. Slow (asks the light). */
  readColor(id: string): Promise<{ hue: number; sat: number }>;
  /** Send each changed value to one light. */
  setState(id: string, patch: StatePatch): Promise<void>;
};

/** Runs the CLI with these arguments and returns what it printed. */
export type Runner = (args: string[]) => Promise<string>;

export const runCli: Runner = (args) =>
  new Promise((resolve, reject) => {
    execFile(CLI, args, { timeout: TIMEOUT_MS, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const why = (stderr || stdout || err.message).toString().trim().split("\n")[0];
        reject(new Error(`homeclaw-cli ${args[0]}: ${why}`));
      } else {
        resolve(stdout.toString());
      }
    });
  });

/** Pull the Nanoleaf lights out of `list --category lightbulb --json`. */
export function parseList(output: string): Listed[] {
  const raw = JSON.parse(output);
  if (!Array.isArray(raw)) throw new Error("homeclaw-cli list: unexpected output");
  return raw
    .filter((a: any) => a?.manufacturer === "Nanoleaf" && typeof a?.id === "string")
    .map((a: any) => ({
      id: a.id,
      name: String(a.name ?? a.id),
      room: String(a.room ?? ""),
      reachable: a.reachable !== false,
      on: String(a.state?.power) === "true",
      brightness: Number(a.state?.brightness ?? 0),
    }))
    .sort((a: Listed, b: Listed) => a.room.localeCompare(b.room) || a.name.localeCompare(b.name));
}

/** Find hue and saturation in `get <id> --json`, where they sit under a service. */
export function parseColor(output: string): { hue: number; sat: number } {
  const raw = JSON.parse(output);
  let hue: number | undefined;
  let sat: number | undefined;
  for (const service of raw?.services ?? []) {
    for (const c of service?.characteristics ?? []) {
      if (c?.name === "hue") hue = Number(c.value);
      if (c?.name === "saturation") sat = Number(c.value);
    }
  }
  if (hue === undefined || sat === undefined || Number.isNaN(hue) || Number.isNaN(sat)) {
    throw new Error("homeclaw-cli get: no hue or saturation on this light");
  }
  return { hue, sat };
}

/** The `set` calls for one patch, in the order they should go out. */
export function setCalls(id: string, patch: StatePatch): string[][] {
  const calls: string[][] = [];
  const set = (characteristic: string, value: string) =>
    calls.push(["set", id, characteristic, value, "--no-verify", "--json"]);
  if (patch.on === true) set("power", "true");
  if (patch.brightness !== undefined) set("brightness", String(Math.round(patch.brightness)));
  if (patch.hue !== undefined) set("hue", String(Math.round(patch.hue)));
  if (patch.sat !== undefined) set("saturation", String(Math.round(patch.sat)));
  // Off goes last, so a brightness in the same patch cannot switch it back on.
  if (patch.on === false) set("power", "false");
  return calls;
}

/** A `set` that printed an error but exited cleanly still counts as failed. */
function checkSet(output: string): void {
  let parsed: any;
  try {
    parsed = JSON.parse(output);
  } catch {
    return;
  }
  if (parsed?.error) throw new Error(`homeclaw-cli set: ${parsed.error}`);
  if (parsed?.success === false) throw new Error(`homeclaw-cli set: ${parsed.message ?? "failed"}`);
}

export function homeClaw(run: Runner = runCli): Api {
  return {
    async list() {
      return parseList(await run(["list", "--category", "lightbulb", "--json"]));
    },
    async readColor(id) {
      return parseColor(await run(["get", id, "--json"]));
    },
    async setState(id, patch) {
      const calls = setCalls(id, patch);
      // Power first (on) or last (off) on its own; the rest can go together.
      const first = calls[0]?.[2] === "power" && calls[0][3] === "true" ? [calls.shift()!] : [];
      const last = calls.at(-1)?.[2] === "power" && calls.at(-1)![3] === "false" ? [calls.pop()!] : [];
      for (const c of first) checkSet(await run(c));
      await Promise.all(calls.map(async (c) => checkSet(await run(c))));
      for (const c of last) checkSet(await run(c));
    },
  };
}
