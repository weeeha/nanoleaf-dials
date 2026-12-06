import streamDeck, { type JsonValue, type SendToPluginEvent } from "@elgato/streamdeck";

import { homeClaw } from "../homeclaw.js";
import { Hub, STUDIO, type Summary } from "../hub.js";

/** Every action shares one hub, so two dials never fight over a light. */
export const hub = new Hub({
  api: homeClaw(),
  log: (message) => streamDeck.logger.info(message),
});

export type TargetSettings = {
  /** "room:Studio" or one light's Apple Home id. Missing (or the old "all") means the Studio. */
  target?: string;
};

/**
 * Older settings said "all" (every controller), or nothing. Store the Studio
 * instead, so the settings panel shows what the dial really drives.
 */
export async function ensureTarget<T extends TargetSettings>(
  a: { setSettings(settings: T): Promise<void> },
  settings: T
): Promise<T> {
  if (settings.target && settings.target !== "all") return settings;
  const fixed = { ...settings, target: STUDIO };
  await a.setSettings(fixed);
  return fixed;
}

/**
 * What to show instead of a value when the lights can't be driven.
 * Returns null when everything is fine.
 */
export function problem(s: Summary): { title: string; value: string } | null {
  if (s.homeclawDown && s.total === 0) return { title: "HomeClaw", value: "Not running" };
  if (s.total === 0) return { title: "Nanoleaf", value: "No lights" };
  if (s.reachable === 0) return { title: "Nanoleaf", value: "Offline" };
  return null;
}

/** Fill the "Lights" dropdown in the settings panel. */
export async function answerTargets(ev: SendToPluginEvent<JsonValue, TargetSettings>): Promise<void> {
  const payload = ev.payload as { event?: string } | null;
  if (payload?.event !== "getTargets") return;
  await streamDeck.ui.current?.sendToPropertyInspector({ event: "getTargets", items: hub.targets() });
}
