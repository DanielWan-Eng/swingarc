// Landmark clean-up: no lag at impact, swapped sides repaired, gaps filled only briefly and marked.
import { describe, expect, test } from 'vitest';
import { cleanPose } from '../engine/body/clean';
import { handsTrack } from '../engine/body/hands';
import { fromMediaPipe, INDEX, JOINTS, type Joint } from '../engine/body/landmarks';
import { camera, CLEAN, film, golfer, random, REAL, swing, truth, type Faults } from '../engine/body/testing/skeleton';
const pct = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(q * a.length))];
const ALL = {}; // every picture, instead of every fourth in the slow parts
const scene = (seed: number, view: 'face_on' | 'down_the_line', faults: Faults, o: object = {}) => { const s = swing(golfer(seed)), c = camera(view, seed), f = film(s, c, seed, { faults, every: o === ALL ? undefined : t => t > s.top - 0.03 && t < s.hit + 0.06 ? 1 : 4, ...o }); return { s, c, ...f, truth: truth(s), ppm: c.f / c.distance }; };
const JITTER: Faults = { ...CLEAN, jitter: 0.006 };
describe('clean-up', () => {
  test('perfect landmarks come out unchanged, even the hands at impact', () => {
    for (const seed of [1, 2, 3]) { const x = scene(seed, 'face_on', CLEAN), k = cleanPose(x.frames, x.s.g.hand), miss = x.frames.map((f, i) => { const p = k.joints.leadWrist[i], q = f.image![INDEX(x.s.g.hand).leadWrist]; return p ? Math.hypot(p.x - q.x, p.y - q.y) / x.ppm : NaN; }); expect(Math.max(...miss)).toBeLessThan(0.005); }
  });
  test('shaky landmarks: smoother than the input when slow, and no lag at impact when fast', () => {
    let along = 0, n = 0; const slowIn: number[] = [], slowOut: number[] = [];
    for (let seed = 10; seed < 20; seed++) {
      const x = scene(seed, seed % 2 ? 'face_on' : 'down_the_line', JITTER), k = cleanPose(x.frames, x.s.g.hand), id = INDEX(x.s.g.hand);
      x.frames.forEach((f, i) => { const q = x.lens.project(x.s.at(f.t).leadWrist), q2 = x.lens.project(x.s.at(f.t + 1e-3).leadWrist), p = k.joints.leadWrist[i]; if (!p) return; const v = Math.hypot(q2.x - q.x, q2.y - q.y);
        if (Math.abs(f.t - x.s.hit) < 0.02) { along += ((p.x - q.x) * (q2.x - q.x) + (p.y - q.y) * (q2.y - q.y)) / v / v; n++; } // milliseconds ahead of (+) or behind (-) the truth
        if (f.t < x.s.start) { slowIn.push(Math.hypot(f.image![id.leadWrist].x - q.x, f.image![id.leadWrist].y - q.y)); slowOut.push(Math.hypot(p.x - q.x, p.y - q.y)); } });
    }
    expect(Math.abs(along / n)).toBeLessThan(0.6); // about a seventh of a frame; the made-up hands also change speed abruptly at impact
    expect(pct(slowOut, 0.5)).toBeLessThan(0.8 * pct(slowIn, 0.5));
  });
  test('swapped sides are put back', () => {
    let wrong = 0, bad = 0, all = 0;
    for (let seed = 40; seed < 56; seed++) { const x = scene(seed, seed % 2 ? 'face_on' : 'down_the_line', { ...REAL, swaps: 9, lost: 0, drop: 0 }), k = cleanPose(x.frames, x.s.g.hand), id = INDEX(x.s.g.hand);
      for (const [a, b] of [['leadShoulder', 'trailShoulder'], ['leadElbow', 'trailElbow'], ['leadKnee', 'trailKnee']] as [Joint, Joint][]) x.frames.forEach((f, i) => { const A = x.lens.project(x.s.at(f.t)[a]), B = x.lens.project(x.s.at(f.t)[b]); if (Math.hypot(A.x - B.x, A.y - B.y) / x.ppm < 0.15) return; const near = (p: { x: number; y: number }) => Math.hypot(p.x - A.x, p.y - A.y) < Math.hypot(p.x - B.x, p.y - B.y), p = k.joints[a][i]; all++; if (!near(f.image![id[a]])) wrong++; if (p && !near(p)) bad++; }); }
    expect(wrong / all).toBeGreaterThan(0.03); expect(bad / all).toBeLessThan(0.1 * wrong / all);
  });
  test('a short gap is filled and marked, a long gap stays empty', () => {
    const x = scene(5, 'face_on', CLEAN, ALL), id = INDEX(x.s.g.hand).leadKnee, cut = (a: number, b: number) => x.frames.map(f => f.t > a && f.t < b ? { ...f, image: f.image!.map((p, i) => i === id ? { ...p, visibility: 0.05 } : p) } : f);
    const short = cleanPose(cut(0.9, 0.93), x.s.g.hand).joints.leadKnee, long = cleanPose(cut(0.8, 1.0), x.s.g.hand).joints.leadKnee, i = x.frames.findIndex(f => f.t > 0.915);
    expect(short[i]?.source).toBe('filled'); expect(short[i - 20]?.source).toBe('detected'); expect(long[i]).toBeNull(); expect(short[i]!.sd).toBeGreaterThan(short[i - 20]!.sd);
  });
  test('a joint that jumps away for a few frames is thrown out', () => {
    const x = scene(8, 'face_on', JITTER, ALL), r = random(3), id = INDEX(x.s.g.hand).leadWrist, spoiled = new Set([100, 101, 102, 180, 230, 231]); const fr = x.frames.map((f, i) => spoiled.has(i) ? { ...f, image: f.image!.map((p, j) => j === id ? { ...p, x: p.x + 0.4 * x.ppm * (1 + r.u()), y: p.y - 0.3 * x.ppm } : p) } : f), k = cleanPose(fr, x.s.g.hand);
    for (const i of spoiled) { const q = x.lens.project(x.s.at(x.frames[i].t).leadWrist), p = k.joints.leadWrist[i]!; expect(Math.hypot(p.x - q.x, p.y - q.y) / x.ppm).toBeLessThan(0.03); expect(p.source).toBe('filled'); }
  });
  test('MediaPipe answers become pixels; no person becomes an empty frame', () => {
    const f = fromMediaPipe(1.5, { landmarks: [[{ x: 0.5, y: 0.25, z: 0, visibility: 0.9 }]] }, 1920, 1080); expect(f.image![0]).toEqual({ x: 960, y: 270, visibility: 0.9 }); expect(fromMediaPipe(1, { landmarks: [] }, 10, 10).image).toBeNull();
    expect(cleanPose([{ t: 0, image: null }, { t: 0.1, image: null }], 'right').joints.nose).toEqual([null, null]);
  });
});
describe('hands(t) for the club tracker', () => {
  test.each(['face_on', 'down_the_line'] as const)('%s: close to the true hands, and the stated error is honest', view => {
    const miss: number[] = [], hit: number[] = []; let inside = 0, n = 0;
    for (let seed = 100; seed < 116; seed++) { const x = scene(seed, view, REAL), k = cleanPose(x.frames, x.s.g.hand), h = handsTrack(k);
      x.frames.forEach((f, i) => { const q = x.lens.project(x.truth.hands(f.t)), p = h.points[i]; if (!p) return; const e = Math.hypot(p.x - q.x, p.y - q.y) / x.ppm; miss.push(e); if (Math.abs(f.t - x.s.hit) < 0.03) hit.push(e); n++; if (Math.abs(p.x - q.x) < 1.96 * p.sd) inside++; }); }
    console.log(view, 'hands error cm: median', (100 * pct(miss, 0.5)).toFixed(1), '95%', (100 * pct(miss, 0.95)).toFixed(1), 'near impact 95%', (100 * pct(hit, 0.95)).toFixed(1), 'inside', (inside / n).toFixed(3));
    expect(pct(miss, 0.95)).toBeLessThan(0.05); expect(inside / n).toBeGreaterThan(0.92);
  });
});
void JOINTS;
