#!/usr/bin/env python3
"""Add a "Lights" profile to the Stream Deck +.

Dials: Key Light brightness, Key Light temperature, Nanoleaf brightness,
Nanoleaf temperature/colour. Key 1: Nanoleaf on/off. Nanoleaf actions drive the
Studio room through Apple Home.

The two Key Light dials are copied from the existing "General" profile, so
they point at the same light with the same settings. Nothing existing is
changed: this only adds one new profile folder.

Run while the Stream Deck app is quit (it rewrites profiles when it exits):
    python3 scripts/install-profile.py
"""
import json
import subprocess
import sys
import uuid
from pathlib import Path

PROFILES = Path.home() / "Library/Application Support/com.elgato.StreamDeck/ProfilesV3"
NAME = "Lights"
PLUGIN = {"Name": "Nanoleaf Dials", "UUID": "com.nickv.nanoleaf-dials", "Version": "0.1.0.0"}
KEY_LIGHT = {
    "com.elgato.controlcenter.brightness-stepper": "0,0",
    "com.elgato.controlcenter.temperature-stepper": "1,0",
}


def running() -> bool:
    return subprocess.run(["pgrep", "-x", "Stream Deck"], capture_output=True).returncode == 0


def state(font_size=12, show_title=True):
    return {
        "FontFamily": "",
        "FontSize": font_size,
        "FontStyle": "",
        "FontUnderline": False,
        "OutlineThickness": 2,
        "ShowTitle": show_title,
        "TitleAlignment": "bottom",
        "TitleColor": "#ffffff",
    }


def ours(action: str, name: str, states: int = 1):
    return {
        "ActionID": str(uuid.uuid4()),
        "LinkedTitle": True,
        "Name": name,
        "Plugin": PLUGIN,
        "Resources": None,
        "Settings": {"target": "room:Studio"},
        "State": 0,
        "States": [state() for _ in range(states)],
        "UUID": f"com.nickv.nanoleaf-dials.{action}",
    }


def find_key_light_dials():
    """Copy the Key Light dial actions out of whichever profile has both."""
    found = {}
    for page in PROFILES.glob("*.sdProfile/Profiles/*/manifest.json"):
        for controller in json.loads(page.read_text()).get("Controllers", []):
            if controller.get("Type") != "Encoder":
                continue
            for action in (controller.get("Actions") or {}).values():
                if action.get("UUID") in KEY_LIGHT and action["UUID"] not in found:
                    found[action["UUID"]] = action
    return found


def main():
    if running():
        sys.exit("Stream Deck is running. Quit it first, then run this again.")

    existing = [p for p in PROFILES.glob("*.sdProfile/manifest.json") if json.loads(p.read_text()).get("Name") == NAME]
    if existing:
        sys.exit(f'A profile named "{NAME}" already exists: {existing[0].parent.name}. Nothing written.')

    device = None
    for top in PROFILES.glob("*.sdProfile/manifest.json"):
        dev = json.loads(top.read_text()).get("Device", {})
        if dev.get("Model") == "20GBD9901":  # Stream Deck +
            device = dev
            break
    if not device:
        sys.exit("No Stream Deck + profile found to copy the device id from.")

    encoders = {}
    for action_uuid, action in find_key_light_dials().items():
        copy = json.loads(json.dumps(action))
        copy["ActionID"] = str(uuid.uuid4())
        encoders[KEY_LIGHT[action_uuid]] = copy
    encoders["2,0"] = ours("brightness", "Brightness", states=2)
    encoders["3,0"] = ours("color", "Temperature / Colour")

    keys = {
        "0,0": ours("brightness", "Brightness", states=2),
    }

    profile_id, page_id, default_id = (str(uuid.uuid4()) for _ in range(3))
    root = PROFILES / f"{profile_id.upper()}.sdProfile"
    page = {"Controllers": [{"Actions": keys, "Type": "Keypad"}, {"Actions": encoders, "Type": "Encoder"}], "Icon": "", "Name": ""}
    empty = {"Controllers": [{"Actions": None, "Type": "Keypad"}, {"Actions": None, "Type": "Encoder"}], "Icon": "", "Name": ""}
    top = {
        "Device": device,
        "Name": NAME,
        "Pages": {"Current": page_id, "Default": default_id, "Pages": [page_id]},
        "Version": "3.0",
    }

    for folder, manifest in ((page_id, page), (default_id, empty)):
        target = root / "Profiles" / folder.upper()
        target.mkdir(parents=True)
        (target / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")))
    (root / "manifest.json").write_text(json.dumps(top, separators=(",", ":")))

    missing = [slot for slot in KEY_LIGHT.values() if slot not in encoders]
    print(f'Wrote profile "{NAME}" to {root.name}')
    print(f"Dials filled: {sorted(encoders)}  keys filled: {sorted(keys)}")
    if missing:
        print(f"Key Light dials not found in any profile, left empty: {missing}")


if __name__ == "__main__":
    main()
