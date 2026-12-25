// Computer-made pictures of a ball blurred by its own movement. Light is added up in linear light, then given a phone-like
// tone curve, sensor noise and block-wise compression error. Written apart from the engine: the ball is drawn at many instants, not with the engine's formula.
import { rng } from './synth';
export interface Look { W: number; H: number; gamma: number; ballLight: number; shade: number; noise: number; psf: number; block: number; seed: number }
export const LOOK: Look = { W: 420, H: 160, gamma: 2.2, ballLight: 0.8, shade: 0.35, noise: 3, psf: 0.8, block: 2, seed: 1 };
export type At = (t: number) => { u: number; v: number };
/** Patchy grass with a slow light change across it, as code values. */
export function grass(o: Look) {
  const g = rng(9000 + o.seed), n = new Float32Array(o.W * o.H).map(() => g.n()), a = new Float32Array(o.W * o.H), ph = g.u() * 6;
  for (let y = 0; y < o.H; y++) for (let x = 0; x < o.W; x++) { let s = 0, c = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < o.W && Y < o.H) { s += n[Y * o.W + X]; c++; } } a[y * o.W + x] = 128 + 10 * Math.sin(x / 90 + ph) + 22 * s / c; }
  return a;
}
/** One exposure from t to t + E. `club` is a dark box whose front edge moves with clubAt; it is in front of the ball and grass. */
export function expose(bg: Float32Array, ball: At | null, D: number, t: number, E: number, o: Look, club?: { front: At; w: number; h: number; light?: number }, steps = 160) {
  const { W, H } = o, lin = new Float32Array(W * H), R = D / 2, back = bg.map(x => (x / 255) ** o.gamma), g = rng(o.seed * 31 + Math.round(t * 1e6)), soft = 2.2 * o.psf;
  for (let k = 0; k < steps; k++) {
    const T = t + E * (k + 0.5) / steps, p = ball?.(T), c = club?.front(T), layer = back.slice();
    if (p) for (let y = Math.max(0, Math.floor(p.v - R - 3)); y <= Math.min(H - 1, p.v + R + 3); y++) for (let x = Math.max(0, Math.floor(p.u - R - 3)); x <= Math.min(W - 1, p.u + R + 3); x++) {
      const r = Math.hypot(x - p.u, y - p.v), a = Math.min(1, Math.max(0, (R - r) / soft + 0.5)), i = y * W + x; if (a) layer[i] += a * (o.ballLight * (1 - o.shade * (y - p.v) / R - 0.1 * (x - p.u) / R) - layer[i]);
    }
    if (c) for (let y = Math.max(0, Math.round(c.v - club!.h / 2)); y <= Math.min(H - 1, c.v + club!.h / 2); y++) for (let x = Math.max(0, Math.floor(c.u - club!.w)); x <= Math.min(W - 1, c.u); x++) layer[y * W + x] = club!.light ?? 0.03;
    for (let i = 0; i < lin.length; i++) lin[i] += layer[i] / steps;
  }
  const B = 8, bw = Math.ceil(W / B), err = Array.from({ length: bw * Math.ceil(H / B) }, () => [g.n(), g.n(), g.n()]); // compression leaves smooth errors inside 8 px blocks
  return lin.map((x, i) => { const X = i % W, Y = (i - X) / W, e = err[Math.floor(Y / B) * bw + Math.floor(X / B)]; return Math.min(255, Math.max(0, 255 * x ** (1 / o.gamma) + o.noise * g.n() + o.block * (0.6 * e[0] + e[1] * ((X % B) / 3.5 - 1) * 0.7 + e[2] * ((Y % B) / 3.5 - 1) * 0.7))); });
}
