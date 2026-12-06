#!/usr/bin/env python3
"""Add the Lights page as a second (swipe) page of the "ClaudeCode" Stream Deck profile.

The deck jumps to the ClaudeCode profile whenever Claude.app is in front, so the
separate "Lights" profile is out of reach while working in Claude. This copies
the Lights page (Key Light brightness and temperature dials, Nanoleaf brightness
and white/colour dials, Nanoleaf on/off key) into a new page of ClaudeCode,
reached by swiping the touch strip.

    python3 scripts/add-lights-page.py

- Refuses to run while Stream Deck is running (the app rewrites profiles on exit).
- Does nothing if ClaudeCode already has a page with a Nanoleaf Dials action.
- Writes a dated tgz of ProfilesV3 to backups/ before touching anything.
- Only adds a page folder and appends its id to Pages.Pages. The existing pages,
  Pages.Current, Pages.Default and every other profile are left as they are.
"""
import copy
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
PLUGIN = "com.nickv.nanoleaf-dials"


def load(path):
    with open(path) as f:
        return json.load(f)


def profile_named(name):
    found = [d for d in os.listdir(PROFILES)
             if d.endswith(".sdProfile") and load(os.path.join(PROFILES, d, "manifest.json")).get("Name") == name]
    if len(found) != 1:
        sys.exit(f"expected one profile named {name!r}, found {len(found)}")
    return os.path.join(PROFILES, found[0])


def page_dir(profile, page_id):
    return os.path.join(profile, "Profiles", page_id.upper())


def actions(page):
    for c in page.get("Controllers", []):
        yield from (c.get("Actions") or {}).values()


def main():
    if subprocess.run(["pgrep", "-x", "Stream Deck"], capture_output=True).returncode == 0:
        sys.exit("Stream Deck is running. Quit it first (it rewrites profiles on exit).")

    claude = profile_named("ClaudeCode")
    lights = profile_named("Lights")
    top_path = os.path.join(claude, "manifest.json")
    top = load(top_path)

    for pid in top["Pages"]["Pages"]:
        page = load(os.path.join(page_dir(claude, pid), "manifest.json"))
        if any(a.get("Plugin", {}).get("UUID") == PLUGIN for a in actions(page)):
            print(f"ClaudeCode already has a lights page ({pid}); nothing to do.")
            return

    lights_top = load(os.path.join(lights, "manifest.json"))
    source = load(os.path.join(page_dir(lights, lights_top["Pages"]["Current"]), "manifest.json"))

    os.makedirs(BACKUPS, exist_ok=True)
    stamp = datetime.datetime.now().strftime("%Y-%m-%d-%H%M%S")
    backup = os.path.join(BACKUPS, f"ProfilesV3-{stamp}-before-lights-page.tgz")
    with tarfile.open(backup, "w:gz") as tar:
        tar.add(PROFILES, arcname="ProfilesV3")
    print("backup:", backup)

    page = copy.deepcopy(source)
    for a in actions(page):
        a["ActionID"] = str(uuid.uuid4())  # each placed action needs its own id

    pid = str(uuid.uuid4())
    d = page_dir(claude, pid)
    os.makedirs(os.path.join(d, "Images"))
    with open(os.path.join(d, "manifest.json"), "w") as f:
        json.dump(page, f, separators=(",", ":"))

    top["Pages"]["Pages"].append(pid)  # Current and Default stay as they are
    with open(top_path, "w") as f:
        json.dump(top, f, separators=(",", ":"))

    print(f"added page {pid} with {sum(1 for _ in actions(page))} actions")
    print("pages:", top["Pages"]["Pages"])


if __name__ == "__main__":
    main()
