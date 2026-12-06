import assert from "node:assert/strict";
import { test } from "node:test";

import { DisplayLevel, levelOf, parseDisplays, type Display, type DisplaysApi } from "../src/displays.js";
import { snapStep } from "../src/feel.js";

test("stepped dial walks 25, 50, 75, 100 and off", () => {
  assert.equal(snapStep(0, false, 1), 25);
  assert.equal(snapStep(25, true, 1), 50);
  assert.equal(snapStep(50, true, 1), 75);
  assert.equal(snapStep(75, true, 1), 100);
  assert.equal(snapStep(100, true, 1), 100);
  assert.equal(snapStep(100, true, -1), 75);
  assert.equal(snapStep(25, true, -1), 0);
  assert.equal(snapStep(0, false, -1), 0);
});

test("stepped dial snaps an in-between level to the next step", () => {
  assert.equal(snapStep(42, true, 1), 50);
  assert.equal(snapStep(42, true, -1), 25);
  assert.equal(snapStep(10, true, -1), 0);
  assert.equal(snapStep(90, true, 1), 100);
});

test("an off light counts as 0 whatever brightness it remembers", () => {
  assert.equal(snapStep(75, false, 1), 25);
});

test("a fast spin moves several steps", () => {
  assert.equal(snapStep(0, false, 3), 75);
  assert.equal(snapStep(100, true, -9), 0);
});

test("displays: parse helper output and pick the main display's level", () => {
  const d = parseDisplays('[{"id":1,"main":true,"brightness":88},{"id":4,"main":false,"brightness":69}]');
  assert.deepEqual(d, [
    { id: 1, main: true, brightness: 88 },
    { id: 4, main: false, brightness: 69 },
  ]);
  assert.equal(levelOf(d), 88);
  assert.equal(levelOf([]), null);
});

function fakeDisplays(levels: number[]) {
  const shown: Display[] = levels.map((b, i) => ({ id: i + 1, main: i === 0, brightness: b }));
  const sets: number[] = [];
  const api: DisplaysApi = {
    async read() {
      return shown.map((d) => ({ ...d }));
    },
    async setAll(level) {
      sets.push(level);
      for (const d of shown) d.brightness = level;
      return shown.map((d) => ({ ...d }));
    },
    async togglePower() {
      return { asleep: true };
    },
  };
  return { api, shown, sets };
}

test("displays: first turn moves both displays to one level", async () => {
  const f = fakeDisplays([88, 69]);
  const lvl = new DisplayLevel(f.api);
  await lvl.nudge(5);
  assert.deepEqual(f.sets, [93]);
  assert.deepEqual(f.shown.map((d) => d.brightness), [93, 93]);
  await lvl.nudge(-5);
  assert.equal(lvl.level, 88);
});

test("displays: level stays within 0..100", async () => {
  const f = fakeDisplays([98, 98]);
  const lvl = new DisplayLevel(f.api);
  await lvl.nudge(10);
  assert.equal(lvl.level, 100);
  await lvl.set(-20);
  assert.equal(lvl.level, 0);
});

test("displays: turns during a slow write collapse into the newest value", async () => {
  const f = fakeDisplays([50, 50]);
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const slow: DisplaysApi = {
    read: f.api.read,
    togglePower: f.api.togglePower,
    async setAll(level) {
      await gate;
      return f.api.setAll(level);
    },
  };
  const lvl = new DisplayLevel(slow);
  await lvl.refresh();
  const first = lvl.set(55);
  void lvl.set(60);
  void lvl.set(65);
  release();
  await first;
  assert.deepEqual(f.sets, [55, 65]);
});

import { parseScenes, sceneLook } from "../src/scenes.js";

test("scenes: parse HomeClaw's list, drop nameless ones, sort by name", () => {
  const out = JSON.stringify([
    { id: "B", name: "Moonlight", rooms: [] },
    { id: "C", name: "", rooms: [] },
    { id: "A", name: "Aurora magic", rooms: [] },
  ]);
  assert.deepEqual(parseScenes(out), [
    { id: "A", name: "Aurora magic" },
    { id: "B", name: "Moonlight" },
  ]);
});

test("scenes: each of Nick's four gets its own icon", () => {
  assert.equal(sceneLook("Productive"), "productive");
  assert.equal(sceneLook("Reading Light"), "reading");
  assert.equal(sceneLook("Moonlight"), "moonlight");
  assert.equal(sceneLook("Aurora magic"), "aurora");
  assert.equal(sceneLook("Netflix"), "scene");
  assert.equal(sceneLook(undefined), "scene");
});

import { darkMode, desktopIcons } from "../src/toggles.js";

test("toggles call the helper and read back the state", async () => {
  const calls: string[][] = [];
  const run = async (args: string[]) => {
    calls.push(args);
    return args[0] === "icons" ? `{"hidden":${args[1] === "toggle"}}` : `{"dark":true}`;
  };
  assert.equal(await desktopIcons(run).read(), false);
  assert.equal(await desktopIcons(run).toggle(), true);
  assert.equal(await darkMode(run).toggle(), true);
  assert.deepEqual(calls, [["icons"], ["icons", "toggle"], ["dark", "toggle"]]);
});

test("a toggle refuses output without its field", async () => {
  await assert.rejects(desktopIcons(async () => `{"dark":true}`).read(), /unexpected output/);
});
