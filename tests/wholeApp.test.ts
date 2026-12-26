// Made-up videos through the same code the app runs, finished numbers against the truth.
import { expect, test } from 'vitest';
import { analyseClip } from '../engine/analyseClip';
import { MPH } from '../engine/flight/fly';
import { makeShot, randomShot } from './bench';
import { fakeClip } from './fakeClip';
import { rng } from './synth';
async function whole(seed: number, marks: boolean) {
  const o = randomShot(seed, { fps: 240, beforeS: 0.35, afterS: 0.13, camera: { view: 'face_on', portrait: false } }), s = makeShot(o), T = s.truth, r = rng(seed), near = s.impactFrame, a = Math.max(0, near - 75), b = Math.min(s.times.length - 1, near + 24), times = s.times.slice(a, b + 1);
  const kept = new Map<number, Uint8Array>(), full = (i: number) => { let g = kept.get(i); if (!g) kept.set(i, g = Uint8Array.from(s.grey(i, { crop: { x: 0, y: 0, w: s.width, h: s.height } }), v => Math.round(v))); return g; }; // drawing is the slow part, so each picture is drawn once
  const clip = fakeClip({ times, width: s.width, height: s.height, grey: (i, q) => { const g = full(i + a), out = new Uint8Array(q.w * q.h); for (let y = 0; y < q.h; y++) out.set(g.subarray((q.y + y) * s.width + q.x, (q.y + y) * s.width + q.x + q.w), y * q.w); return out; } });
  const taps = marks ? [-72, -50, -36, -24, -15, -9, -5, -2, 3, 8, 16].map(d => T.frames[Math.max(a, near + d)]).filter(f => f?.head.inFrame).map(f => ({ t: f.t, x: f.head.u + 5 * r.n(), y: f.head.v + 5 * r.n() })) : [];
  return { T, r: await analyseClip(clip, { club: 'driver', handedness: o.hand, taps, readoutS: o.readout!.seconds }) };
}
test.each((process.env.SEEDS ?? '8100,8101').split(',').map(Number))('sideways phone, 240 a second, made-up shot %i: every speed shown holds the truth in its range, or says why there is none', async seed => {
  const log: string[] = []; let shown = 0;
  const { T, r } = await whole(seed, true), m = r.analysis.metrics;
  for (const [k, truth] of [['ballSpeed', T.ballMph], ['clubSpeed', T.clubMph]] as const) {
    const q = m[k]; log.push(`${seed} ${k} ${q.value === null ? q.reason : `${(q.value / MPH).toFixed(1)} [${(q.low! / MPH).toFixed(0)}-${(q.high! / MPH).toFixed(0)}]`} true ${truth.toFixed(1)}`); if (q.value === null) { expect(q.reason!.length).toBeGreaterThan(5); continue; }
    shown++; expect(truth * MPH, log.join('\n')).toBeGreaterThan(q.low! - 0.02 * q.value); expect(truth * MPH, log.join('\n')).toBeLessThan(q.high! + 0.02 * q.value);
  }
  console.log(log.join('\n')); expect(shown).toBeGreaterThanOrEqual(1);
}, 240000);
