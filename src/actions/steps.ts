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

import { snapStep } from "../feel.js";
import { answerTargets, ensureTarget, hub, problem, type TargetSettings } from "./shared.js";

/**
 * Dial: turn to step the lights through 25, 50, 75 and 100% (the levels in
 * HomeClaw's menu); left past 25 switches them off. Press or tap for on/off.
 */
@action({ UUID: "com.nickv.nanoleaf-dials.steps" })
export class Steps extends SingletonAction<TargetSettings> {
  constructor() {
    super();
    hub.onChange(() => void this.renderAll());
  }

  override async onWillAppear(ev: WillAppearEvent<TargetSettings>): Promise<void> {
    hub.retain();
    if (ev.action.isDial()) await render(ev.action, await ensureTarget(ev.action, ev.payload.settings));
  }

  override onWillDisappear(_ev: WillDisappearEvent<TargetSettings>): void {
    hub.release();
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<TargetSettings>): Promise<void> {
    if (ev.action.isDial()) await render(ev.action, ev.payload.settings);
  }

  override onDialRotate(ev: DialRotateEvent<TargetSettings>): void {
    const target = ev.payload.settings.target;
    const s = hub.summary(target);
    const next = snapStep(s.brightness, s.on, ev.payload.ticks);
    if (next === 0) {
      if (s.on) hub.apply(target, { on: false });
    } else {
      hub.apply(target, s.on ? { brightness: next } : { on: true, brightness: next });
    }
  }

  override onDialDown(ev: DialDownEvent<TargetSettings>): void {
    hub.toggle(ev.payload.settings.target);
  }

  override onTouchTap(ev: TouchTapEvent<TargetSettings>): void {
    hub.toggle(ev.payload.settings.target);
  }

  override onSendToPlugin(ev: SendToPluginEvent<JsonValue, TargetSettings>): Promise<void> {
    return answerTargets(ev);
  }

  private async renderAll(): Promise<void> {
    for (const a of this.actions) if (a.isDial()) await render(a, await a.getSettings());
  }
}

async function render(a: DialAction<TargetSettings>, settings: TargetSettings): Promise<void> {
  const s = hub.summary(settings.target);
  const issue = problem(s);
  // Show which step it sits on, so an in-between level from elsewhere is visible as such.
  const value = issue ? issue.value : s.on ? `${s.brightness}%` : "Off";
  await a.setFeedback({
    title: issue ? issue.title : `${hub.labelFor(settings.target)} light`,
    value,
    indicator: { value: issue || !s.on ? 0 : s.brightness },
  });
}


