// Attacks on engine/ball: clips and looks for which it gives a confident wrong speed. Every test here states the wanted behaviour, and failed when written. Whole-clip tests count over several seeds, because one clip can change with the bench's noise.
import { describe, expect, test } from 'vitest';
import { findShortFlight, type FlightFrames } from '../engine/ball/findFlight';
import { solveShortFlight, type Look } from '../engine/ball/shortFlight';
import { makeShot, randomShot, type ShotOptions } from './bench';
import { rng } from './synth';
const MPH = 0.44704;
/** Exact streak ends from the bench, plus half a pixel of noise. No pictures are drawn, so this tests the solver alone. */
function solved(seed: number, camera: ShotOptions['camera'], o: { prior?: number; readout?: 'known' | 'none' } = {}) {
  const made = randomShot(seed, { fps: 240, camera, look: { scene: 'plain' }, stampTickS: 1e-6, jitterMs: 0 }), s = makeShot(made), T = s.truth, g = rng(seed * 17 + 5), F = T.frames, D = T.rest.d, looks: Look[] = [];
  let last = s.impactFrame; while (F[last + 1].ball.ends[0].at < T.contactS) last++; while (F[last].ball.ends[0].at >= T.contactS) last--;
  for (let k = last + 1; k < F.length && looks.length < 3; k++) {
    const [A, B] = F[k].ball.ends, e = () => 0.5 * g.n(); if (![A, B].every(p => p.u > 5 && p.v > 5 && p.u < s.width - 5 && p.v < s.height - 5)) break; if (Math.hypot(A.u - T.rest.u, A.v - T.rest.v) < 1.2 * D) continue;
    looks.push({ t: s.times[k], tail: { u: A.u + e(), v: A.v + e() }, head: { u: B.u + e(), v: B.v + e() }, cov: [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(b => a === b ? 0.25 : 0)) });
  }
  const r = solveShortFlight({ looks, rest: { u: T.rest.u, v: T.rest.v, diameterPx: D * (1 + 0.012 * g.n()), diameterSdPx: 0.012 * D }, frameS: 1 / 240, focalPx: T.focalPx, cx: T.cx, cy: T.cy, width: s.width, height: s.height, spinRpm: 2700, rollDeg: made.camera!.rollDeg, startPriorSdDeg: o.prior ?? 12, pitchDeg: -T.camera.pitchDeg, pitchSdDeg: 2, timeSdS: 1e-5, ...(o.readout !== 'none' && { readout: made.readout }),
    hitAfter: { t: s.times[last], e: F[last].ball.ends[1].at < T.contactS ? 0.5 : -0.5 }, hitBefore: { t: s.times[last + 1], e: F[last + 1].ball.ends[0].at > T.contactS ? -0.5 : 0.5 } });
  return { r, truth: T.ballMph, launch: T.launchDeg };
}
/** Share of the answers whose stated range holds the true speed. */
function covered(n: number, from: number, camera: ShotOptions['camera'], o?: Parameters<typeof solved>[2]) {
  let hit = 0, hitL = 0, ok = 0, bias = 0; for (let k = 0; k < n; k++) { const { r, truth, launch } = solved(from + k, camera, o); if (!r.ok) continue; ok++; hitL += +(r.fit.launchLow < launch && launch < r.fit.launchHigh); bias += r.fit.speedMps / MPH / truth - 1; hit += +(r.fit.low / MPH < truth && truth < r.fit.high / MPH); }
  console.log(`answered ${ok}/${n}, speed inside ${hit}, launch inside ${hitL}, bias ${(100 * bias / ok).toFixed(1)}%`); return { ok, hit, share: hit / Math.max(1, ok), launch: hitL / Math.max(1, ok), bias: bias / Math.max(1, ok) };
}
/** Whole pictures through the finder. Same call as in streakFind.test.ts. */
function found(seed: number, camera: ShotOptions['camera'], spoil?: (f: FlightFrames['frames']) => void) {
  const o = randomShot(seed, { fps: 240, camera }), s = makeShot(o), f0 = s.impactFrame, T = s.truth, b = T.frames[f0 - 3].ball, right = T.frames[f0 + 2].ball.u > b.u, x = right ? Math.max(0, Math.round(b.u - 200)) : 0, x1 = right ? s.width : Math.min(s.width, Math.round(b.u + 200)), y = Math.max(0, Math.round(b.v - 400)), crop = { x, y, w: x1 - x, h: Math.min(s.height, Math.round(b.v + 70)) - y };
  const frames = Array.from({ length: 16 }, (_, k) => ({ t: s.times[f0 - 8 + k], g: s.grey(f0 - 8 + k, { crop }) })); spoil?.(frames);
  const r = findShortFlight({ frames, W: crop.w, H: crop.h, x0: x, y0: y, rest: { u: b.u, v: b.v, diameterPx: b.d * (1 + 0.01 * Math.sin(seed)), diameterSdPx: 0.015 * b.d }, camera: { focalPx: T.focalPx, cx: T.cx, cy: T.cy, width: s.width, height: s.height, spinRpm: 2700, readout: o.readout, rollDeg: o.camera!.rollDeg, startPriorSdDeg: 12, pitchDeg: -T.camera.pitchDeg, pitchSdDeg: 2 } }).result;
  console.log(`seed ${seed}: true ${T.ballMph.toFixed(1)} mph, ${r.ok ? `${(r.fit.speedMps / MPH).toFixed(1)} (${(r.fit.low / MPH).toFixed(0)} to ${(r.fit.high / MPH).toFixed(0)})` : r.reason}`); return { r, truth: T.ballMph };
}
/** Either no speed, or a range that holds the truth. */
const honest = ({ r, truth }: ReturnType<typeof found>) => !r.ok || (r.fit.low / MPH < truth && truth < r.fit.high / MPH);
describe('confident wrong speeds', () => {
  test('filmed from behind the golfer: refuse, or a range that holds the truth', () => { const a = covered(30, 31000, { view: 'down_the_line' }); expect(a.ok - a.hit).toBeLessThanOrEqual(3); });
  test('filmed from behind, and told that the direction is unknown (90 degrees): still not a wrong speed', () => { const a = covered(30, 31000, { view: 'down_the_line' }, { prior: 90 }); expect(a.ok - a.hit).toBeLessThanOrEqual(2); });
  test('phone 15 degrees behind the ball line, advised 12 degree prior: speed and launch ranges hold the truth, and the speed does not lean low', () => { const a = covered(160, 50000, { view: 'face_on', offDeg: -15 }); expect.soft(a.share).toBeGreaterThan(0.9); expect.soft(a.launch).toBeGreaterThan(0.9); expect.soft(Math.abs(a.bias)).toBeLessThan(0.015); }, 400000);
  test('landscape with the sweep time unknown (readoutFor gives undefined): the range must grow for it', () => { const a = covered(160, 50000, { view: 'face_on', offDeg: 5, portrait: false }, { readout: 'none' }); expect(a.share).toBeGreaterThan(0.9); }, 400000);
  // Five of these six seeds were picked because they failed. Over 40 clips not picked, 17 were answered and 9 of those were wrong.
  test('one repeated picture just after the hit: at most one wrong speed in six clips', () => { let wrong = 0; for (const seed of [9201, 9204, 9207, 9209, 9210, 9215]) wrong += +!honest(found(seed, { view: 'face_on', portrait: true }, f => { f[9] = { t: f[9].t, g: f[8].g }; })); expect(wrong).toBeLessThanOrEqual(1); }, 400000);
});
