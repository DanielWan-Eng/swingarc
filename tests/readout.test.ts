// Rolling shutter: a phone reads its picture out as a sweep. Upright video turns that sweep sideways, along the ball and club path.
import { describe, expect, test } from 'vitest';
import { fitBallLaunch } from '../engine/metrics/ballLaunch';
import { clubSpeedAtImpact } from '../engine/metrics/clubSpeed';
import { readoutDelay, readoutFor, readoutFromBars, speedErrorUnknownReadout, type Readout } from '../engine/metrics/readout';
import { clubSpeedAt, pose, T_IMPACT } from './swingModel';
import { CAM, project, rng } from './synth';
const T = 1 / 240, MPH = 0.44704, SIZE = { width: 1080, height: 1920 }, SWEEPS: [Readout['axis'], Readout['dir']][] = [['x', 1], ['x', -1], ['y', 1], ['y', -1]];
/** What a rolling shutter records of a moving point: the place where it is when the sweep gets there. */
const seen = (at: (t: number) => { u: number; v: number }, tf: number, r: Readout, s = SIZE) => { let q = at(tf); for (let k = 0; k < 40; k++) q = at(tf + readoutDelay(q.u, q.v, { ...r, ...s })); return q; };
const mpp = 0.002, head = (side: 1 | -1) => (t: number) => { const h = pose(t).head; return { u: 540 + side * (150 + h.x / mpp), v: 1600 - h.y / mpp }; };
function club(r: Readout, o: { side?: 1 | -1; noise?: number; seed?: number; correct?: boolean | 'unknown' } = {}) {
  const g = rng(o.seed ?? 1), ph = g.u(), at = head(o.side ?? 1);
  const pts = Array.from({ length: 24 }, (_, i) => { const t = T_IMPACT - (22 - i + ph) * T, q = seen(at, t, r); return { t, x: q.u + (o.noise ?? 0) * g.n(), y: q.v + (o.noise ?? 0) * g.n() }; }).filter(p => p.x > 0 && p.x < 1080);
  return clubSpeedAtImpact(pts, T_IMPACT, mpp, { frames: 8, ...(o.correct === true ? { readout: r, ...SIZE } : o.correct === 'unknown' ? { readout: 'unknown' as const, ...SIZE } : {}) })!;
}
const truth = clubSpeedAt(T_IMPACT);
const cam = { ...CAM, cx: 540, cy: 960, w: 1080, h: 1920, u0: 200, v0: 1600, D: 4 };
function ball(r: Readout, o: { dir?: 1 | -1; correct?: boolean | 'unknown'; noise?: number; seed?: number } = {}) {
  const dir = o.dir ?? 1, c = { ...cam, dir, u0: dir === 1 ? 200 : 880 }, at = project({ ballMph: 150, launchDeg: 13, startDeg: 0, spinRpm: 2700 }, c), g = rng(o.seed ?? 1), points = [];
  for (let i = 0; i < 40; i++) { const tf = (i + 0.4) * T, q = seen(at, tf, r); if (q.u < 8 || q.u > 1072 || q.v < 8) break; points.push({ t: 1 + tf, u: q.u + (o.noise ?? 0) * g.n(), v: q.v + (o.noise ?? 0) * g.n() }); }
  return fitBallLaunch({ points, rest: { u: c.u0, v: c.v0, diameterPx: cam.f * 0.04267 / cam.D }, focalPx: cam.f, cx: 540, cy: 960, height: 1920, width: 1080, spinRpm: 2700, ...(o.correct === true ? { readout: r } : o.correct === 'unknown' ? { readout: 'unknown' as const } : {}) })!;
}
describe('rolling shutter correction', () => {
  test('when each spot of the picture is read', () => {
    const at = (axis: Readout['axis'], dir: Readout['dir'], x: number, y: number) => readoutDelay(x, y, { seconds: 0.004, axis, dir, ...SIZE });
    expect(at('x', 1, 270, 0)).toBeCloseTo(0.001, 9); expect(at('x', -1, 270, 0)).toBeCloseTo(0.003, 9); expect(at('y', 1, 0, 480)).toBeCloseTo(0.001, 9); expect(at('y', -1, 0, 480)).toBeCloseTo(0.003, 9);
  });
  test.each(SWEEPS)('club, sweep %s %d: corrected speed within 1.5%%, both ways across the picture', (axis, dir) => {
    for (const side of [1, -1] as const) { const e = club({ seconds: 0.003, axis, dir }, { side, correct: true }).speedMps / truth - 1; expect(Math.abs(e)).toBeLessThan(0.015); }
  });
  test.each(SWEEPS)('ball, sweep %s %d: corrected speed within 1%%, both ways across the picture', (axis, dir) => {
    for (const d of [1, -1] as const) { const e = ball({ seconds: 0.003, axis, dir }, { dir: d, correct: true }); expect(Math.abs(e.speedMps / MPH / 150 - 1)).toBeLessThan(0.01); expect(e.direction).toBe(d); }
  });
  test('uncorrected: a sweep against the motion reads low, a sweep with it reads high', () => {
    const against = { seconds: 0.003, axis: 'x', dir: -1 } as const, along = { seconds: 0.003, axis: 'x', dir: 1 } as const;
    console.log('uncorrected club', (club(against).speedMps / truth).toFixed(3), (club(along).speedMps / truth).toFixed(3), 'ball', (ball(against).speedMps / MPH / 150).toFixed(3), (ball(along).speedMps / MPH / 150).toFixed(3));
    expect(club(against).speedMps / truth).toBeLessThan(0.95); expect(club(along).speedMps / truth).toBeGreaterThan(1.05);
    expect(ball(against).speedMps / MPH).toBeLessThan(145); expect(ball(along).speedMps / MPH).toBeGreaterThan(155);
  });
});
test('the drawn ball path lands on the ball as the camera saw it, not where it was when the frame began', () => {
  const r = { seconds: 0.003, axis: 'x', dir: -1 } as const, at = project({ ballMph: 150, launchDeg: 13, startDeg: 0, spinRpm: 2700 }, { ...cam, dir: 1 }), p = ball(r, { correct: true }).predict(1 + 2.4 * T), q = seen(at, 2.4 * T, r);
  expect(Math.hypot(p.u - q.u, p.v - q.v)).toBeLessThan(1);
});
test('unknown read-out with 3 px of tracking noise: the range still holds the truth on 9 of 10 swings', () => {
  const g = rng(5), n = 200; let c = 0, b = 0, bad = 0;
  for (let i = 0; i < n; i++) { const r = { seconds: g.u() / 240, axis: 'x', dir: g.u() < 0.5 ? 1 : -1 } as const, x = club(r, { noise: 3, seed: i, correct: 'unknown' }), y = ball(r, { noise: 1, seed: i, correct: 'unknown' }), z = club(r, { noise: 3, seed: i }); c += +(Math.abs(x.speedMps - truth) < 1.96 * x.sd); b += +(Math.abs(y.speedMps - 150 * MPH) < 1.96 * y.speedSd); bad += +(Math.abs(z.speedMps - truth) < 1.96 * z.sd); }
  console.log('coverage, unknown read-out: club', c / n, 'ball', b / n, '| club if we had said nothing', bad / n); expect(c / n).toBeGreaterThan(0.9); expect(b / n).toBeGreaterThan(0.9);
});
describe('which way the sweep runs', () => {
  test('turned with the video: rows are read first to last in the stored picture', () => {
    expect(readoutFor({ rotation: 0, width: 1920, height: 1080, seconds: 0.003 })).toEqual({ seconds: 0.003, axis: 'y', dir: 1 });
    expect(readoutFor({ rotation: 90, width: 1080, height: 1920, seconds: 0.003 })).toEqual({ seconds: 0.003, axis: 'x', dir: -1 });
    expect(readoutFor({ rotation: 180, width: 1920, height: 1080, seconds: 0.003 })).toEqual({ seconds: 0.003, axis: 'y', dir: -1 });
    expect(readoutFor({ rotation: 270, width: 1080, height: 1920, seconds: 0.003 })).toEqual({ seconds: 0.003, axis: 'x', dir: 1 });
  });
  test('upright with no read-out time, or upright with the turn already baked in, is unknown', () => {
    expect(readoutFor({ rotation: 90, width: 1080, height: 1920 })).toBe('unknown'); expect(readoutFor({ rotation: 0, width: 1080, height: 1920, seconds: 0.003 })).toBe('unknown');
  });
  test('sideways with no read-out time is left alone, as before', () => expect(readoutFor({ rotation: 0, width: 1920, height: 1080 })).toBeUndefined());
});
describe('unknown read-out in upright video', () => {
  test('widens the club and ball ranges enough to hold the truth, and says why', () => {
    for (const dir of [1, -1] as const) for (const seconds of [0.001, 0.003, 0.004]) for (const r of [club({ seconds, axis: 'x', dir }, { correct: 'unknown' }), ball({ seconds, axis: 'x', dir }, { correct: 'unknown' })]) expect(r.warning).toBe('readout_unknown');
    for (const dir of [1, -1] as const) for (const seconds of [0.001, 0.003, 0.004]) {
      const c = club({ seconds, axis: 'x', dir }, { correct: 'unknown' }), b = ball({ seconds, axis: 'x', dir }, { correct: 'unknown' });
      expect(Math.abs(c.speedMps - truth)).toBeLessThan(1.96 * c.sd); expect(Math.abs(b.speedMps - 150 * MPH)).toBeLessThan(1.96 * b.speedSd);
    }
  });
  test('the widening is the largest read-out that fits in one frame, times the share of the picture crossed per frame', () => {
    expect(speedErrorUnknownReadout(162, 1080)).toBeCloseTo(0.15 / 0.85 / Math.sqrt(3), 6);
  });
  test('a known read-out does not warn, and nothing changes when none is given', () => {
    const r = { seconds: 0.003, axis: 'x', dir: -1 } as const; expect(club(r, { correct: true }).warning).toBeUndefined(); expect(ball(r, { correct: true }).warning).toBeUndefined(); expect(club(r).warning).toBeUndefined();
  });
});
test('home test: a flickering light gives bars whose width is the read-out time', () => {
  // 1000 on-off cycles a second; bars repeat every 360 px across a 1080 px sweep = 3 cycles = 3 ms.
  expect(readoutFromBars({ flickerHz: 1000, barSpacingPx: 360, sweepPx: 1080 })).toBeCloseTo(0.003, 9);
});
