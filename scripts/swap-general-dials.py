#!/usr/bin/env python3
"""On the "General" Stream Deck profile, swap dial 1 (AirPods volume) for
Display Brightness and dial 2 (AirPods mic) for Brightness Steps on the
Studio light.

    python3 scripts/swap-general-dials.py

- Refuses to run while Stream Deck is running (the app rewrites profiles on exit).
- Writes a dated tgz of ProfilesV3 to backups/ before touching anything.
- Changes only Encoder positions 0,0 and 1,0 of General's page. Keys, dials
  3 and 4, and every other profile stay as they are.
- Running it again does nothing.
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

EXPECTED = {
    "0,0": "com.elgato.volume-controller.output-device-control",
    "1,0": "com.elgato.volume-controller.input-device-control",
}


def placed(uuid_, name, settings):
    return {
        "ActionID": str(uuid.uuid4()),
        "LinkedTitle": True,
        "Name": name,
        "Plugin": PLUGIN,
        "Resources": None,
        "Settings": settings,
        "State": 0,
        "States": [{"FontFamily": "", "FontSize": 12, "FontStyle": "", "FontUnderline": False, "OutlineThickness": 2, "ShowTitle": True, "TitleAlignment": "bottom", "TitleColor": "#ffffff"}],
        "UUID": uuid_,
    }


NEW = {
    "0,0": placed("com.nickv.nanoleaf-dials.displays", "Display Brightness", {}),
    "1,0": placed("com.nickv.nanoleaf-dials.steps", "Brightness Steps", {"target": "room:Studio"}),
}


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
    enc = next(c for c in page["Controllers"] if c.get("Type") == "Encoder")["Actions"]

    if all(enc.get(k, {}).get("UUID") == v["UUID"] for k, v in NEW.items()):
        print("General already has the new dials; nothing to do.")
        return
    for k, want in EXPECTED.items():
        got = enc.get(k, {}).get("UUID")
        if got != want and got != NEW[k]["UUID"]:
            sys.exit(f"dial {k} holds {got!r}, expected {want!r}; not touching it")

    os.makedirs(BACKUPS, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y-%m-%d-%H%M%S")
    backup = os.path.join(BACKUPS, f"ProfilesV3-{stamp}-before-general-dials.tgz")
    with tarfile.open(backup, "w:gz") as tar:
        tar.add(PROFILES, arcname="ProfilesV3")
    print("backup:", backup)

    for k, action in NEW.items():
        enc[k] = action
    with open(page_path, "w") as f:
        json.dump(page, f, separators=(",", ":"))
    print("page:", page_path)
    print("dial 1 -> Display Brightness, dial 2 -> Brightness Steps (Studio)")


if __name__ == "__main__":
    main()
