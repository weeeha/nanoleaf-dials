import {
  action,
  type DialAction,
  type DialDownEvent,
  type DialRotateEvent,
  type DidReceiveSettingsEvent,
  type JsonValue,
  type SendToPluginEvent,
  SingletonAction,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";

import { hueStep, temperatureStep } from "../feel.js";
import { answerTargets, ensureTarget, hub, problem, type TargetSettings } from "./shared.js";

type ColorSettings = TargetSettings & {
  /** What turning the dial changes: white temperature or colour. */
  mode?: "ct" | "hue";
};

const WARM_TO_COOL = "0:#ff9d3c,0.5:#fff1dc,1:#b9d4ff";
const RAINBOW = "0:#ff0000,0.17:#ffff00,0.33:#00ff00,0.5:#00ffff,0.67:#0000ff,0.83:#ff00ff,1:#ff0000";

/**
 * Dial: turn for white temperature (warm to cool). Press or tap to flip the
 * same dial to colour, where turning walks around the colour wheel.
 */
@action({ UUID: "com.nickv.nanoleaf-dials.color" })
export class Color extends SingletonAction<ColorSettings> {
  constructor() {
    super();
    hub.onChange(() => void this.renderAll());
  }

  override async onWillAppear(ev: WillAppearEvent<ColorSettings>): Promise<void> {
    hub.retain();
    if (ev.action.isDial()) await render(ev.action, await ensureTarget(ev.action, ev.payload.settings));
  }

  override onWillDisappear(_ev: WillDisappearEvent<ColorSettings>): void {
    hub.release();
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<ColorSettings>): Promise<void> {
    if (ev.action.isDial()) await render(ev.action, ev.payload.settings);
  }

  override onDialRotate(ev: DialRotateEvent<ColorSettings>): void {
    const { target, mode } = ev.payload.settings;
    if (mode === "hue") hub.adjust(target, "hue", hueStep(ev.payload.ticks));
    else hub.adjust(target, "ct", temperatureStep(ev.payload.ticks));
  }

  override async onDialDown(ev: DialDownEvent<ColorSettings>): Promise<void> {
    await flip(ev.action, ev.payload.settings);
  }

  override async onTouchTap(ev: TouchTapEvent<ColorSettings>): Promise<void> {
    await flip(ev.action, ev.payload.settings);
  }

  override onSendToPlugin(ev: SendToPluginEvent<JsonValue, ColorSettings>): Promise<void> {
    return answerTargets(ev);
  }

  private async renderAll(): Promise<void> {
    for (const a of this.actions) if (a.isDial()) await render(a, await a.getSettings());
  }
}

/** Switch between white and colour, and show the lights in that mode right away. */
async function flip(a: DialAction<ColorSettings>, settings: ColorSettings): Promise<void> {
  const mode = settings.mode === "hue" ? "ct" : "hue";
  await a.setSettings({ ...settings, mode });
  const s = hub.summary(settings.target);
  if (mode === "hue") hub.apply(settings.target, { hue: s.hue, sat: 100 });
  else hub.apply(settings.target, { ct: s.ct });
  await render(a, { ...settings, mode });
}

async function render(a: DialAction<ColorSettings>, settings: ColorSettings): Promise<void> {
  const s = hub.summary(settings.target);
  const issue = problem(s);
  const hueMode = settings.mode === "hue";
  const percent = hueMode ? (s.hue / 360) * 100 : ((s.ct - s.ctMin) / (s.ctMax - s.ctMin)) * 100;
  await a.setFeedback({
    title: issue ? issue.title : hueMode ? "Colour" : "Temperature",
    value: issue ? issue.value : hueMode ? `${Math.round(s.hue)}°` : `${s.ct}K`,
    indicator: {
      value: issue ? 0 : Math.round(percent),
      bar_bg_c: hueMode ? RAINBOW : WARM_TO_COOL,
    },
  });
}
