import { expect, test } from 'vitest';
import type { Vec3 } from '../engine/flight/fly';
import { fitBehindClub, type SeenHead } from '../engine/dtl/clubFit';
import { look, RAD, scene, type Scene, type SceneOptions } from './dtlSim.test';
import { pose, T_IMPACT, TILT } from './swingModel';
import { rng } from './synth';
export interface TrueSwing { at: (h: number) => Vec3; path: number; attack: number; plane: number; mps: number; hands: (h: number) => Vec3; bend: number }
/** Arms and club as two swinging links whose hub drifts and whose plane tips a little: not a circle, and not flat. No formula here is shared with the engine. */
export function swing(seed: number, club: Scene['club'], hand: 1 | -1): TrueSwing {
  const g = rng(seed * 31 + 7), P = { driver: [48, 2, 50, 1.14], '7-iron': [59, -4, 38, 0.94], 'pitching-wedge': [63, -4.5, 34, 0.9] }[club], tilt = (P[0] + 3.5 * g.n()) * RAD, dir = 4 * g.n() * RAD, want = P[2] * (0.75 + 0.3 * g.u()), L = P[3], A = 0.62 + 0.05 * g.n(), lag0 = (6 + 4 * g.n()) * RAD, low = (P[1] + 3 * g.n()) * RAD;
  const wa = 11 + 1.5 * g.n(), W = 26 + 3 * g.n(), tau = 0.045 + 0.008 * g.u(), late = 0.006 * g.n(), drift: Vec3 = [0.25 + 0.2 * g.n(), 0.3 + 0.2 * g.n(), 0.12 * g.n()], tip = 0.10 * g.n(), tip2 = 0.25 * g.n(), wave = 0.03 * g.n(), wave2 = 0.02 * g.n(), roll: Vec3 = [0.009 * g.n(), 0.009 * g.n(), 0.009 * g.n()], spot: Vec3 = [-0.06 + 0.012 * g.n(), 0.007 * g.n(), 0.009 * g.n()];
  const make = (scale: number, armLow: number) => { // arm angle and wrist angle against time
    const raw = (h0: number): Vec3 => { const h = h0 * scale * (h0 > 0 ? 0.73 : 1), arm = armLow + wa * h + 25 * h * h, wrist = -lag0 + W * tau * (Math.tanh((h - late) / tau) - Math.tanh(-late / tau)), c = arm + wrist, hx = A * Math.sin(arm), hy = -A * Math.cos(arm), x = hx + L * Math.sin(c), y = hy - L * Math.cos(c), T = tilt + tip * h * 8 + tip2 * (h * 14) ** 2 * 0.5; return [x * Math.cos(dir) + hand * y * Math.cos(T) * Math.sin(dir) + drift[0] * h, y * Math.sin(T) + drift[1] * h, -hand * y * Math.cos(T) * Math.cos(dir) + x * Math.sin(dir) + drift[2] * h + hand * (wave * (1 - Math.cos(28 * h * scale)) + wave2 * Math.sin(28 * h * scale) ** 3)]; };
    const grip = (h: number): Vec3 => { const arm = armLow + wa * h * scale, x = A * Math.sin(arm), y = -A * Math.cos(arm); return [x * Math.cos(dir) + hand * y * Math.cos(tilt) * Math.sin(dir), y * Math.sin(tilt), -hand * y * Math.cos(tilt) * Math.cos(dir) + x * Math.sin(dir)]; };
    const o = raw(0), v = (h: number) => { const a = raw(h - 1e-5), b = raw(h); return [0, 1, 2].map(j => (b[j] - a[j]) * 1e5) as Vec3; }, turn = (h: number) => h * 30 * scale; return { v, at: (h: number) => { const p = raw(h); return [0, 1, 2].map(j => p[j] - o[j] + spot[j] + roll[j] * Math.sin(turn(h))) as Vec3; }, clean: (h: number) => { const p = raw(h); return [0, 1, 2].map(j => p[j] - o[j] + spot[j]) as Vec3; }, hands: (h: number) => { const p = grip(h); return [0, 1, 2].map(j => p[j] - o[j] + spot[j]) as Vec3; } };
  };
  let arm = 0, sc = 1; for (let n = 0; n < 30; n++) { const v = make(sc, arm).v(0), at = Math.atan2(v[1], Math.hypot(v[0], v[2])); arm += 0.9 * (low - at); sc *= want / Math.hypot(...v); }
  const m = make(sc, arm), v = m.v(0), N = 60, pts = Array.from({ length: N }, (_, i) => m.clean(-0.035 + 0.05 * i / N)); // the plane a lab would report: best flat fit around the hit
  const mid = [0, 1, 2].map(j => pts.reduce((t, p) => t + p[j], 0) / N), M = [0, 1, 2].map(a => [0, 1, 2].map(b => pts.reduce((t, p) => t + (p[a] - mid[a]) * (p[b] - mid[b]), 0))); let best = Infinity, n: Vec3 = [0, 1, 0];
  for (const [r, c0, c1, st] of [[1, 0, 0, 1]].flatMap(() => [[90, 35, 0, 1], [1.5, 0, 0, 0.05]])) { const b = [...n] as Vec3, t0 = c0 ? 45 : Math.acos(Math.min(1, b[1])) / RAD, a0 = c0 ? 90 * hand : Math.atan2(b[2], b[0]) / RAD; void c1; for (let t = t0 - (c0 || r); t <= t0 + (c0 || r); t += st) for (let a = a0 - (c0 ? 25 : r); a <= a0 + (c0 ? 25 : r); a += st) { const q: Vec3 = [Math.sin(t * RAD) * Math.cos(a * RAD), Math.cos(t * RAD), Math.sin(t * RAD) * Math.sin(a * RAD)], e = q.reduce((s, x, i) => s + x * q.reduce((u, y, j) => u + y * M[i][j], 0), 0); if (e < best) { best = e; n = q; } } }
  return { at: m.at, hands: m.hands, path: Math.atan2(v[2], v[0]) / RAD, attack: Math.atan2(v[1], Math.hypot(v[0], v[2])) / RAD, plane: Math.acos(n[1]) / RAD, mps: Math.hypot(...v), bend: Math.sqrt(Math.max(0, best) / N) };
}
/** The project's other made-up golfer, laid onto a tilted plane: a different formula, still speeding up when it reaches the ball. */
export function poseSwing(seed: number, hand: 1 | -1): TrueSwing {
  const g = rng(seed + 4242), tilt = (52 + 5 * g.n()) * RAD, dir = 4 * g.n() * RAD, turn = 3 * g.n() * RAD, k = 0.8 + 0.25 * g.u(), o = pose(T_IMPACT - 1e-9);
  const lay = (p: { x: number; y: number }): Vec3 => { const x0 = p.x - o.head.x, y0 = (p.y - o.head.y) / TILT, x = x0 * Math.cos(turn) - y0 * Math.sin(turn), y = x0 * Math.sin(turn) + y0 * Math.cos(turn); return [x * Math.cos(dir) + hand * y * Math.cos(tilt) * Math.sin(dir) - 0.06, y * Math.sin(tilt), -hand * y * Math.cos(tilt) * Math.cos(dir) + x * Math.sin(dir)]; };
  const at = (h: number) => lay(pose(T_IMPACT + h * k).head), a = at(-1e-5), b = at(-1e-9), v = [0, 1, 2].map(j => (b[j] - a[j]) / 0.9999e-5);
  return { at, hands: h => lay(pose(T_IMPACT + h * k).hands), path: Math.atan2(v[2], v[0]) / RAD, attack: Math.atan2(v[1], Math.hypot(v[0], v[2])) / RAD, plane: tilt / RAD, mps: Math.hypot(...v), bend: 0 };
}
export function clubScene(seed: number, o: SceneOptions & { px?: number; other?: boolean } = {}) {
  const s = scene(seed, o), g = rng(seed + 99), hand = o.left ? -1 : 1, w = o.other ? poseSwing(seed, hand) : swing(seed, s.club, hand), heads: SeenHead[] = [], fps = o.fps ?? 240, px = o.px ?? 3;
  for (let i = Math.ceil((s.t0 - 0.06) * fps); i / fps < s.t0 + 0.03; i++) { const h = i / fps - s.t0, p = look(s.lens, w.at(h)); if (p.u < 5 || p.v < 5 || p.u > s.lens.W - 5 || p.v > s.lens.H - 5 || p.z < 0.3 || g.u() < 0.1) continue; heads.push({ t: i / fps, u: p.u + px * g.n(), v: p.v + px * g.n(), sdPx: px * 1.2 }); }
  return { s, w, heads, hand, fit: () => fitBehindClub(s.setup, heads, { hitS: s.t0 + 0.0001 * g.n(), hitSd: 0.00015, hand: o.left ? 'left' : 'right', club: s.club }) };
}
test('simulated swings look like real ones: nearly flat near the ball, sensible angles', () => {
  for (let i = 0; i < 12; i++) { const w = swing(i, 'driver', 1); expect(w.bend).toBeLessThan(0.025); expect(w.plane).toBeGreaterThan(35); expect(w.plane).toBeLessThan(68); expect(Math.abs(w.path)).toBeLessThan(20); }
});
