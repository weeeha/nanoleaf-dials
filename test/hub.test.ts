import assert from "node:assert/strict";
import { test } from "node:test";

import type { Api, Listed, StatePatch } from "../src/homeclaw.js";
import { Hub, STUDIO } from "../src/hub.js";
import { kelvinToHueSat } from "../src/whites.js";

type Fake = Listed & { hue: number; sat: number };

/** An in-memory stand-in for Apple Home: one light in the Studio, two elsewhere. */
function fakeHome() {
  const lights = new Map<string, Fake>();
  const add = (id: string, name: string, room: string) =>
    lights.set(id, { id, name, room, reachable: true, on: true, brightness: 50, hue: 0, sat: 0 });
  add("main", "Main light", "Studio");
  add("wall", "Wall Light", "Living Room");
  add("bed", "Bed Shapes", "Bed");
  const writes: { id: string; patch: StatePatch }[] = [];
  let down = false;
  const api: Api = {
    async list() {
      if (down) throw new Error("homeclaw-cli list: socket not found");
      return [...lights.values()].map(({ hue: _h, sat: _s, ...l }) => ({ ...l }));
    },
    async readColor(id) {
      const l = lights.get(id)!;
      return { hue: l.hue, sat: l.sat };
    },
    async setState(id, patch) {
      writes.push({ id, patch: { ...patch } });
      const l = lights.get(id)!;
      if (patch.on !== undefined) l.on = patch.on;
      if (patch.brightness !== undefined) l.brightness = patch.brightness;
      if (patch.hue !== undefined) l.hue = patch.hue;
      if (patch.sat !== undefined) l.sat = patch.sat;
    },
  };
  return { api, lights, writes, goDown: () => (down = true) };
}

async function makeHub(fake = fakeHome()) {
  let now = 1_000_000;
  const hub = new Hub({ api: fake.api, now: () => now });
  await hub.start();
  hub.stop();
  hub.retain();
  return { hub, fake, advance: (ms: number) => (now += ms) };
}

const settle = () => new Promise((r) => setTimeout(r, 5));

test("the default target is the Studio, never every light in the home", async () => {
  const { hub, fake } = await makeHub();
  for (const target of [undefined, "all", STUDIO]) {
    assert.equal(hub.summary(target).total, 1, `target ${target}`);
    assert.equal(hub.labelFor(target), "Studio");
  }
  hub.adjust(undefined, "brightness", 10);
  await settle();
  assert.deepEqual(new Set(fake.writes.map((w) => w.id)), new Set(["main"]));
  assert.equal(fake.lights.get("wall")!.brightness, 50, "other rooms stay untouched");
  assert.equal(fake.lights.get("bed")!.brightness, 50);
});

test("the dropdown offers the Studio first, then each light with its room", async () => {
  const { hub } = await makeHub();
  assert.deepEqual(hub.targets().map((t) => t.label), [
    "Studio",
    "Bed Shapes (Bed)",
    "Wall Light (Living Room)",
    "Main light (Studio)",
  ]);
  assert.equal(hub.targets()[0].value, STUDIO);
});

test("one light can be targeted by its Apple Home id", async () => {
  const { hub, fake } = await makeHub();
  hub.adjust("wall", "brightness", -10);
  await settle();
  assert.equal(fake.lights.get("wall")!.brightness, 40);
  assert.equal(fake.lights.get("main")!.brightness, 50);
});

test("a fast spin is merged into few writes and ends on the last value", async () => {
  const { hub, fake } = await makeHub();
  for (let i = 0; i < 20; i++) hub.adjust(STUDIO, "brightness", 2);
  await settle();
  assert.equal(fake.lights.get("main")!.brightness, 90);
  assert.ok(fake.writes.length <= 3, `expected merged writes, got ${fake.writes.length}`);
});

