import { expect, test } from 'vitest';
import { refineBall } from '../engine/ball/refine';
import { rng } from './synth';
function scene(x: number, y: number, len: number, seed: number) {
  const W = 200, H = 140, g = rng(seed), bg = new Float32Array(W * H).map((_, i) => 90 + 8 * Math.sin(i * 0.7)), im = new Float32Array(W * H), R = 7.4;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let c = 0; for (let k = 0; k < 24; k++) { const cx = x + (k / 23 - 0.5) * len, q = Math.hypot(i - cx, j - y); c += Math.max(0, Math.min(1, R - q + 0.5)); }
    im[j * W + i] = bg[j * W + i] * (1 - c / 24) + 235 * c / 24 + 4 * g.n();
  }
  return { W, H, bg, im };
}
test.each([0, 11, 24])('finds the middle of a ball blurred over %d px to a quarter pixel, from a guess 6 px off', len => {
  const e: number[] = [];
  for (let s = 0; s < 40; s++) { const { W, H, bg, im } = scene(100.3 + s / 40, 70.6, len, s), r = refineBall(im, bg, W, H, { x: 106, y: 67 }, 14.8)!; e.push(Math.hypot(r.x - 100.3 - s / 40, r.y - 70.6)); }
  expect(Math.sqrt(e.reduce((a, b) => a + b * b, 0) / 40)).toBeLessThan(0.25);
});
test('reports nothing when the ball is not there', () => { const { W, H, bg } = scene(0, 0, 0, 1); expect(refineBall(bg, bg, W, H, { x: 100, y: 70 }, 14.8)).toBeNull(); });
test('ignores another bright thing nearby', () => {
  const { W, H, bg, im } = scene(100, 70, 11, 3); for (let j = 60; j < 100; j++) for (let i = 128; i < 140; i++) im[j * W + i] = 240;
  const r = refineBall(im, bg, W, H, { x: 104, y: 70 }, 14.8)!; expect(Math.hypot(r.x - 100, r.y - 70)).toBeLessThan(0.4);
});
