#!/usr/bin/env python3
"""Put four Apple Home scene keys on the "General" Stream Deck profile, as a
2x2 block on the right: Productive and Reading Light on the top row (where the
two unconfigured Home Assistant keys were), Moonlight and Aurora magic below.

    python3 scripts/add-general-scenes.py

- Refuses to run while Stream Deck is running (the app rewrites profiles on exit).
- Refuses if any of the four slots holds something other than an empty key or
  an unconfigured Home Assistant key.
- Writes a dated tgz of ProfilesV3 to backups/ first. Running it again does nothing.
"""
import datetime
import json
import os
import subprocess
import sys
import tarfile
import uuid

ROOT = os.path.expanduser("~/Library/Application Support/com.elgato.StreamDeck")
PROFILES = os.path.join(ROOT, "ProfilesV3")
BACKUPS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backups")
PLUGIN = {"Name": "Nanoleaf Dials", "UUID": "com.nickv.nanoleaf-dials", "Version": "0.1.0.0"}
SCENE = "com.nickv.nanoleaf-dials.scene"
REPLACEABLE = "de.perdoctus.streamdeck.homeassistant.entity"

# position "col,row" -> (Apple Home scene id, name)
SLOTS = {
    "2,0": ("30892116-B34F-5C25-8ACB-EDBBC22F42C6", "Productive"),
    "3,0": ("4375063D-49C7-5DFA-88A9-65385B58D143", "Reading Light"),
    "2,1": ("33838531-25E9-5EFA-AB62-6040AC3AE767", "Moonlight"),
    "3,1": ("A998527C-5E34-5A7D-AD90-458CB84FFC1E", "Aurora magic"),
}

STATE = {"FontFamily": "", "FontSize": 11, "FontStyle": "", "FontUnderline": False, "OutlineThickness": 2,
         "ShowTitle": True, "TitleAlignment": "bottom", "TitleColor": "#ffffff"}


def load(path):
    with open(path) as f:
        return json.load(f)


def main():
    if subprocess.run(["pgrep", "-x", "Stream Deck"], capture_output=True).returncode == 0:
        sys.exit("Stream Deck is running. Quit it first (it rewrites profiles on exit).")

    found = [d for d in os.listdir(PROFILES)
             if d.endswith(".sdProfile") and load(os.path.join(PROFILES, d, "manifest.json")).get("Name") == "General"]
    if len(found) != 1:
        sys.exit(f"expected one profile named 'General', found {len(found)}")
    prof = os.path.join(PROFILES, found[0])
    top = load(os.path.join(prof, "manifest.json"))
    page_path = os.path.join(prof, "Profiles", top["Pages"]["Current"].upper(), "manifest.json")
    page = load(page_path)
    keys = next(c for c in page["Controllers"] if c.get("Type") == "Keypad")
    keys["Actions"] = keys.get("Actions") or {}
    acts = keys["Actions"]

    if all(acts.get(k, {}).get("UUID") == SCENE for k in SLOTS):
        print("General already has the scene keys; nothing to do.")
        return
    for k in SLOTS:
        a = acts.get(k)
        if a is None or a.get("UUID") == SCENE:
            continue
        if a.get("UUID") == REPLACEABLE and not a.get("Settings"):
            continue
        sys.exit(f"key {k} holds {a.get('UUID')!r} with settings; not touching it")

    os.makedirs(BACKUPS, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y-%m-%d-%H%M%S")
    backup = os.path.join(BACKUPS, f"ProfilesV3-{stamp}-before-general-scenes.tgz")
    with tarfile.open(backup, "w:gz") as tar:
        tar.add(PROFILES, arcname="ProfilesV3")
    print("backup:", backup)

    for k, (sid, name) in SLOTS.items():
        acts[k] = {
            "ActionID": str(uuid.uuid4()),
            "LinkedTitle": True,
            "Name": "Scene",
            "Plugin": PLUGIN,
            "Resources": None,
            "Settings": {"scene": sid, "label": name},
            "State": 0,
            "States": [dict(STATE)],
            "UUID": SCENE,
        }
    with open(page_path, "w") as f:
        json.dump(page, f, separators=(",", ":"))
    print("placed:", ", ".join(f"{k} {n}" for k, (_, n) in SLOTS.items()))


if __name__ == "__main__":
    main()
