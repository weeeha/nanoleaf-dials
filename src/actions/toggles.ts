import streamDeck, { action, type KeyDownEvent, SingletonAction, type WillAppearEvent, type WillDisappearEvent } from "@elgato/streamdeck";

import { darkMode, desktopIcons, type Toggle } from "../toggles.js";

/**
 * A key that flips a Mac setting. State 0 is the everyday
 * setting (icons shown, light mode), state 1 the other; each state's image shows
 * what a press will do (hide, show, dark, light). The state is read again
 * every few seconds while the key is on screen, so a change made from the
 * menu bar shows up too.
 */
abstract class ToggleKey extends SingletonAction {
  protected abstract readonly toggle: Toggle;
  protected abstract readonly name: string;
  private timer: NodeJS.Timeout | undefined;

  override async onWillAppear(ev: WillAppearEvent): Promise<void> {
    await this.sync();
    this.timer ??= setInterval(() => void this.sync(), 5000);
  }

  override onWillDisappear(_ev: WillDisappearEvent): void {
    if (this.actions.next().done && this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  override async onKeyDown(ev: KeyDownEvent): Promise<void> {
    try {
      await this.show(await this.toggle.toggle());
    } catch (err) {
      streamDeck.logger.error(`${this.name}: ${err}`);
      await ev.action.showAlert();
    }
  }

  private async sync(): Promise<void> {
    try {
      await this.show(await this.toggle.read());
    } catch (err) {
      streamDeck.logger.warn(`${this.name} read: ${err}`);
    }
  }

  private async show(on: boolean): Promise<void> {
    for (const a of this.actions) if (a.isKey()) await a.setState(on ? 1 : 0);
  }
}

/** Key: hide or show the desktop icons (needs the Hide Icons app running). */
@action({ UUID: "com.nickv.nanoleaf-dials.icons" })
export class DesktopIcons extends ToggleKey {
  protected readonly toggle = desktopIcons();
  protected readonly name = "desktop icons";
}

/** Key: switch macOS dark mode on or off. */
@action({ UUID: "com.nickv.nanoleaf-dials.darkmode" })
export class DarkMode extends ToggleKey {
  protected readonly toggle = darkMode();
  protected readonly name = "dark mode";
}
