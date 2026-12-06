import streamDeck, { LogLevel } from "@elgato/streamdeck";

import { Brightness } from "./actions/brightness.js";
import { Color } from "./actions/color.js";
import { Displays } from "./actions/displays.js";
import { Lock } from "./actions/lock.js";
import { Scene } from "./actions/scene.js";
import { Steps } from "./actions/steps.js";
import { DarkMode, DesktopIcons } from "./actions/toggles.js";
import { hub } from "./actions/shared.js";

streamDeck.logger.setLevel(LogLevel.INFO);

streamDeck.actions.registerAction(new Brightness());
streamDeck.actions.registerAction(new Color());
streamDeck.actions.registerAction(new Steps());
streamDeck.actions.registerAction(new Displays());
streamDeck.actions.registerAction(new Scene());
streamDeck.actions.registerAction(new Lock());
streamDeck.actions.registerAction(new DesktopIcons());
streamDeck.actions.registerAction(new DarkMode());

streamDeck.connect();

hub.start().catch((err) => streamDeck.logger.error(`hub failed to start: ${err}`));
