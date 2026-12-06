import streamDeck, { action, type KeyDownEvent, SingletonAction } from "@elgato/streamdeck";

import { displaysApi } from "../displays.js";

const api = displaysApi();

/** Key: lock the Mac now, the same as Apple menu > Lock Screen. */
@action({ UUID: "com.nickv.nanoleaf-dials.lock" })
export class Lock extends SingletonAction {
  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    try {
      await api.lock();
    } catch (err) {
      streamDeck.logger.error(`lock: ${err}`);
      await ev.action.showAlert();
    }
  }
}
