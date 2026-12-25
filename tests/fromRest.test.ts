import { describe, expect, test } from 'vitest';
import { launchFromRest, settle, type Cut } from '../engine/launch/fromRest';
import type { LaunchResult } from '../engine/launch/measureLaunch';
import { focalFrom, lensView } from '../engine/calibrate/camera';
import { makeShot, randomShot } from './bench';
const M = 0.44704;
/** What the app does once the club finder has said roughly where the ball sat and when it left. */
function measure(seed: number) {
  const s = makeShot(randomShot(seed, { fps: 240, camera: { view: 'face_on' } } as never)), T = s.truth, at = s.impactFrame - 1, r = T.frames[at - 2].ball, right = T.frames[at + 3].ball.u > r.u, start = { x: r.u + 1.5, y: r.v - 1, d: 1.08 * r.d };
  const cut = (a: number, b: number, x: number, y: number, x1: number, y1: number): Cut => { const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y)), c = { x: x0, y: y0, w: Math.min(s.width, Math.round(x1)) - x0, h: Math.min(s.height, Math.round(y1)) - y0 }, k = Array.from({ length: Math.min(s.frameCount - 1, b) - Math.max(0, a) + 1 }, (_, i) => Math.max(0, a) + i); return { frames: k.map(i => s.grey(i, { crop: c })), times: k.map(i => s.times[i]), W: c.w, H: c.h, x0, y0 }; };
  const m = Math.max(40, 4 * r.d), pad = Math.max(200, 9 * r.d), near = (a: number, b: number) => cut(a, b, r.u - m, r.v - m, r.u + m, r.v + m), f = Math.max(0, at - 8);
  const q = launchFromRest({ before: near(at - 18, at - 2), after: near(at + 6, at + 10), flight: cut(f, at + 8, right ? r.u - pad : 0, r.v - 400, right ? s.width : r.u + pad, r.v + 5 * r.d), restFrame: Math.min(5, at - f), start, width: s.width, height: s.height, focalPx: focalFrom(lensView('main').hfovDeg, s.width, s.height), spinRpm: 2700, readout: 'unknown' });
  return { q, T };
}
describe('ball speed from where the ball sat', () => {
  test.each([8202, 8212])('made-up shot %i: speed and launch inside their ranges, and the range is not huge', seed => {
    const { q, T } = measure(seed); expect(q.ok).toBe(true); if (!q.ok) return; const f = q.fit;
    expect(f.low / M).toBeLessThan(T.ballMph); expect(f.high / M).toBeGreaterThan(T.ballMph); expect(f.launchLow).toBeLessThan(T.launchDeg); expect(f.launchHigh).toBeGreaterThan(T.launchDeg); expect((f.high - f.low) / f.speedMps).toBeLessThan(0.3);
  }, 90000);
});
describe('two answers for one shot', () => {
  const one = (v: number, sd: number, launch = 12) => ({ ok: true, cost: 1, found: null, rest: null, looks: [], fit: { speedMps: v, speedSd: sd, low: v - 2 * sd, high: v + 2 * sd, launchDeg: launch, launchSdDeg: 1, launchLow: launch - 2, launchHigh: launch + 2 } }) as unknown as LaunchResult, no = { ok: false, reason: 'x', found: null, rest: null, looks: [] } as LaunchResult;
  test('when they agree the surer one is used as it is', () => { const r = settle(one(70, 3), one(71, 1)); expect(r!.ok && r!.fit.speedMps).toBe(71); expect(r!.ok && r!.fit.speedSd).toBe(1); });
  test('when they disagree the range covers both', () => { const r = settle(one(70, 1), one(50, 1.5)); expect(r!.ok && r!.fit.low).toBe(47); expect(r!.ok && r!.fit.high).toBe(72); expect(r!.ok && r!.fit.speedSd).toBeGreaterThan(8); });
  test('one answer is enough, and none stays none', () => { expect(settle(no, one(60, 1))!.ok).toBe(true); expect(settle(no, null)!.ok).toBe(false); expect(settle(null, null)).toBeNull(); });
  test('a slow ball stays whole and bright, so if the closer look at the resting ball did not see it leave, it was not the ball', () => { const sized = { ...no, rest: { x: 1, y: 1, d: 18, sd: 0.3 } } as LaunchResult; expect(settle(sized, one(11, 2), 240)!.ok).toBe(false); expect(settle(sized, one(60, 2), 240)!.ok).toBe(true); expect(settle(no, one(11, 2), 240)!.ok).toBe(true); });
});
