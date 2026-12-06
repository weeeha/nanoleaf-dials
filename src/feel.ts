/**
 * How the dials feel. Pure numbers, no I/O, so this is the one place to tune.
 *
 * `ticks` is how many detents the dial moved in one event: 1 or -1 for a slow
 * turn, larger when it is spun quickly. Sign is the direction.
 */

/** Brightness change in percent for one dial event. */
export function brightnessStep(ticks: number): number {
  // Slow turn: 2% per detent, fine enough to match a level by eye.
  // Fast spin: each extra detent counts double, so off to full is one flick.
  const speed = Math.abs(ticks);
  const perTick = speed >= 3 ? 4 : 2;
  return ticks * perTick;
}

/** Colour temperature change in Kelvin for one dial event. */
export function temperatureStep(ticks: number): number {
  return ticks * 100;
}

/** Hue change in degrees for one dial event. */
export function hueStep(ticks: number): number {
  return ticks * 6;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Keep a hue on the 0..359 colour wheel, wrapping in both directions. */
export function wrapHue(deg: number): number {
  return ((Math.round(deg) % 360) + 360) % 360;
}

/** The four brightness levels HomeClaw's menu offers for a light. */
export const STEPS = [25, 50, 75, 100] as const;

/**
 * Where a stepped dial lands after `ticks` detents.
 * Returns a level from STEPS, or 0 for off.
 *
 * - Off, turned right: 25, then up from there.
 * - On at a level between steps (say 42): right goes to the next step up (50),
 *   left to the next step down (25).
 * - Left past 25 switches the light off; right stops at 100.
 */
export function snapStep(current: number, on: boolean, ticks: number): number {
  const ladder = [0, ...STEPS];
  const level = on ? clamp(current, 0, 100) : 0;
  let i: number;
  if (ticks > 0) {
    // Highest index at or below the current level, then move up.
    i = ladder.reduce((best, v, idx) => (v <= level ? idx : best), 0) + ticks;
  } else if (ticks < 0) {
    // Lowest index at or above the current level, then move down.
    const above = ladder.findIndex((v) => v >= level);
    i = (above === -1 ? ladder.length - 1 : above) + ticks;
  } else {
    return level;
  }
  return ladder[clamp(i, 0, ladder.length - 1)];
}

/** Display brightness change in percent for one dial event. */
export function displayStep(ticks: number): number {
  return ticks * 5;
}
