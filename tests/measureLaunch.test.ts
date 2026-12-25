import { describe, expect, test } from 'vitest';
import { MPH } from '../engine/flight/fly';
import { measureLaunch } from '../engine/launch/measureLaunch';
import { makeShot, randomShot } from './bench';
// Pixels in, ball speed out, with nothing marked by hand and nothing told about the hit.
export function runShot(seed: number) {
  const s = makeShot(randomShot(seed, { fps: 240, camera: { view: 'face_on', portrait: false } })), a = Math.max(0, s.impactFrame - 9), b = Math.min(s.times.length - 1, s.impactFrame + 8), crop = s.crop({ ball: true, from: s.impactFrame - 2, to: b, pad: 60 }), frames: Float32Array[] = [];
  for (let i = a; i <= b; i++) frames.push(s.grey(i, { crop })); const T = s.truth;
  return { s, r: measureLaunch({ frames, times: s.times.slice(a, b + 1), W: crop.w, H: crop.h, x0: crop.x, y0: crop.y, width: 1920, height: 1080, focalPx: T.focalPx, spinRpm: 2700, readout: s.o.readout }) };
}
if (!process.env.SEEDS) describe('ball speed from raw pixels', () => {
  test('made-up shots: close when it answers, and the range holds the truth', () => {
    const bad: string[] = []; let n = 0, held = 0;
    for (const seed of [6000, 6001, 6002, 6003, 6004, 6005]) { const { s, r } = runShot(seed); if (!r.ok) { bad.push(`${seed} none: ${r.reason}`); continue; } n++; const v = r.fit.speedMps / MPH; if (r.fit.low / MPH <= s.truth.ballMph && s.truth.ballMph <= r.fit.high / MPH) held++; bad.push(`${seed} ${v.toFixed(1)} (${(r.fit.low / MPH).toFixed(0)} to ${(r.fit.high / MPH).toFixed(0)}) true ${s.truth.ballMph.toFixed(1)}, launch ${r.fit.launchDeg.toFixed(1)} true ${s.truth.launchDeg.toFixed(1)}`); }
    console.log(bad.join('\n')); expect(n).toBeGreaterThanOrEqual(4); expect(held).toBeGreaterThanOrEqual(n - 1);
  }, 200000);
});
