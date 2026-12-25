// Made-up shots filmed from behind, with known answers. The truth differs from the engine's own model on purpose:
// every ball has its own drag and lift, there is wind, and the lens, tilt and ball size are never quite what the engine is told.
import { expect, test } from 'vitest';
import { makeAccel, type Vec3 } from '../engine/flight/fly';
import type { Setup } from '../engine/dtl/setup';
import type { SeenBall } from '../engine/dtl/flightFit';
import { rng } from './synth';
export const RAD = Math.PI / 180, DIA = 0.04267;
export interface Lens { f: number; W: number; H: number; pos: Vec3; yaw: number; pitch: number; roll: number } // radians
/** Written separately from the engine's camera, by turning the point step by step. */
export function look(c: Lens, p: Vec3) {
  const x = p[0] - c.pos[0], y = p[1] - c.pos[1], z = p[2] - c.pos[2], cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), fwd = x * cy + z * sy, side = z * cy - x * sy, cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), dep = fwd * cp + y * sp, hi = y * cp - fwd * sp;
  const a = c.f * side / dep, b = -c.f * hi / dep, cr = Math.cos(c.roll), sr = Math.sin(c.roll); return { u: c.W / 2 + a * cr - b * sr, v: c.H / 2 + a * sr + b * cr, z: dep, d: c.f * DIA / dep * Math.sqrt(Math.hypot(x, y, z) / dep) };
}
export interface TrueShot { mps: number; launch: number; start: number; spin: number; axis: number; kd: number; kl: number; rho: number; wt: number; wr: number }
export function flightOf(s: TrueShot, T: number, dt = 0.001): (t: number) => Vec3 {
  const acc = makeAccel({ spinRpm: s.spin, startDeg: s.start, axisDeg: s.axis, windTail: s.wt, windRight: s.wr, rho: s.rho }), la = s.launch * RAD, st = s.start * RAD;
  let p: Vec3 = [0, 0, 0], u: Vec3 = [s.mps * Math.cos(la) * Math.cos(st), s.mps * Math.sin(la), s.mps * Math.cos(la) * Math.sin(st)]; const P: Vec3[] = [p];
  for (let t = 0; t < T + dt; t += dt) { const a = acc(u, t), r: Vec3 = [u[0] - s.wt, u[1], u[2] - s.wr], n = Math.hypot(...r), air: Vec3 = [a[0], a[1] + 9.81, a[2]], back = air.reduce((q, x, j) => q + x * r[j] / n, 0), b = air.map((x, j) => s.kd * back * r[j] / n + s.kl * (x - back * r[j] / n) - (j === 1 ? 9.81 : 0)); p = p.map((x, j) => x + dt * u[j] + dt * dt / 2 * b[j]) as Vec3; u = u.map((x, j) => x + dt * b[j]) as Vec3; P.push(p); }
  return t => { const i = Math.min(P.length - 2, Math.max(0, Math.floor(t / dt))), e = t / dt - i; return P[i].map((x, j) => x + e * (P[i + 1][j] - x)) as Vec3; };
}
export type Club3 = 'driver' | '7-iron' | 'pitching-wedge'; const AVG = { driver: [74, 11, 2600], '7-iron': [54, 16.5, 7000], 'pitching-wedge': [45, 24, 9200] } as const;
export interface Scene { lens: Lens; shot: TrueShot; setup: Setup; seen: SeenBall[]; t0: number; at: (t: number) => Vec3; club: Club3; clubSpin: number; seed: number }
export interface SceneOptions { fps?: number; known?: { horizon?: boolean; target?: boolean; height?: boolean; tape?: boolean }; lastS?: number; wrong?: number; club?: Club3; left?: boolean }
export function scene(seed: number, o: SceneOptions = {}): Scene {
  const g = rng(seed * 7919 + 13), fps = o.fps ?? 240, known = { horizon: true, target: true, ...o.known }, up = g.u() < 0.5, W = up ? 1080 : 1920, H = up ? 1920 : 1080, club = o.club ?? (['driver', '7-iron', 'pitching-wedge'] as const)[Math.floor(3 * g.u())], A = AVG[club];
  const f0 = 1450, f = f0 * (1 + 0.025 * g.n()), Dm = 2.8 + 2.2 * g.u(), h = 0.8 + 0.7 * g.u(), hand = o.left ? 1 : -1, tee = club === 'driver' ? 0.04 : 0;
  const lens: Lens = { f, W, H, pos: [-Dm, h - 0.021 - tee, hand * (0.35 + 0.55 * g.u())], yaw: 2.5 * RAD * g.n(), pitch: (-7 + 5 * g.u()) * RAD, roll: 1 * RAD * g.n() };
  const shot: TrueShot = { mps: A[0] * (0.75 + 0.33 * g.u()), launch: Math.max(3, A[1] + 2.5 * g.n()), start: 3 * g.n(), spin: A[2] * Math.exp(0.22 * g.n()), axis: 9 * g.n(), kd: 1 + 0.05 * g.n(), kl: 1 + 0.08 * g.n(), rho: 1.2 + 0.04 * g.n(), wt: 1.8 * g.n(), wr: 1.8 * g.n() };
  const lastS = o.lastS ?? 0.35 + 0.65 * g.u(), at = flightOf(shot, lastS + 0.05), t0 = 1.2345 + g.u() / fps, r = look(lens, [0, 0, 0]), sweep = { axis: up ? 'x' as const : 'y' as const, dir: g.u() < 0.75 ? 1 as const : -1 as const }, sweepS = sweep.dir * (0.0015 + 0.0025 * g.u()), told = g.u() < 0.6, seen: SeenBall[] = [], lean = 0.25 * g.n(), lu = 0.15 * g.n(), lv = 0.15 * g.n(), skip = 2 + Math.floor(3 * g.u());
  for (let i = Math.ceil(t0 * fps) + skip; i / fps < t0 + lastS; i++) {
    const t = i / fps; let m = look(lens, at(t - t0)); for (let k = 0; k < 4; k++) m = look(lens, at(t - t0 + sweepS * (up ? (m.u - r.u) / W : (m.v - r.v) / H))); if (m.u < 4 || m.v < 4 || m.u > W - 4 || m.v > H - 4) break; if (m.d < 1.1) break; if (g.u() < 0.12) continue;
    const sd = m.d > 6 ? 0.4 : 0.3 + 0.25 / m.d, bad = g.u() < (o.wrong ?? 0) ? 25 : 0; seen.push({ t, u: m.u + lu + sd * g.n() + bad * g.n(), v: m.v + lv + sd * g.n() + bad * g.n(), sdPx: sd, steadyPx: 0, ...(m.d > 4 && { diameterPx: m.d + lean + 0.3 * g.n(), diameterSdPx: 0.3 }) });
  }
  const far = 1e6, hz = (z: number) => { const p = look(lens, [far, lens.pos[1], z]); return { u: p.u, v: p.v + 3 * g.n(), sdPx: 4 }; }, T = 140 + 80 * g.u(), tg = look(lens, [T, 2, 0]);
  const setup: Setup = { width: W, height: H, focalPx: f0, rest: { u: r.u + 0.1 * g.n(), v: r.v + 0.1 * g.n(), diameterPx: r.d * (1 + 0.009 * g.n()), diameterSdPx: 0.01 * r.d }, ...(told ? { sweep } : up ? { readout: 'unknown' as const } : {}),
    ...(known.horizon && { horizon: [hz(-far / 4), hz(far / 4)] }), ...(known.target && { target: { u: tg.u + 3 * g.n(), sdPx: 4 } }), ...(known.height && { lensHeightM: { m: h + 0.015 * g.n(), sd: 0.02 } }), ...(known.tape && { distanceM: { m: Math.hypot(...lens.pos) + 0.015 * g.n(), sd: 0.02 } }) };
  return { lens, shot, setup, seen, t0, at, club, clubSpin: A[2], seed };
}
test('simulator: the resting ball is in the picture and shots fly away and up', () => {
  for (let i = 0; i < 20; i++) { const s = scene(i), r = s.setup.rest; expect(r.u).toBeGreaterThan(0); expect(r.v).toBeLessThan(s.setup.height); expect(s.seen.length).toBeGreaterThan(20); expect(s.seen.at(-1)!.v).toBeLessThan(r.v); }
});
