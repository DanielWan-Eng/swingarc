import { describe, expect, test } from 'vitest';
import { clubSpeedAtImpact } from '../engine/metrics/clubSpeed';
import { buildClubPath, snapToClubhead } from '../engine/club/path';
import { clubSpeedAt, pose, T_IMPACT, TILT } from './swingModel';
import { rng } from './synth';
const mpp = 0.00286, px = (t: number) => { const h = pose(t).head; return { x: 1000 + h.x / mpp, y: 860 - h.y / mpp }; };
const truth = clubSpeedAt(T_IMPACT);
describe('clubhead speed, spec 7.1', () => {
  const trial = (noise: number, seed: number) => {
    const g = rng(seed), ph = g.u(), pts = Array.from({ length: 30 }, (_, i) => { const t = T_IMPACT - (24 - i + ph) / 240, p = px(t); return { t, x: p.x + noise * g.n(), y: p.y + noise * g.n() }; });
    return clubSpeedAtImpact(pts, T_IMPACT, mpp)!;
  };
  test.each([0.7, 0.77, 0.82, 0.88])('any realistic swing tilt (%d): within 2%% with clean points', tilt => {
    const pts = Array.from({ length: 24 }, (_, i) => { const t = T_IMPACT - (18.4 - i) / 240, h = pose(t).head; return { t, x: h.x / mpp, y: -h.y * tilt / TILT / mpp }; });
    expect(Math.abs(clubSpeedAtImpact(pts, T_IMPACT, mpp)!.speedMps / truth - 1)).toBeLessThan(0.02);
  });
  test('exact path: within 1%, and frames after impact are ignored', () => expect(Math.abs(trial(0, 1).speedMps / truth - 1)).toBeLessThan(0.01));
  test('3 px of noise: within 5% on 90% of swings, and the stated range is honest', () => {
    const r = Array.from({ length: 300 }, (_, k) => trial(3, k)), e = r.map(x => Math.abs(x.speedMps / truth - 1)).sort((a, b) => a - b);
    const cover = r.filter(x => Math.abs(x.speedMps - truth) < 1.96 * x.sd).length / 300;
    console.log('club err90 %', (100 * e[269]).toFixed(1), 'coverage', cover);
    expect(e[269]).toBeLessThan(0.05); expect(cover).toBeGreaterThan(0.9);
  });
  test('too few points before impact gives no speed', () => expect(clubSpeedAtImpact([0, 1, 2, 3].map(i => ({ t: T_IMPACT - i / 240, ...px(T_IMPACT - i / 240) })), T_IMPACT, mpp)).toBeNull());
});
describe('clubhead path', () => {
  const times = Array.from({ length: 420 }, (_, i) => 0.45 + i / 240);
  test('throws out a bad point and fills short gaps, marking them filled', () => {
    const det = times.map((t, i) => (i >= 100 && i < 104 ? null : { ...px(t), ...(i === 200 ? { x: px(t).x + 90 } : {}) }));
    const path = buildClubPath(times, det);
    expect(path[102].source).toBe('filled'); expect(path[200].source).toBe('filled'); expect(path[50].source).toBe('detected');
    for (const i of [102, 200]) expect(Math.hypot(path[i].x! - px(times[i]).x, path[i].y! - px(times[i]).y)).toBeLessThan(4);
  });
  test('does not invent the club across a long gap', () => {
    const path = buildClubPath(times, times.map((t, i) => (i > 150 && i < 200 ? null : px(t))));
    expect(path[175].x).toBeNull();
  });
  test('snaps a rough guess to the clubhead, not the shaft', () => {
    const W = 200, H = 160, m = new Float32Array(W * H), hx = 120, hy = 100, pivot = { x: 40, y: 20 };
    const L = Math.hypot(hx - pivot.x, hy - pivot.y), ux = (hx - pivot.x) / L, uy = (hy - pivot.y) / L;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (x - pivot.x) * ux + (y - pivot.y) * uy, d = Math.abs((x - pivot.x) * uy - (y - pivot.y) * ux); if (Math.hypot(x - hx, y - hy) < 7) m[y * W + x] = 90; else if (a > 0 && a < L && d < 1.2) m[y * W + x] = 60; }
    const s = snapToClubhead(m, W, H, { x: 112, y: 108 }, { pivot, radius: 24, headRadius: 7 })!;
    expect(Math.hypot(s.x - hx, s.y - hy)).toBeLessThan(2);
    expect(snapToClubhead(new Float32Array(W * H), W, H, { x: 112, y: 108 }, { pivot, radius: 24, headRadius: 7 })).toBeNull();
  });
});
