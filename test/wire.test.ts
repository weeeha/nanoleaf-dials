import assert from "node:assert/strict";
import { test } from "node:test";

import { brightnessStep, wrapHue } from "../src/feel.js";
import { homeClaw, parseColor, parseList, setCalls } from "../src/homeclaw.js";
import { CT_MAX, CT_MIN, CT_STEP, hueSatToKelvin, kelvinToHueSat } from "../src/whites.js";

// Trimmed from real `homeclaw-cli list --category lightbulb --json` output (2026-11-30).
const LIST = JSON.stringify([
  { category: "lightbulb", id: "K-1", manufacturer: "Nanoleaf", name: "Kitchen Bulb", reachable: true, room: "Kitchen", state: { brightness: "100", color_temperature: "153", power: "true" } },
  { category: "lightbulb", id: "5E1E61EE-D068-5297-90CF-9B454941FB06", manufacturer: "Nanoleaf", name: "Main light", reachable: true, room: "Studio", state: { brightness: "50", power: "true" } },
  { category: "lightbulb", id: "H-1", manufacturer: "Philips", name: "Hue Lamp", reachable: true, room: "Studio", state: { brightness: "10", power: "false" } },
  { category: "lightbulb", id: "B-1", manufacturer: "Nanoleaf", name: "Bed Shapes", reachable: false, room: "Bed", state: { brightness: "100", power: "false" } },
]);

// The shape of `homeclaw-cli get <id> --json`: characteristics sit under services.
const GET = JSON.stringify({
  id: "5E1E61EE-D068-5297-90CF-9B454941FB06",
  name: "Main light",
  services: [
    { name: "Main light", characteristics: [{ name: "A18E6902-CFA1", value: "Aurora magic", writable: false }] },
    {
      name: "Main light",
      characteristics: [
        { name: "hue", value: "28", writable: true },
        { name: "saturation", value: "66", writable: true },
        { name: "brightness", value: "50", writable: true },
        { name: "power", value: "true", writable: true },
      ],
    },
  ],
});

test("list keeps Nanoleaf lights only, with room, power and brightness as numbers", () => {
  const lights = parseList(LIST);
  assert.deepEqual(
    lights.map((l) => [l.name, l.room, l.on, l.brightness, l.reachable]),
    [
      ["Bed Shapes", "Bed", false, 100, false],
      ["Kitchen Bulb", "Kitchen", true, 100, true],
      ["Main light", "Studio", true, 50, true],
    ]
  );
});

test("get gives hue and saturation from under the services", () => {
  assert.deepEqual(parseColor(GET), { hue: 28, sat: 66 });
  assert.throws(() => parseColor(JSON.stringify({ services: [] })));
});

test("each changed value is one set, no read-back, off last and on first", () => {
  const id = "X";
  assert.deepEqual(setCalls(id, { brightness: 55.4 }), [["set", "X", "brightness", "55", "--no-verify", "--json"]]);
  assert.deepEqual(
    setCalls(id, { brightness: 10, on: false }).map((c) => c[2] + "=" + c[3]),
    ["brightness=10", "power=false"]
  );
  assert.deepEqual(
    setCalls(id, { sat: 66, hue: 28, on: true }).map((c) => c[2] + "=" + c[3]),
    ["power=true", "hue=28", "saturation=66"]
  );
});

test("the API only ever runs list, get and set", async () => {
  const runs: string[][] = [];
  const api = homeClaw(async (args) => {
    runs.push(args);
    if (args[0] === "list") return LIST;
    if (args[0] === "get") return GET;
    return `{"success":true}`;
  });
  await api.list();
  await api.readColor("X");
  await api.setState("X", { on: true, brightness: 40, hue: 30, sat: 60 });
  assert.deepEqual(new Set(runs.map((r) => r[0])), new Set(["list", "get", "set"]));
  assert.deepEqual(runs.filter((r) => r[0] === "set").map((r) => r[2]), ["power", "brightness", "hue", "saturation"]);
});

test("a set that reports an error fails, so the dial can show it", async () => {
  const api = homeClaw(async () => `{"error":"Accessory not reachable"}`);
  await assert.rejects(api.setState("X", { brightness: 40 }), /not reachable/);
});

test("whites: warm is orange-ish, cool is nearly white, and they read back", () => {
  const warm = kelvinToHueSat(2700);
  assert.ok(warm.hue >= 20 && warm.hue <= 40, `2700 K hue ${warm.hue}`);
  assert.ok(warm.sat >= 55 && warm.sat <= 75, `2700 K sat ${warm.sat}`);
  assert.ok(kelvinToHueSat(6500).sat <= 5);
  for (let k = CT_MIN; k <= CT_MAX; k += CT_STEP) {
    const { hue, sat } = kelvinToHueSat(k);
    assert.equal(hueSatToKelvin(hue, sat), k, `${k} K round trip`);
  }
  assert.equal(hueSatToKelvin(240, 100), null, "blue is a colour, not a white");
  assert.equal(hueSatToKelvin(0, 0), 6500, "no saturation is the coolest white");
});

test("dial feel: slow is fine, fast is quick, direction is kept", () => {
  assert.equal(brightnessStep(1), 2);
  assert.equal(brightnessStep(-1), -2);
  assert.equal(brightnessStep(4), 16);
  assert.equal(wrapHue(-6), 354);
  assert.equal(wrapHue(366), 6);
});
