# Nanoleaf Dials

Stream Deck + plugin that puts the studio's Nanoleaf Shapes on the dials, the
way Elgato's Control Center does for the Key Light. It goes through Apple Home
with HomeClaw (`/Applications/HomeClaw.app`), so there is no pairing, no token,
and no button to hold on the controllers.

## What it does

| Action | Dial | Key |
|---|---|---|
| Brightness | turn = brightness, press or tap = on/off | on/off, shows the level |
| Temperature / Colour | turn = warm to cool white (2000 to 6500 K), press = flip the dial to colour (hue) | not on keys |
| Brightness Steps | turn = 25, 50, 75, 100% (HomeClaw's menu levels), left past 25 = off, press or tap = on/off | not on keys |
| Lock Screen | not on dials | locks the Mac now (Apple menu > Lock Screen) |
| Desktop Icons | not on dials | hides or shows the desktop icons through the Hide Icons app (it must be running); the key shows the state |
| Dark Mode | not on dials | switches macOS dark mode on or off; the key shows the state |
| Display Brightness | turn = every display the Mac can dim (both LG UltraFine), together, 5% a click; press or tap = screens off (display sleep, like a hot corner), press again = on | not on keys |

Each action has a "Lights" setting: **Studio** (default: every Nanoleaf light in
the Studio room, today only "Main light"), or one light, listed with its room.
A missing setting, or the old "all", means the Studio; the plugin rewrites it
to Studio the first time the action shows. No setting reaches every light in
the home.

## How it reaches the light

`src/homeclaw.ts` runs `homeclaw-cli` (absolute path, so it works from Stream
Deck's own Node):

- `list --category lightbulb --json` every 8 s while a dial is on screen:
  power, brightness, room. About 0.02 s, HomeClaw keeps these values.
- `get <id> --json` once a minute, only for lights a dial is showing: hue and
  saturation. About 2 s, it asks the light.
- `set <id> <power|brightness|hue|saturation> <value> --no-verify --json`, one
  per changed value, 0.2 to 0.35 s each. A fast spin is merged in
  `src/hub.ts`, so it sends a few writes ending on the last value, not one per
  detent.

Nothing else is ever run: no rename, no scene, no room or accessory change.

### White without colour temperature

Shapes have no writable colour temperature in Apple Home, only hue and
saturation. The temperature dial picks a Kelvin value and `src/whites.ts`
sends the colour of a black body at that temperature:

| Kelvin | 2000 | 2700 | 3000 | 4000 | 5000 | 6500 |
|---|---|---|---|---|---|---|
| hue / sat | 31 / 95 | 28 / 66 | 28 / 57 | 27 / 35 | 27 / 19 | 49 / 2 |

It is an approximation: the panels mix white from RGB LEDs, so the warm end
may look more orange or pink than a real 2700 K bulb. Only an eye in the room
can judge it. To tune, change `CT_MIN` or the curve in `src/whites.ts`.
Reading back, a hue and saturation on that curve shows as Kelvin; anything else
(a colour set in the Home app) shows as colour.

### No effects

Saved Nanoleaf effects are not exposed through Apple Home, and every Home
scene that includes the studio light also changes other rooms. So the Effect
action was removed (2026-11-30) rather than pointed at scenes.

## Develop

```bash
npm install
npm test          # hub, CLI parsing and whites, against a fake Apple Home
npm run build
npm run link      # once: links the plugin into Stream Deck
npm run restart   # after each build
npx tsx scripts/check-light.ts   # real light: Studio +2% brightness, read back, restore
```

- `src/homeclaw.ts` the HomeClaw CLI: list, get, set
- `src/hub.ts` targets by room, state, and the queue that merges fast dial turns
- `src/whites.ts` Kelvin to hue and saturation, and back
- `src/feel.ts` how much one dial click changes: tune the dial feel here
- `src/actions/` the Stream Deck actions
- `src/displays.ts` and `native/displays.swift` display brightness through macOS DisplayServices (the call the brightness keys use). Rebuild the helper with `swiftc -O native/displays.swift -o com.nickv.nanoleaf-dials.sdPlugin/bin/displays`
- `scripts/install-profile.py` adds the "Lights" profile (Stream Deck must be quit)
- `scripts/add-lights-page.py` copies the Lights page into the "ClaudeCode" profile as a swipe page 2, with a backup first (Stream Deck must be quit; does nothing if already there)
- `scripts/swap-general-dials.py` on the "General" profile, puts Display Brightness on dial 1 and Brightness Steps (Studio) on dial 2, replacing AirPods volume and mic, with a backup first (Stream Deck must be quit)
- `scripts/add-general-lock-mic.py` on "General", key 5 (row 2, left) = Lock Screen, key 6 = Mic Mute Toggle's Toggle Mute, with a backup first (Stream Deck must be quit)
- `scripts/add-general-icons-dark.py` on "General", key 1 = Desktop Icons and key 2 = Dark Mode, replacing Weather and Timer, with a backup first (Stream Deck must be quit)
- `scripts/make-icons.mjs` regenerates the icons

Logs: `com.nickv.nanoleaf-dials.sdPlugin/logs/`. If a dial says "Not running",
HomeClaw is not open.

## Not done

- macOS only, and needs HomeClaw running.
- The whites are computed, not matched by eye.
