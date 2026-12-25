import { describe, expect, test } from 'vitest';
import { averageGray, measureCircle } from '../engine/calibrate/circle';
import { rng } from './synth';
/** Draws a ball with 8x8 samples per pixel, side lighting, dimples, a tee, blur and noise. */
function ball(o: { w: number; h: number; x: number; y: number; d: number; shade: number; bg: number; hi: number; noise: number; tee?: boolean; dimples?: number; seed?: number; shadow?: boolean }) {
  const g = rng(o.seed ?? 1), a = new Float32Array(o.w * o.h), S = 8, R = o.d / 2;
  for (let py = 0; py < o.h; py++) for (let px = 0; px < o.w; px++) {
    let s = 0;
    const far = Math.hypot(px - o.x, py - o.y) > R + 30 && !(o.tee && Math.abs(px - o.x) < 30);
    const K = far ? 1 : S;
    for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) {
      const x = px - 0.5 + (i + 0.5) / K - o.x, y = py - 0.5 + (j + 0.5) / K - o.y, q = x * x + y * y;
      if (q < R * R) {
        const nz = Math.sqrt(1 - q / R / R), l = Math.max(0, (-0.5 * x / R - 0.6 * y / R + 0.62 * nz)), dim = o.dimples ? 1 - o.dimples * (Math.sin(x / R * 14) * Math.sin(y / R * 14) > 0.5 ? 1 : 0) : 1;
        s += o.bg + (o.hi - o.bg) * (1 - o.shade + o.shade * l) * dim;
      } else if (o.tee && Math.abs(x) < R * 0.18 && y > 0) s += o.bg + 0.6 * (o.hi - o.bg);
      else if (o.shadow && ((x - R * 0.6) / (R * 1.6)) ** 2 + ((y - R * 1.05) / (R * 0.45)) ** 2 < 1) s += o.bg * 0.6;
      else s += o.bg;
    }
    a[py * o.w + px] = s / K / K + o.noise * g.n();
  }
  return a;
}
describe('ball size, spec stage 2', () => {
  test('big ball lit from one side, on a tee, with dimples: within 1%', () => {
    const o = { w: 400, h: 330, x: 203.3, y: 150.7, d: 142, shade: 0.75, bg: 14, hi: 215, noise: 2, tee: true, dimples: 0.15 };
    const c = measureCircle(ball(o), o.w, o.h, { x: 196, y: 158, r: 62 })!;
    expect(Math.abs(c.r * 2 / 142 - 1)).toBeLessThan(0.01);
    expect(Math.hypot(c.x - o.x, c.y - o.y)).toBeLessThan(0.7);
  });
  test.each([[0.85, 4], [0.9, 5], [0.93, 1]])('hard side light, dark edge fading into a dark background (shade %d): within 1%', (shade, seed) => {
    const o = { w: 400, h: 330, x: 203.3, y: 150.7, d: 142, shade, bg: 9, hi: 230, noise: 1.5, tee: true, dimples: 0.2, seed };
    const a = ball(o), b = new Float32Array(a.length); // lens blur
    for (let y = 1; y < o.h - 1; y++) for (let x = 1; x < o.w - 1; x++) { let q = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) q += a[(y + j) * o.w + x + i] * (2 - Math.abs(i)) * (2 - Math.abs(j)) / 16; b[y * o.w + x] = q; }
    const c = measureCircle(b, o.w, o.h, { x: 196, y: 158, r: 66 })!;
    expect(c).not.toBeNull();
    console.log('shade', shade, 'd', (c.r * 2).toFixed(2), 'rms', c.rmsPx.toFixed(2), 'edges', c.edges, 'centre off', Math.hypot(c.x - o.x, c.y - o.y).toFixed(2));
    expect(Math.abs(c.r * 2 / 142 - 1)).toBeLessThan(0.004);
  });
  test.each([14.2, 14.9, 15.6])('phone-sized ball (%d px), 30 frames averaged: within a quarter pixel', d => {
    const o = { w: 60, h: 60, x: 30.4, y: 28.8, d, shade: 0.35, bg: 92, hi: 235, noise: 4 };
    const avg = averageGray(Array.from({ length: 30 }, (_, i) => ball({ ...o, seed: i })));
    const c = measureCircle(avg, o.w, o.h, { x: 32, y: 27, r: 6 })!;
    console.log('small', d, (c.r * 2).toFixed(3));
    expect(Math.abs(c.r * 2 - d)).toBeLessThan(0.15);
  });
  test('a shadow on the grass does not change the size by more than a quarter pixel', () => {
    const o = { w: 60, h: 60, x: 30.4, y: 28.8, d: 14.9, shade: 0.35, bg: 92, hi: 235, noise: 0, shadow: true };
    const c = measureCircle(ball(o), o.w, o.h, { x: 31, y: 29, r: 7 })!;
    expect(Math.abs(c.r * 2 - 14.9)).toBeLessThan(0.25);
  });
  test.each([[0.97, 2], [1, 3], [1, 9]])('part of the ball fully black (shade %d): right within 1.5% or refused, never quietly wrong', (shade, seed) => {
    const o = { w: 400, h: 330, x: 203.3, y: 150.7, d: 142, shade, bg: 9, hi: 230, noise: 1.5, tee: true, dimples: 0.2, seed };
    const c = measureCircle(ball(o), o.w, o.h, { x: 196, y: 158, r: 66 });
    if (c) expect(Math.abs(c.r * 2 / 142 - 1)).toBeLessThan(0.015);
  });
  test('says no when there is no ball', () => {
    const o = { w: 60, h: 60, x: 900, y: 900, d: 15, shade: 0, bg: 92, hi: 235, noise: 3 };
    expect(measureCircle(ball(o), 60, 60, { x: 30, y: 30, r: 7 })).toBeNull();
  });
});
