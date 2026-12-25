import { describe, expect, test } from 'vitest';
import { findRepeats, findSlowdown, retime, type Picture } from '../engine/decode/slowed';
import { rng } from './synth';
const at = (n: number, fps: number, t0 = 0) => Array.from({ length: n }, (_, i) => t0 + i / fps);
/** Difference scores like the Trackman clip: repeats 0 to 0.1, new pictures 1.8 to 3.9. pattern: 1 = new, 0 = repeat. */
const scores = (n: number, pattern: number[], seed = 1, repeatMax = 0.1, lo = 1.8, hi = 3.9) => { const r = rng(seed); return Array.from({ length: n }, (_, i) => i && !pattern[i % pattern.length] ? repeatMax * r.u() : lo + (hi - lo) * r.u()); };
const kept = (r: { isNew: boolean[] }) => r.isNew.filter(Boolean).length;

describe('repeated pictures', () => {
  test('60 fps file, every picture shown twice: 30 new pictures a second', () => {
    const r = findRepeats(scores(600, [1, 0]), at(600, 60));
    expect(r.kind).toBe('repeats'); expect(r.newFps).toBeCloseTo(30, 6); expect(r.isNew.slice(0, 6)).toEqual([true, false, true, false, true, false]);
  });
  test.each([[[1, 1, 0], 40], [[1, 1, 1, 1, 0], 48], [[1, 0, 0, 1, 0], 24], [[1, 0, 0], 20]])('mixed pattern %j in a 60 fps file shows %d a second', (p, fps) => {
    const r = findRepeats(scores(600, p as number[]), at(600, 60));
    expect(r.kind).toBe('repeats'); expect(r.newFps).toBeCloseTo(fps as number, 6); expect(kept(r)).toBe(600 * (fps as number) / 60);
  });
  test('compression noise on the repeats does not hide them', () => {
    const r = findRepeats(scores(600, [1, 0], 3, 0.25, 2, 4), at(600, 60)); expect(r.newFps).toBeCloseTo(30, 6); expect(kept(r)).toBe(300);
  });
  test('no repeats: every picture is kept', () => { const r = findRepeats(scores(600, [1]), at(600, 60)); expect(r.kind).toBe('none'); expect(kept(r)).toBe(600); expect(r.newFps).toBeCloseTo(60, 6); });
  test('a golfer standing still, then swinging, is not mistaken for repeats', () => {
    const r = rng(2), d = Array.from({ length: 900 }, (_, i) => i < 500 ? 0.05 * r.u() : i < 560 ? 0.05 + (i - 500) / 20 : 3 + r.u());
    const f = findRepeats(d, at(900, 60)); expect(f.kind).toBe('none'); expect(kept(f)).toBe(900);
  });
  test('a still scene with a jump at each key frame says unsure and keeps everything', () => {
    const f = findRepeats(Array.from({ length: 600 }, (_, i) => i % 30 ? 0.02 : 0.8), at(600, 60));
    expect(f.kind).toBe('unsure'); expect(f.newFps).toBeNull(); expect(kept(f)).toBe(600); expect(f.reason).toMatch(/hardly/);
  });
  test('compression flicker while the golfer stands still does not beat the swing itself', () => {
    const r = rng(4), d = Array.from({ length: 900 }, (_, i) => i < 700 ? i % 2 ? 0.03 : 0.45 : 3 + r.u()), f = findRepeats(d, at(900, 60)); expect(f.newFps).toBeCloseTo(60, 6); expect(kept(f)).toBeGreaterThan(890);
  });
  test('no regular pattern says unsure', () => {
    const r = rng(5), f = findRepeats(Array.from({ length: 600 }, () => r.u() < 0.5 ? 0.05 : 3), at(600, 60)); expect(f.kind).toBe('unsure'); expect(f.reason).toMatch(/regular/);
  });
  test('still moments inside a repeating clip follow the pattern around them', () => {
    const d = scores(900, [1, 0]).map((x, i) => i > 300 && i < 500 ? 0.03 : x), r = findRepeats(d, at(900, 60)); expect(kept(r)).toBe(450);
  });
  test('full speed first, then slow: keeps only the long slow part, never mixes two speeds', () => {
    const d = [...scores(120, [1], 1), 40, ...scores(599, [0, 1], 2).slice(0)], r = findRepeats(d, at(d.length, 60));
    expect(r.newFps).toBeCloseTo(30, 6); expect(r.leftOut).toBeGreaterThan(110); expect(r.leftOut).toBeLessThan(130); expect(r.isNew.slice(0, 100).some(Boolean)).toBe(false);
  });
});
describe('true time of each kept picture', () => {
  const run = (d: number[], t: number[], captureFps = 240) => retime(t, findRepeats(d, t), captureFps)!;
  test('twice-shown pictures filmed at 240 sit 1/240 s apart, played 8 times slower', () => {
    const r = run(scores(600, [1, 0]), at(600, 60));
    expect(r.timesS).toHaveLength(300); expect(r.slowdown).toBeCloseTo(8, 6); r.timesS.forEach((t, i) => expect(t).toBeCloseTo(i / 240, 9)); expect(r.fileTimesS[10]).toBeCloseTo(20 / 60, 9);
  });
  test('uneven patterns still give even true times', () => run(scores(600, [1, 1, 0]), at(600, 60)).timesS.forEach((t, i) => expect(t).toBeCloseTo(i / 240, 9)));
  test('a picture replaced by a third copy leaves a gap and moves nothing after it', () => {
    const d = scores(600, [1, 0]); d[300] = 0.05; const r = run(d, at(600, 60));
    expect(r.timesS).toHaveLength(299); expect(r.timesS[149]).toBeCloseTo(149 / 240, 9); expect(r.timesS[150]).toBeCloseTo(151 / 240, 9); expect(r.timesS[298]).toBeCloseTo(299 / 240, 9);
  });
  test('frames missing from the file leave a gap and move nothing after it', () => {
    const d = scores(600, [1, 0]), t = at(600, 60); d.splice(300, 4); t.splice(300, 4); const r = run(d, t);
    expect(r.timesS).toHaveLength(298); expect(r.timesS[150]).toBeCloseTo(152 / 240, 9); expect(r.timesS[297]).toBeCloseTo(299 / 240, 9);
  });
  test('times rounded to a millisecond in the file do not drift', () => {
    const t = at(1800, 60).map(x => Math.round(x * 1000) / 1000), r = run(scores(1800, [1, 0]), t);
    expect(r.slowdown).toBeCloseTo(8, 3); expect(r.timesS[899]).toBeCloseTo(899 / 240, 9);
  });
  test('nothing is worked out when the repeats are unclear', () => { const t = at(600, 60); expect(retime(t, findRepeats(t.map(() => 0.02), t), 240)).toBeNull(); });
});

