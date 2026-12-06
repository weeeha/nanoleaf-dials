/**
 * Warm-to-cool white on a light that only takes hue and saturation.
 *
 * Nanoleaf Shapes expose no writable colour temperature through Apple Home,
 * only hue (0..360) and saturation (0..100). So the temperature dial picks a
 * Kelvin value, and this file turns it into the hue and saturation of that
 * white: the colour of a glowing black body at that temperature, as RGB, then
 * as hue and saturation. It is an approximation: how close it looks depends on
 * the panels' own LEDs, and only an eye in the room can judge it.
 */

/** The dial's white range in Kelvin. Warmer than 2000 K reads as orange. */
export const CT_MIN = 2000;
export const CT_MAX = 6500;
export const CT_STEP = 100;

/** Black-body colour as RGB 0..255 (Tanner Helland's fit, good from 1000 to 40000 K). */
export function kelvinToRgb(kelvin: number): [number, number, number] {
  const t = kelvin / 100;
  const r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (n: number) => Math.max(0, Math.min(255, n));
  return [c(r), c(g), c(b)];
}

/** RGB to hue in degrees and saturation in percent (HSV). */
export function rgbToHueSat([r, g, b]: [number, number, number]): { hue: number; sat: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (max === 0 || d === 0) return { hue: 0, sat: 0 };
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { hue: (h * 60 + 360) % 360, sat: (d / max) * 100 };
}

/** The hue and saturation to send for a white of this temperature. Whole numbers. */
export function kelvinToHueSat(kelvin: number): { hue: number; sat: number } {
  const k = Math.max(CT_MIN, Math.min(CT_MAX, kelvin));
  const { hue, sat } = rgbToHueSat(kelvinToRgb(k));
  return { hue: Math.round(hue) % 360, sat: Math.round(sat) };
}

/** Every dial position on the white range, with what it sends. */
const TABLE = (() => {
  const rows: { kelvin: number; x: number; y: number }[] = [];
  for (let k = CT_MIN; k <= CT_MAX; k += CT_STEP) {
    const { hue, sat } = kelvinToHueSat(k);
    rows.push({ kelvin: k, ...polar(hue, sat) });
  }
  return rows;
})();

function polar(hue: number, sat: number): { x: number; y: number } {
  const rad = (hue * Math.PI) / 180;
  return { x: sat * Math.cos(rad), y: sat * Math.sin(rad) };
}

/**
 * Read a light back: if its hue and saturation sit on the white range, which
 * Kelvin is it? Null when it is a colour, so the dial knows it is in colour.
 * `tolerance` is in saturation points, to allow for rounding in Apple Home.
 */
export function hueSatToKelvin(hue: number, sat: number, tolerance = 4): number | null {
  const p = polar(hue, sat);
  let best = TABLE[0];
  let bestD = Infinity;
  for (const row of TABLE) {
    const d = Math.hypot(row.x - p.x, row.y - p.y);
    if (d < bestD) {
      best = row;
      bestD = d;
    }
  }
  return bestD <= tolerance ? best.kelvin : null;
}
