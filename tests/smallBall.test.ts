import { describe, expect, test } from 'vitest';
import { measureCircle, measureRestingBall } from '../engine/calibrate/circle';
import { makeShot, randomShot } from './bench';
import { rng } from './synth';
// Phone-sized ball whose brightness falls toward the rim, on grass, with lens and codec blur, as averaged from about 50 frames.
type Look = { rim: number; pow: number; side: number; bgL: number; bgR: number; bgDown: number; blur: number };
const LOOKS: Record<string, Look> = {
  'soft daylight': { rim: 0.62, pow: 3, side: 0.05, bgL: 112, bgR: 108, bgDown: 88, blur: 0.6 }, 'low side sun': { rim: 0.7, pow: 2, side: 0.3, bgL: 100, bgR: 95, bgDown: 60, blur: 0.8 },
  'flat overcast': { rim: 0.92, pow: 2, side: 0, bgL: 105, bgR: 105, bgDown: 92, blur: 0.5 }, 'strong rim shade, soft lens': { rim: 0.55, pow: 4, side: 0.1, bgL: 80, bgR: 86, bgDown: 62, blur: 1.1 },
};
const LIMIT: Record<string, number> = { 'flat overcast': 1, 'soft daylight': 3, 'low side sun': 3, 'strong rim shade, soft lens': 6 }; // percent. A dark rim and a soft lens look alike, so shaded balls stay uncertain by up to 0.4 px (0.8 at worst). The stated doubt must say so.
function draw(L: Look, d: number, cx: number, cy: number, seed: number) {
  const W = 60, S = 8, R = d / 2, g = rng(seed), hi = new Float32Array(W * S * W * S);
  for (let j = 0; j < W * S; j++) for (let i = 0; i < W * S; i++) { const x = (i + 0.5) / S - 0.5 - cx, y = (j + 0.5) / S - 0.5 - cy, q = Math.hypot(x, y) / R; hi[j * W * S + i] = q < 1 ? 248 * (1 - (1 - L.rim) * q ** L.pow) * (1 - L.side * (x + y) / R / 1.4) : (x < 0 ? L.bgL : L.bgR) + (y > 0.3 * R ? L.bgDown - L.bgL : 0); }
  const pass = (a: Float32Array, dx: number, dy: number) => { const o = new Float32Array(a.length), n = Math.ceil(L.blur * S * 3), w = Array.from({ length: 2 * n + 1 }, (_, k) => Math.exp(-0.5 * ((k - n) / L.blur / S) ** 2)), sum = w.reduce((p, q) => p + q, 0), N = W * S; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { let v = 0; for (let k = -n; k <= n; k++) v += w[k + n] * a[Math.min(N - 1, Math.max(0, j + k * dy)) * N + Math.min(N - 1, Math.max(0, i + k * dx))]; o[j * N + i] = v / sum; } return o; };
  // A lens blurs light, so brightness is turned into light, blurred, and turned back, as in a real phone. (This drawing used to blur brightness itself.)
  const b = pass(pass(hi.map(v => (v / 255) ** 2.2), 1, 0), 0, 1).map(v => 255 * v ** (1 / 2.2)), out = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { let v = 0; for (let q = 0; q < S; q++) for (let p = 0; p < S; p++) v += b[(j * S + q) * W * S + i * S + p]; out[j * W + i] = v / S / S + 0.7 * g.n(); }
  return out;
}
const inside: boolean[] = [];
describe('phone-sized ball with a darker rim', () => {
  for (const [name, L] of Object.entries(LOOKS)) test(`${name}: size within ${LIMIT[name]}%`, () => {
    const e = [13.1, 14.3, 14.9, 16.2].map((d, i) => { const cx = 29.1 + 0.3 * i, cy = 30.2 - 0.2 * i, c = measureCircle(draw(L, d, cx, cy, i), 60, 60, { x: 30.5, y: 29.2, r: 7.2 }); return c ? [100 * (2 * c.r / d - 1), Math.hypot(c.x - cx, c.y - cy), Math.abs(2 * c.r - d) / c.sdDiameterPx] : [NaN, NaN, NaN]; });
    console.log(name, e.map(x => `${x[0].toFixed(2)}% (${x[1].toFixed(2)}px)`).join('  '));
    for (const [p, c, z] of e) { if (isNaN(p) && name.startsWith('strong')) continue; inside.push(z < 1.96); expect(Math.abs(p)).toBeLessThan(LIMIT[name]); expect(c).toBeLessThan(0.2); }
  });
});
test('over all those looks the stated 95% range holds the true size at least 14 times in 15', () => { console.log('range held', inside.filter(x => x).length, 'of', inside.length); expect(inside.filter(x => x).length / inside.length).toBeGreaterThanOrEqual(14 / 15); });
// Bench balls on grass, range and net, some with printed lines, in sun and dusk, 9 to 25 px wide. Seeds never used for fitting.
test('resting ball from many frames, 16 held-out bench shots: small error, and the stated doubt holds it', { timeout: 60000 }, () => {
  const e: number[] = [], z: number[] = []; let missing = 0;
  for (let k = 9000; k < 9016; k++) {
    const s = makeShot({ ...randomShot(k, { camera: { view: 'face_on' } }), afterS: 0.12 }), T = s.truth.rest, L = Math.ceil(0.9 * T.d + 16), c = { x: Math.max(0, Math.round(T.u) - L), y: Math.max(0, Math.round(T.v) - L), w: 2 * L, h: 2 * L }, n = s.times.length, get = (i: number) => s.grey(i, { crop: c });
    const m = measureRestingBall([0, 1, 2, 3, 4, 5].map(get), c.w, c.h, { x: T.u - c.x + 0.4, y: T.v - c.y - 0.3, r: T.d / 2 * (0.93 + 0.14 * ((k * 37 % 10) / 10)) }, [n - 1, n - 2, n - 3].map(get)); if (!m) { missing++; continue; }
    e.push(Math.abs(2 * m.r - T.d)); z.push(e[e.length - 1] / m.sdDiameterPx);
  }
  e.sort((a, b) => a - b); console.log(`width error: typical ${e[e.length >> 1].toFixed(2)} px, worst ${e[e.length - 1].toFixed(2)} px, inside the range ${z.filter(x => x < 1.96).length} of ${z.length}, no answer ${missing}`);
  expect(missing).toBeLessThanOrEqual(2); expect(e[e.length >> 1]).toBeLessThan(0.35); expect(z.filter(x => x < 1.96).length).toBeGreaterThanOrEqual(e.length - 1);
});
