import {
  action,
  type DialAction,
  type DialDownEvent,
  type DialRotateEvent,
  SingletonAction,
  type TouchTapEvent,
  type WillAppearEvent,
  type WillDisappearEvent,
} from "@elgato/streamdeck";
import streamDeck from "@elgato/streamdeck";

import { DisplayLevel, displaysApi } from "../displays.js";
import { displayStep } from "../feel.js";

const api = displaysApi();
const displays = new DisplayLevel(api);

async function togglePower(): Promise<void> {
  try {
    const { asleep } = await api.togglePower();
    streamDeck.logger.info(`displays ${asleep ? "asleep" : "awake"}`);
  } catch (err) {
    streamDeck.logger.error(`display power: ${err}`);
  }
}

/**
 * Dial: turn to change the brightness of every display the Mac can dim
 * (both LG UltraFine screens), together, 5% per detent. Press or tap to sleep
 * the screens; press again to wake them.
 */
@action({ UUID: "com.nickv.nanoleaf-dials.displays" })
export class Displays extends SingletonAction {
  private poll: NodeJS.Timeout | undefined;

  constructor() {
    super();
    displays.onChange(() => void this.renderAll());
  }

  override async onWillAppear(ev: WillAppearEvent): Promise<void> {
    // Brightness keys or System Settings can change it too, so look now and then.
    this.poll ??= setInterval(() => void displays.refresh(4000), 5000);
    if (ev.action.isDial()) await render(ev.action);
    await displays.refresh();
  }

  override onWillDisappear(_ev: WillDisappearEvent): void {
    if ([...this.actions].length <= 1 && this.poll) {
      clearInterval(this.poll);
      this.poll = undefined;
    }
  }

  override async onDialRotate(ev: DialRotateEvent): Promise<void> {
    await displays.nudge(displayStep(ev.payload.ticks));
    if (displays.error) streamDeck.logger.error(displays.error);
  }

  override async onDialDown(_ev: DialDownEvent): Promise<void> {
    await togglePower();
  }

  override async onTouchTap(_ev: TouchTapEvent): Promise<void> {
    await togglePower();
  }

  private async renderAll(): Promise<void> {
    for (const a of this.actions) if (a.isDial()) await render(a);
  }
}

async function render(a: DialAction): Promise<void> {
  const broken = displays.error !== null && displays.level === null;
  const none = !broken && displays.level === null && displays.count === 0;
  await a.setFeedback({
    title: displays.count > 1 ? `${displays.count} displays` : "Display",
    value: broken ? "Error" : none ? "…" : `${displays.level}%`,
    indicator: { value: displays.level ?? 0 },
  });
}
