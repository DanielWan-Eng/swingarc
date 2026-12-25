import { expect, test } from 'vitest';
import { steady } from '../engine/launch/steady';
import { rng } from './synth';
test('puts back a hand-held shake to a few hundredths of a pixel, with something else moving through', () => {
  const W = 300, H = 160, r = rng(4), waves = Array.from({ length: 40 }, () => [0.05 + 0.5 * r.u(), 0.05 + 0.5 * r.u(), 6.3 * r.u(), 5 * r.u()]);
  const look = (x: number, y: number) => 110 + waves.reduce((s, [a, b, c, d]) => s + d * Math.sin(a * x + b * y + c), 0), moves = [[0, 0], [0.4, -0.3], [1.7, 0.9], [-2.6, 1.4], [3.8, -3.1]];
  const F = moves.map(([dx, dy], i) => Float32Array.from({ length: W * H }, (_, k) => { const x = k % W, y = (k - x) / W; return Math.hypot(x - 40 - 50 * i, y - 80) < 18 ? 250 : look(x - dx, y - dy) + 2 * r.n(); }));
  const s = steady(F, W, H, 0); s.shifts.forEach((q, i) => { expect(Math.abs(q.x - moves[i][0]), `x ${i}`).toBeLessThan(0.06); expect(Math.abs(q.y - moves[i][1]), `y ${i}`).toBeLessThan(0.06); });
  let e = 0, n = 0; for (let y = 10; y < H - 10; y++) for (let x = 250; x < W - 10; x++) { e += Math.abs(s.frames[3][y * W + x] - F[0][y * W + x]); n++; } expect(e / n).toBeLessThan(3);
});
test('a blank picture is left alone', () => { const F = [0, 1, 2].map(() => new Float32Array(80 * 60).fill(90)); expect(steady(F, 80, 60, 0).shifts).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]); });
