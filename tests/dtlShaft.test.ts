import { expect, test } from 'vitest';
import type { Vec3 } from '../engine/flight/fly';
import { fitShaftPlane, shaftTilt } from '../engine/dtl/shaftFit';
import { benchView } from './dtlBench';
/** True tilts from the bench golfer's own 3D pose. */
export function shaftTruth(c: ReturnType<typeof benchView>) {
  const T = c.shot.truth, tilt = (t: number) => { const p = c.shot.at(t); return shaftTilt(p.hands, p.head); }, rise = (t: number) => { const p = c.shot.at(t); return Math.asin((p.head[1] - p.hands[1]) / Math.hypot(...p.head.map((x, j) => x - p.hands[j]))); };
  let a = T.topS + 0.02, b = T.contactS; for (let n = 0; n < 40; n++) { const m = (a + b) / 2; if (rise(m) > Math.PI / 4) a = m; else b = m; } return { address: tilt(T.takeawayS - 0.02), impact: tilt(T.contactS - 1e-5), down: tilt(a), downS: a };
}
export const runShaft = (seed: number) => { const c = benchView(seed, 'down_the_line'); return { c, truth: shaftTruth(c), fit: fitShaftPlane(c.setup, c.shafts, { hitS: c.impactS, topS: c.topS, hand: c.shot.o.hand }) }; };
test('tilt of a shaft seen along the target line', () => {
  expect(shaftTilt([0, 1, -1] as Vec3, [0, 0, 0])).toBeCloseTo(45, 9); expect(shaftTilt([0.4, 1, 1] as Vec3, [0, 0, 0])).toBeCloseTo(45, 9); // leaning toward the target changes nothing
});
test('shaft plane at address, halfway down and at the hit: right, and the range holds the truth', () => {
  const miss: number[] = []; let held = 0, all = 0;
  for (let s = 900; s < 915; s++) { const { truth, fit } = runShaft(s); expect(fit).not.toBeNull();
    for (const [m, t] of [[fit!.address, truth.address], [fit!.impact, truth.impact], [fit!.downswing, truth.down], [fit!.impactShift, truth.impact - truth.address], [fit!.downShift, truth.down - truth.address]] as const) if (m.value !== null) { all++; miss.push(Math.abs(m.value - t)); if (t >= m.low! && t <= m.high!) held++; } }
  miss.sort((a, b) => a - b); expect(all).toBeGreaterThan(60); expect(miss[miss.length >> 1]).toBeLessThan(1.5); expect(held / all).toBeGreaterThan(0.9);
});
test('hands or club not seen at address: empty with a reason, never a guess', () => {
  const c = benchView(901, 'down_the_line'), f = fitShaftPlane(c.setup, c.shafts.slice(8), { hitS: c.impactS, topS: c.topS, hand: c.shot.o.hand, addressS: 0.1 });
  expect(f?.address.value ?? null).toBeNull(); if (f) expect(f.address.reason).toBeTruthy();
});
