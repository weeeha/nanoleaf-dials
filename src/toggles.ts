/**
 * Two Mac switches for keys, through the same `displays` helper:
 *  - desktop icons, via the Hide Icons app's "Toggle Desktop Icons" service
 *  - dark mode, via SkyLight (no Automation prompt)
 * Each reads back the state, so a key can show on or off.
 */
import { runHelper, type Runner } from "./displays.js";

export type Toggle = {
  /** true = the "on" look: icons hidden, or dark mode on. */
  read(): Promise<boolean>;
  /** Flip it and return the new state. */
  toggle(): Promise<boolean>;
};

function helperToggle(command: string, field: string, run: Runner): Toggle {
  const parse = (out: string): boolean => {
    const value = JSON.parse(out)[field];
    if (typeof value !== "boolean") throw new Error(`${command}: unexpected output ${out.trim()}`);
    return value;
  };
  return {
    read: async () => parse(await run([command])),
    toggle: async () => parse(await run([command, "toggle"])),
  };
}

export const desktopIcons = (run: Runner = runHelper): Toggle => helperToggle("icons", "hidden", run);
export const darkMode = (run: Runner = runHelper): Toggle => helperToggle("dark", "dark", run);