test("brightness stops at 1 and 100", async () => {
  const { hub } = await makeHub();
  hub.adjust(STUDIO, "brightness", 500);
  assert.equal(hub.summary(STUDIO).brightness, 100);
  hub.adjust(STUDIO, "brightness", -500);
  assert.equal(hub.summary(STUDIO).brightness, 1);
});

test("the temperature dial sends a white as hue and saturation", async () => {
  const { hub, fake } = await makeHub();
  assert.equal(hub.summary(STUDIO).ct, 6500, "hue 0 / sat 0 reads as the coolest white");
  hub.adjust(STUDIO, "ct", -3800);
  await settle();
  const s = hub.summary(STUDIO);
  assert.equal(s.ct, 2700);
  assert.equal(s.colorMode, "ct");
  const sent = fake.writes.at(-1)!.patch;
  assert.deepEqual({ hue: sent.hue, sat: sent.sat }, kelvinToHueSat(2700));
  assert.equal("ct" in sent, false, "no colour temperature goes to Apple Home");
});

test("temperature stays inside the white range", async () => {
  const { hub } = await makeHub();
  hub.adjust(STUDIO, "ct", 99_999);
  assert.equal(hub.summary(STUDIO).ct, 6500);
  hub.adjust(STUDIO, "ct", -99_999);
  assert.equal(hub.summary(STUDIO).ct, 2000);
});

test("turning a dial while the light is off switches it on", async () => {
  const { hub, fake } = await makeHub();
  hub.toggle(STUDIO);
  await settle();
  assert.equal(fake.lights.get("main")!.on, false);
  hub.adjust(STUDIO, "ct", -100);
  await settle();
  assert.equal(fake.lights.get("main")!.on, true);
});

test("hue wraps around the wheel and adds colour to a white light", async () => {
  const { hub, fake } = await makeHub();
  hub.adjust(STUDIO, "hue", -6);
  await settle();
  assert.equal(fake.lights.get("main")!.hue, 354);
  assert.equal(fake.lights.get("main")!.sat, 100);
  assert.equal(hub.summary(STUDIO).colorMode, "hs");
});

test("a colour set in the Home app reads back as colour, a white as Kelvin", async () => {
  const fake = fakeHome();
  Object.assign(fake.lights.get("main")!, kelvinToHueSat(3000));
  const { hub, advance } = await makeHub(fake);
  assert.equal(hub.summary(STUDIO).colorMode, "ct");
  assert.equal(hub.summary(STUDIO).ct, 3000);
  Object.assign(fake.lights.get("main")!, { hue: 240, sat: 100 });
  advance(61_000);
  for (let i = 0; i < 60; i++) await hub.tick();
  assert.equal(hub.summary(STUDIO).colorMode, "hs");
  assert.equal(hub.summary(STUDIO).hue, 240);
});

test("a poll right after a write does not overwrite the dial's value", async () => {
  const { hub, fake, advance } = await makeHub();
  hub.adjust(STUDIO, "brightness", 20);
  await settle();
  fake.lights.get("main")!.brightness = 5; // Apple Home still reports an old value
  for (let i = 0; i < 8; i++) await hub.tick();
  assert.equal(hub.summary(STUDIO).brightness, 70);
  advance(3000);
  for (let i = 0; i < 8; i++) await hub.tick();
  assert.equal(hub.summary(STUDIO).brightness, 5, "after settling, Apple Home is the source of truth");
});

test("no polling while no dial is on screen", async () => {
  const { hub, fake } = await makeHub();
  hub.release();
  fake.lights.get("main")!.brightness = 80;
  for (let i = 0; i < 16; i++) await hub.tick();
  assert.equal(hub.summary(STUDIO).brightness, 50);
});

test("when HomeClaw does not answer, the dial says so", async () => {
  const fake = fakeHome();
  fake.goDown();
  const { hub } = await makeHub(fake);
  const s = hub.summary(STUDIO);
  assert.equal(s.total, 0);
  assert.equal(s.homeclawDown, true);
});
