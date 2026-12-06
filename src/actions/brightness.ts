import {
  action,
  type DialAction,
  type DialDownEvent,
  type DialRotateEvent,
  type DidReceiveSettingsEvent,
  type JsonValue,
  type KeyAction,
  type KeyDownEvent,
  type SendToPluginEvent,
  SingletonAction,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";

import { brightnessStep } from "../feel.js";
import { answerTargets, ensureTarget, hub, problem, type TargetSettings } from "./shared.js";

/**
 * Dial: turn for brightness, press or tap to switch the lights on and off.
 * On a key it is a plain on/off button that shows the level.
 */
@action({ UUID: "com.nickv.nanoleaf-dials.brightness" })
export class Brightness extends SingletonAction<TargetSettings> {
  constructor() {
    super();
    hub.onChange(() => void this.renderAll());
  }

  override async onWillAppear(ev: WillAppearEvent<TargetSettings>): Promise<void> {
    hub.retain();
    await render(ev.action, await ensureTarget(ev.action, ev.payload.settings));
  }

  override onWillDisappear(_ev: WillDisappearEvent<TargetSettings>): void {
    hub.release();
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<TargetSettings>): Promise<void> {
    await render(ev.action, ev.payload.settings);
  }

  override onDialRotate(ev: DialRotateEvent<TargetSettings>): void {
    hub.adjust(ev.payload.settings.target, "brightness", brightnessStep(ev.payload.ticks));
  }

  override onDialDown(ev: DialDownEvent<TargetSettings>): void {
    hub.toggle(ev.payload.settings.target);
  }

  override onTouchTap(ev: TouchTapEvent<TargetSettings>): void {
    hub.toggle(ev.payload.settings.target);
  }

  override onKeyDown(ev: KeyDownEvent<TargetSettings>): void {
    hub.toggle(ev.payload.settings.target);
  }

  override onSendToPlugin(ev: SendToPluginEvent<JsonValue, TargetSettings>): Promise<void> {
    return answerTargets(ev);
  }

  private async renderAll(): Promise<void> {
    for (const a of this.actions) await render(a, await a.getSettings());
  }
}

async function render(
  a: DialAction<TargetSettings> | KeyAction<TargetSettings>,
  settings: TargetSettings
): Promise<void> {
  const s = hub.summary(settings.target);
  const issue = problem(s);
  const value = issue ? issue.value : s.on ? `${s.brightness}%` : "Off";
  if (a.isDial()) {
    await a.setFeedback({
      title: issue ? issue.title : hub.labelFor(settings.target),
      value,
      indicator: { value: issue || !s.on ? 0 : s.brightness },
    });
  } else if (a.isKey()) {
    await a.setTitle(value);
    await a.setState(!issue && s.on ? 1 : 0);
  }
}
