/**
 * Real-light check through the same code the brightness dial runs:
 * Hub.adjust -> HomeClaw `set`. Moves the Studio one dial click brighter,
 * reads the value back from Apple Home with a separate `list`, then puts it back.
 *
 *   npx tsx scripts/check-light.ts
 *
 * Touches only the Studio room, only brightness.
 */
import { execFileSync } from "node:child_process";

import { brightnessStep } from "../src/feel.js";
import { CLI, homeClaw } from "../src/homeclaw.js";
import { Hub, STUDIO } from "../src/hub.js";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Read Apple Home directly, not through the hub, so the check is independent. */
function studioBrightness(): Record<string, string> {
  const raw = JSON.parse(execFileSync(CLI, ["list", "--room", "Studio", "--json"]).toString());
  return Object.fromEntries(raw.map((l: any) => [l.name, `${l.state?.brightness}% power=${l.state?.power}`]));
}

const api = homeClaw();
const timed: number[] = [];
const hub = new Hub({
  api: {
    ...api,
    async setState(id, patch) {
      const t = Date.now();
      await api.setState(id, patch);
      timed.push(Date.now() - t);
    },
  },
  log: (m) => console.log(`hub: ${m}`),
});
await hub.start();
hub.stop();

const step = brightnessStep(1);
console.log("before :", studioBrightness(), `(hub sees ${hub.summary(STUDIO).brightness}%)`);
hub.adjust(STUDIO, "brightness", step);
await sleep(3000);
console.log(`after +${step}:`, studioBrightness());
hub.adjust(STUDIO, "brightness", -step);
await sleep(3000);
console.log("restored:", studioBrightness());
console.log("set took (ms):", timed.join(", "));
