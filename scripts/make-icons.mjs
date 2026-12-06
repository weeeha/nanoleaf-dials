// Writes every icon the manifest names. Run with: npm run icons
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const root = "com.nickv.nanoleaf-dials.sdPlugin/imgs";
const hex = (cx, cy, r) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

const svg = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 72 72">${body}</svg>`;

// Three Shapes hexagons, the way they sit on a wall.
const panels = (fills, stroke = "none") =>
  [
    [24, 26],
    [48, 26],
    [36, 46.8],
  ]
    .map(([x, y], i) => `<polygon points="${hex(x, y, 13)}" fill="${fills[i]}" stroke="${stroke}" stroke-width="2.5" stroke-linejoin="round"/>`)
    .join("");

// Two monitors side by side, for the display dial.
const monitors = (fill, stroke) =>
  [8, 38]
    .map((x) => `<rect x="${x}" y="18" width="26" height="20" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="3"/><path d="M${x + 13} 38v8M${x + 6} 48h14" stroke="${stroke}" stroke-width="3" stroke-linecap="round"/>`)
    .join("");

const files = {
  "actions/brightness/icon.svg": svg(20, panels(["none", "none", "none"], "#fff")),
  "actions/brightness/key-on.svg": svg(72, panels(["#ffe9b8", "#ffd27a", "#ffbe4d"])),
  "actions/brightness/key-off.svg": svg(72, panels(["#3a3a3a", "#333", "#2c2c2c"])),
  "actions/color/icon.svg": svg(20, panels(["#fff", "none", "none"], "#fff")),
  "actions/color/key.svg": svg(72, panels(["#ff9d3c", "#fff1dc", "#b9d4ff"])),
  "actions/steps/icon.svg": svg(20, panels(["#fff", "#fff", "none"], "#fff")),
  "actions/steps/key.svg": svg(72, `${panels(["#ffd27a", "#ffd27a", "#3a3a3a"])}`),
  "actions/displays/icon.svg": svg(20, monitors("none", "#fff")),
  "actions/displays/key.svg": svg(72, monitors("#bfe0ff", "#e8f4ff")),
  "actions/scene/icon.svg": svg(20, `<path d="M36 10l4 12h12l-10 8 4 12-10-7-10 7 4-12-10-8h12z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/>`),
  "actions/scene/scene.svg": svg(72, `<path d="M36 12l5 14h15l-12 9 5 15-13-9-13 9 5-15-12-9h15z" fill="#ffd27a"/>`),
  // Productive: bright cool daylight.
  "actions/scene/productive.svg": svg(72, `<circle cx="36" cy="30" r="11" fill="#f4f8ff"/>${Array.from({ length: 8 }, (_, i) => {
    const a = (Math.PI / 4) * i;
    return `<line x1="${36 + 16 * Math.cos(a)}" y1="${30 + 16 * Math.sin(a)}" x2="${36 + 23 * Math.cos(a)}" y2="${30 + 23 * Math.sin(a)}" stroke="#bcd8ff" stroke-width="4" stroke-linecap="round"/>`;
  }).join("")}`),
  // Reading Light: a warm lamp.
  "actions/scene/reading.svg": svg(72, `<path d="M22 34 L30 14 H42 L50 34 Z" fill="#ffc46b"/><rect x="34" y="34" width="4" height="14" fill="#c9a36a"/><rect x="26" y="48" width="20" height="4" rx="2" fill="#c9a36a"/><ellipse cx="36" cy="36" rx="16" ry="3" fill="#ffe2a8" opacity="0.6"/>`),
  // Moonlight: crescent and a star.
  "actions/scene/moonlight.svg": svg(72, `<path d="M42 14a18 18 0 1 0 12 30a15 15 0 1 1-12-30z" fill="#9fb8ff"/><circle cx="52" cy="18" r="2.5" fill="#dfe8ff"/>`),
  // Aurora magic: green and violet bands.
  "actions/scene/aurora.svg": svg(72, `<path d="M8 38 C20 18, 30 46, 42 26 S60 22, 64 14" fill="none" stroke="#4be3a0" stroke-width="7" stroke-linecap="round"/><path d="M8 50 C22 32, 32 56, 46 38 S60 34, 64 28" fill="none" stroke="#a36bff" stroke-width="7" stroke-linecap="round"/>`),
  // Desktop icons: a screen with icons; crossed out on the key that hides them.
  "actions/icons/icon.svg": svg(20, `<rect x="10" y="14" width="52" height="40" rx="5" fill="none" stroke="#fff" stroke-width="5"/><rect x="20" y="23" width="9" height="9" fill="#fff"/><rect x="20" y="37" width="9" height="9" fill="#fff"/>`),
  "actions/icons/shown.svg": svg(72, `<rect x="10" y="14" width="52" height="40" rx="5" fill="#2f6fd6"/><rect x="17" y="21" width="10" height="10" rx="2" fill="#f4f8ff"/><rect x="17" y="36" width="10" height="10" rx="2" fill="#f4f8ff"/><rect x="31" y="21" width="10" height="10" rx="2" fill="#f4f8ff"/>`),
  "actions/icons/hidden.svg": svg(72, `<rect x="10" y="14" width="52" height="40" rx="5" fill="#2f6fd6"/><rect x="17" y="21" width="10" height="10" rx="2" fill="#f4f8ff"/><rect x="17" y="36" width="10" height="10" rx="2" fill="#f4f8ff"/><rect x="31" y="21" width="10" height="10" rx="2" fill="#f4f8ff"/><path d="M14 58L58 10" stroke="#2b2f38" stroke-width="8" stroke-linecap="round"/><path d="M14 58L58 10" stroke="#cfd6e4" stroke-width="4" stroke-linecap="round"/>`),
  // Dark mode keys show what a press does: a moon switches to dark, a sun to light.
  "actions/darkmode/icon.svg": svg(20, `<path d="M46 12a24 24 0 1 0 14 34a19 19 0 0 1-14-34z" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>`),
  "actions/darkmode/moon.svg": svg(72, `<path d="M42 12a23 23 0 1 0 16 33a18 18 0 0 1-16-33z" fill="#cfd6e4"/>`),
  "actions/darkmode/sun.svg": svg(72, `<circle cx="36" cy="34" r="11" fill="#ffd27a"/>${Array.from({ length: 8 }, (_, i) => { const a = (Math.PI / 4) * i; return `<path d="M${(36 + 17 * Math.cos(a)).toFixed(1)} ${(34 + 17 * Math.sin(a)).toFixed(1)}L${(36 + 25 * Math.cos(a)).toFixed(1)} ${(34 + 25 * Math.sin(a)).toFixed(1)}" stroke="#ffd27a" stroke-width="4" stroke-linecap="round"/>`; }).join("")}`),
  "actions/lock/icon.svg": svg(20, `<rect x="16" y="32" width="40" height="30" rx="5" fill="none" stroke="#fff" stroke-width="5"/><path d="M24 32v-8a12 12 0 0 1 24 0v8" fill="none" stroke="#fff" stroke-width="5"/>`),
  "actions/lock/key.svg": svg(72, `<path d="M26 30v-6a10 10 0 0 1 20 0v6" fill="none" stroke="#cfd6e4" stroke-width="5" stroke-linecap="round"/><rect x="18" y="30" width="36" height="26" rx="5" fill="#cfd6e4"/><circle cx="36" cy="41" r="3.5" fill="#2b2f38"/><rect x="34.5" y="42" width="3" height="7" rx="1.5" fill="#2b2f38"/>`),
  "plugin/category-icon.svg": svg(28, panels(["none", "none", "none"], "#fff")),
};

for (const [name, content] of Object.entries(files)) {
  const file = path.join(root, name);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, content);
}

// The plugin tile must be a PNG.
const tile = svg(
  288,
  `<rect width="72" height="72" rx="14" fill="#16211b"/>${panels(["#ffe9b8", "#7be0a0", "#3fd0c9"])}`
);
await sharp(Buffer.from(tile)).resize(256, 256).png().toFile(path.join(root, "plugin/marketplace.png"));
await sharp(Buffer.from(tile), { density: 288 }).resize(512, 512).png().toFile(path.join(root, "plugin/marketplace@2x.png"));
console.log("icons written");
