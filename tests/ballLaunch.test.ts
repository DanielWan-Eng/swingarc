import { describe, expect, test } from 'vitest';
import { fitBallLaunch } from '../engine/metrics/ballLaunch';
import { CAM, rng, shoot, type Shot } from './synth';
const rest = (e = 0) => ({ u: CAM.u0, v: CAM.v0, diameterPx: CAM.f * 0.04267 / CAM.D * (1 + e) });
const base = { focalPx: CAM.f, cx: CAM.cx, cy: CAM.cy, height: CAM.h, spinRpm: 2700 };
const p95 = (a: number[]) => a.map(Math.abs).sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
describe('3D ball fit, spec 7.2', () => {
  test('recovers a square shot exactly when there is no noise', () => {
    const { pts, t0 } = shoot({ ballMph: 150, launchDeg: 12, startDeg: 0, spinRpm: 2700 }, CAM, { fps: 240, phase: 0.4, noisePx: 0, seed: 1 });
    const r = fitBallLaunch({ ...base, points: pts, rest: rest() })!;
    expect(r.speedMps / 0.44704).toBeCloseTo(150, 0);
    expect(Math.abs(r.launchDeg - 12)).toBeLessThan(0.05);
    expect(Math.abs(r.impactTimeS - t0)).toBeLessThan(2e-5);
  });
  test('works for a ball flying left', () => {
    const cam = { ...CAM, u0: 920, dir: -1 as const };
    const { pts } = shoot({ ballMph: 120, launchDeg: 16, startDeg: 2, spinRpm: 6500 }, cam, { fps: 240, phase: 0.2, noisePx: 0, seed: 1 });
    const r = fitBallLaunch({ ...base, spinRpm: 6500, points: pts, rest: { ...rest(), u: 920 } })!;
    expect(r.direction).toBe(-1);
    expect(Math.abs(r.speedMps / 0.44704 - 120)).toBeLessThan(1.5);
  });
  test('250 noisy drives, start direction varying 3 deg: speed within 1.2%, launch within 0.3 deg on 95%', () => {
    const g = rng(7), es: number[] = [], el: number[] = [], start: number[] = [];
    for (let i = 0; i < 250; i++) {
      const s: Shot = { ballMph: 140 + 10 * g.n(), launchDeg: 12 + 2 * g.n(), startDeg: 3 * g.n(), spinRpm: 2700 * (1 + 0.25 * g.n()) };
      const { pts } = shoot(s, CAM, { fps: 240, phase: g.u(), noisePx: 1, seed: i });
      const r = fitBallLaunch({ ...base, points: pts, rest: rest() })!;
      es.push(r.speedMps / 0.44704 / s.ballMph - 1); el.push(r.launchDeg - s.launchDeg); start.push(r.startDeg - s.startDeg);
    }
    console.log('speed95 %', (100 * p95(es)).toFixed(2), 'bias %', (100 * es.reduce((a, b) => a + b) / 250).toFixed(3), 'launch95', p95(el).toFixed(3), 'start95', p95(start).toFixed(2));
    expect(p95(es)).toBeLessThan(0.012); expect(p95(el)).toBeLessThan(0.3);
  });
  test('the stated 95% range really contains the truth about 95% of the time, with ball size error', () => {
    const g = rng(11); let hitS = 0, hitL = 0; const n = 400;
    for (let i = 0; i < n; i++) {
      const s: Shot = { ballMph: 140, launchDeg: 12 + 2 * g.n(), startDeg: 3 * g.n(), spinRpm: 2700 * (1 + 0.25 * g.n()) };
      const { pts } = shoot(s, CAM, { fps: 240, phase: g.u(), noisePx: 1, seed: 1000 + i });
      const r = fitBallLaunch({ ...base, points: pts, rest: { ...rest(0.017 * g.n()), diameterSdPx: 0.017 * rest().diameterPx }, noisePx: 1 })!;
      if (Math.abs(r.speedMps - s.ballMph * 0.44704) < 1.96 * r.speedSd) hitS++;
      if (Math.abs(r.launchDeg - s.launchDeg) < 1.96 * r.launchSdDeg) hitL++;
    }
    console.log('coverage speed', hitS / n, 'launch', hitL / n);
    expect(hitS / n).toBeGreaterThan(0.91); expect(hitS / n).toBeLessThan(0.99);
    expect(hitL / n).toBeGreaterThan(0.91);
  });
  test('rolling shutter: ignored it reads low, corrected it does not', () => {
    const cam = { ...CAM, readoutS: 0.004 };
    const s = { ballMph: 150, launchDeg: 14, startDeg: 0, spinRpm: 2700 };
    const { pts } = shoot(s, cam, { fps: 240, phase: 0.4, noisePx: 0, seed: 1 });
    const off = fitBallLaunch({ ...base, points: pts, rest: rest() })!.speedMps / 0.44704;
    const on = fitBallLaunch({ ...base, points: pts, rest: rest(), readoutS: 0.004 })!.speedMps / 0.44704;
    expect(off).toBeLessThan(149); expect(Math.abs(on - 150)).toBeLessThan(0.3);
  });
  test('a single wrong detection does not spoil the answer', () => {
    const { pts } = shoot({ ballMph: 150, launchDeg: 12, startDeg: 0, spinRpm: 2700 }, CAM, { fps: 240, phase: 0.4, noisePx: 0.5, seed: 3 });
    pts[4] = { ...pts[4], u: pts[4].u - 60, v: pts[4].v + 40 };
    const r = fitBallLaunch({ ...base, points: pts, rest: rest() })!;
    expect(Math.abs(r.speedMps / 0.44704 - 150)).toBeLessThan(2); expect(r.rejected).toContain(4);
  });
  test('growing ball size reveals a shot moving toward the camera', () => {
    const f = 5000, D = 2, cam = { ...CAM, f, D, u0: 700, v0: 600 }, s = { ballMph: 150, launchDeg: 10, startDeg: -8, spinRpm: 2700 };
    const { pts } = shoot(s, cam, { fps: 10000, phase: 0.5, noisePx: 0, seed: 1 });
    const X = (n: number) => pts.slice(0, n);
    const z = (t: number) => D + 150 * 0.44704 * Math.cos(10 * Math.PI / 180) * Math.sin(-8 * Math.PI / 180) * t;
    const points = X(30).map(p => ({ ...p, diameterPx: f * 0.04267 / z(p.t - 1.2345) }));
    const r = fitBallLaunch({ ...base, focalPx: f, points, rest: { u: 700, v: 600, diameterPx: f * 0.04267 / D }, startPriorSdDeg: 30, noisePx: 0.3 })!;
    expect(Math.abs(r.startDeg + 8)).toBeLessThan(0.5);
  });
  test('fewer than 4 ball frames gives no speed', () => {
    const { pts } = shoot({ ballMph: 150, launchDeg: 12, startDeg: 0, spinRpm: 2700 }, CAM, { fps: 240, phase: 0.4, noisePx: 0, seed: 1 });
    expect(fitBallLaunch({ ...base, points: pts.slice(0, 3), rest: rest() })).toBeNull();
  });
});