/** Small grey picture of an arm and club at swing time s, on a textured background. */
const W = 64, H = 36, bg = (() => { const r = rng(9); return Float32Array.from({ length: W * H }, () => 90 + 30 * r.u()); })();
type Swing = (s: number) => { arm: number; lean: number };
const swing = (back = 0.8, down = 0.27, lean = 0): Swing => s => { const e = (u: number) => u * u * (3 - 2 * u), q = s - 0.4; return { arm: q < 0 ? 0 : q < back ? -190 * e(q / back) : q < back + 2 * down ? -190 + 400 * e((q - back) / (2 * down)) : 210, lean: lean + 2 * Math.sin(3 * s) }; };
const picture = (w: Swing, s: number, noise: number, r: ReturnType<typeof rng>) => {
  const g = bg.map(v => v + noise * r.n()), p = w(s), a = p.arm * Math.PI / 180, cx = 32 + p.lean, cy = 13;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x - cx, dy = y - cy, along = -dx * Math.sin(a) + dy * Math.cos(a), off = Math.abs(dx * Math.cos(a) + dy * Math.sin(a)), body = Math.hypot(dx / 5, (dy - 6) / 13);
    g[y * W + x] += 90 * Math.max(0, 1.2 - body) + (along > 0 && along < 19 ? 110 * Math.max(0, 1 - off / 2) : 0);
  }
  return g;
};
const film = (w: Swing, t0: number, seconds: number, fps: number, slow: number, seed: number, noise = 0.4): Picture[] => { const r = rng(seed); return at(Math.round(seconds * slow * fps), fps).map(t => ({ t: t0 + t, g: picture(w, t / slow, noise, r) })); };
describe('slowdown found from the clip itself', () => {
  test('60 fps full speed, then 30 new pictures a second at 8 times slower', () => {
    const r = findSlowdown([...film(swing(), 0, 2.2, 60, 1, 1), ...film(swing(), 2.2, 2.2, 30, 8, 2)]);
    if (r.slowdown === null) throw new Error(r.reason);
    expect(Math.abs(r.slowdown / 8 - 1)).toBeLessThan(0.002); expect(r.pairs).toBeGreaterThan(30); expect(r.sd).toBeGreaterThan(0); expect(r.sd / 8).toBeLessThan(0.002); expect(r.splitS).toBeCloseTo(2.2, 1); expect(r.slowIsAfter).toBe(true);
  });
  test('slow part first, 4 times slower', () => {
    const r = findSlowdown([...film(swing(), 0, 2.2, 30, 4, 1), ...film(swing(), 8.8, 2.2, 30, 1, 2)]);
    if (r.slowdown === null) throw new Error(r.reason);
    expect(Math.abs(r.slowdown / 4 - 1)).toBeLessThan(0.01); expect(r.slowIsAfter).toBe(false);
  });
  test.each([['another tempo', swing(0.88, 0.25)], ['4% slower backswing only', swing(0.832, 0.27)], ['another body position', swing(0.8, 0.27, 5)]])('two different swings give null: %s', (_, other) => {
    const r = findSlowdown([...film(swing(), 0, 2.2, 60, 1, 1), ...film(other, 2.2, 2.2, 30, 8, 2)]); expect(r.slowdown).toBeNull(); expect((r as { reason: string }).reason.length).toBeGreaterThan(10);
  });
  test('a slow swing on its own gives null', () => expect(findSlowdown(film(swing(), 0, 2.2, 30, 8, 1)).slowdown).toBeNull());
  test('the same speed shown twice is not a slowdown', () => expect(findSlowdown([...film(swing(), 0, 2.2, 60, 1, 1), ...film(swing(), 2.2, 2.2, 60, 1, 2)]).slowdown).toBeNull());
  test('too few pictures gives null with a reason', () => expect(findSlowdown([])).toEqual({ slowdown: null, reason: expect.stringMatching(/too few/) }));
});
