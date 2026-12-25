import { expect, test } from 'vitest';
import { evenLight } from '../engine/launch/evenLight';
import { rng } from './synth';
const W = 320, H = 200, r = rng(8), scene = Float32Array.from({ length: W * H }, (_, k) => 70 + 40 * Math.sin((k % W) / 23) + 25 * Math.sin(Math.floor(k / W) / 17));
const make = (amp: number) => Array.from({ length: 16 }, (_, i) => Float32Array.from(scene, (v, k) => { const x = k % W, y = Math.floor(k / W), ball = Math.hypot(x - 20 * i, y - 100) < 7; return (ball ? 220 : v) * (1 + amp * Math.sin(2 * Math.PI * (100 * i / 240 + y / 700)) * (x < 160 ? 1 : 0.5)) + 1.5 * r.n(); }));
const wobble = (F: Float32Array[]) => { let s = 0, n = 0; for (let y = 20; y < 70; y += 3) for (let x = 10; x < W - 10; x += 3) { const v = F.map(f => f[y * W + x]), m = v.reduce((a, b) => a + b) / v.length; s += v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length; n++; } return Math.sqrt(s / n); };
test('lamp flicker that differs across the room and from line to line is taken out', () => { const F = make(0.3); expect(wobble(F)).toBeGreaterThan(8); expect(wobble(evenLight(F, W, H))).toBeLessThan(2.6); });
test('the moving ball keeps its brightness', () => { const F = evenLight(make(0.3), W, H); for (const i of [4, 7, 10]) expect(F[i][100 * W + 20 * i]).toBeGreaterThan(170); });
test('steady light is left exactly alone', () => { const F = make(0), G = evenLight(F, W, H); expect(G).toBe(F); });
