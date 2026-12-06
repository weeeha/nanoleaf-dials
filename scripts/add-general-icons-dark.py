#!/usr/bin/env python3
"""On the "General" Stream Deck profile, make key 1 (top row, left) Desktop
Icons and key 2 (top row, second) Dark Mode, replacing Weather and Timer.

    python3 scripts/add-general-icons-dark.py

- Refuses to run while Stream Deck is running (the app rewrites profiles on exit).
- Key 1 may only replace the Weather key and key 2 the Timer key that sat
  there (both without settings), or be empty. Anything else: it stops.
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

STATE = {"FontFamily": "", "FontSize": 11, "FontStyle": "", "FontUnderline": False, "OutlineThickness": 2,
         "ShowTitle": True, "TitleAlignment": "bottom", "TitleColor": "#ffffff"}


def placed(uuid_, name, plugin, states):
    return {"ActionID": str(uuid.uuid4()), "LinkedTitle": True, "Name": name, "Plugin": plugin,
            "Resources": None, "Settings": {}, "State": 0, "States": [dict(STATE) for _ in range(states)],
            "UUID": uuid_}


DIALS = {"Name": "Nanoleaf Dials", "UUID": "com.nickv.nanoleaf-dials", "Version": "0.1.0.0"}
NEW = {
    "0,0": placed("com.nickv.nanoleaf-dials.icons", "Desktop Icons", DIALS, 2),
    "1,0": placed("com.nickv.nanoleaf-dials.darkmode", "Dark Mode", DIALS, 2),
}
# What each slot may hold before: None = empty.
ALLOWED_BEFORE = {"0,0": "com.jk.weather.action", "1,0": "com.gallowaylabs.tomato.clock"}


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

    if all(acts.get(k, {}).get("UUID") == v["UUID"] for k, v in NEW.items()):
        print("General already has the desktop icons and dark mode keys; nothing to do.")
        return
    for k, allowed in ALLOWED_BEFORE.items():
        a = acts.get(k)
        if a is None or a.get("UUID") == NEW[k]["UUID"]:
            continue
        if a.get("UUID") == allowed and not a.get("Settings"):
            continue
        sys.exit(f"key {k} holds {a.get('UUID')!r}; not touching it")

    os.makedirs(BACKUPS, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y-%m-%d-%H%M%S")
    backup = os.path.join(BACKUPS, f"ProfilesV3-{stamp}-before-general-icons-dark.tgz")
    with tarfile.open(backup, "w:gz") as tar:
        tar.add(PROFILES, arcname="ProfilesV3")
    print("backup:", backup)

    acts.update(NEW)
    with open(page_path, "w") as f:
        json.dump(page, f, separators=(",", ":"))
    print("placed: 0,0 Desktop Icons, 1,0 Dark Mode")


if __name__ == "__main__":
    main()
