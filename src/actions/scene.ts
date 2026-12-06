import streamDeck, {
  action,
  type DidReceiveSettingsEvent,
  type JsonValue,
  type KeyAction,
  type KeyDownEvent,
  type SendToPluginEvent,
  SingletonAction,
  type WillAppearEvent,
} from "@elgato/streamdeck";

import { sceneApi, sceneLook } from "../scenes.js";

type SceneSettings = {
  /** Apple Home scene id. */
  scene?: string;
  /** Its name, kept for the key title. */
  label?: string;
};

const scenes = sceneApi();

/** Key: runs one Apple Home scene. */
@action({ UUID: "com.nickv.nanoleaf-dials.scene" })
export class Scene extends SingletonAction<SceneSettings> {
  override async onWillAppear(ev: WillAppearEvent<SceneSettings>): Promise<void> {
    if (ev.action.isKey()) await render(ev.action, ev.payload.settings);
  }

  override async onDidReceiveSettings(ev: DidReceiveSettingsEvent<SceneSettings>): Promise<void> {
    if (!ev.action.isKey()) return;
    const settings = ev.payload.settings;
    // The panel stores only the id; fill in the name for the title.
    if (settings.scene) {
      const name = (await scenes.list().catch(() => [])).find((s) => s.id === settings.scene)?.name;
      if (name && name !== settings.label) {
        const fixed = { ...settings, label: name };
        await ev.action.setSettings(fixed);
        await render(ev.action, fixed);
        return;
      }
    }
    await render(ev.action, settings);
  }

  override async onKeyDown(ev: KeyDownEvent<SceneSettings>): Promise<void> {
    const { scene, label } = ev.payload.settings;
    if (!scene) return void (await ev.action.showAlert());
    try {
      await scenes.trigger(scene);
      streamDeck.logger.info(`scene: ${label ?? scene}`);
      await ev.action.showOk();
    } catch (err) {
      streamDeck.logger.error(`scene ${label ?? scene} failed: ${err}`);
      await ev.action.showAlert();
    }
  }

  override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, SceneSettings>): Promise<void> {
    const payload = ev.payload as { event?: string } | null;
    if (payload?.event !== "getScenes") return;
    const items = (await scenes.list().catch(() => [])).map((s) => ({ value: s.id, label: s.name }));
    await streamDeck.ui.current?.sendToPropertyInspector({ event: "getScenes", items });
  }
}

async function render(a: KeyAction<SceneSettings>, settings: SceneSettings): Promise<void> {
  await a.setImage(`imgs/actions/scene/${sceneLook(settings.label)}`);
  await a.setTitle(settings.label ?? "Scene");
}
