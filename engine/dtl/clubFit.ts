// Clubhead path through the hit, seen from behind: swing plane, club path direction and attack angle.
// Near the ball the clubhead moves close to a tilted circle. One camera sees only a direction, not a distance, so the depth
// comes from that circle and from where the ball sat. Real swings bend away from a perfect circle, so the bends are extra unknowns.
import type { Vec3 } from '../flight/fly';
import type { Metric } from '../analysis';
import { project } from './camera';
import { cleanSetup, cleanSpots, figure, missing, SETUP_N, SETUP_STEP, setupCamera, setupResiduals, setupStart, sweepDelay, type Setup } from './setup';
import type { Club } from '../quality/clubs';
import { leastSquares, median, type Solved } from './solve';
export interface SeenHead { t: number; u: number; v: number; sdPx?: number }
const RAD = Math.PI / 180;
// Unknowns: plane tilt, plane direction, radius, turn past the low point at the hit, turning rate, its change, change of change (scaled), radius change x2,
// out-of-plane bend x2 (m), clubhead spot at the hit relative to the ball x y z (m), hit time (x100), speed kept after the hit, wander of the tracked spot over the head x y z (m per radian)
export const CLUB_STEP = [1e-5, 1e-5, 1e-4, 1e-5, 1e-3, 1e-3, 1e-3, 1e-4, 1e-4, 1e-5, 1e-5, 1e-5, 1e-5, 1e-5, 1e-5, 1e-4, 1e-5, 1e-5, 1e-5], CLUB_N = CLUB_STEP.length;
// Usual shape of the arc for each club and how much golfers differ. Learned from 180 made-up two-link swings kept apart from the ones used for checking;
// the plane tilts agree with published tour averages. Wide on purpose: the picture decides, these only stop nonsense.
const LADDER: Club[] = ['driver', '3-wood', '5-wood', 'hybrid', '4-iron', '5-iron', '6-iron', '7-iron', '8-iron', '9-iron', 'pitching-wedge'];
export function usualArc(club: Club = '5-iron') { const x = Math.max(0, LADDER.indexOf(club)) / 10; return [(48 + 14 * x) * RAD, 0, 1.74 - 0.31 * x, (1.5 - 5 * x) * RAD, 26 - 5 * x, 0.15, -0.8, 0, -0.075, 0, 0, -0.06, 0, 0, 0, 0.72, 0, 0, 0]; }
const LOOSE = [7 * RAD, 8 * RAD, 0.22, 7 * RAD, 7, 1.6, 0.8, 0.12, 0.09, 0.03, 0.025, 0.02, 0.01, 0.011, 0, 0.08, 0.01, 0.01, 0.01];
/** Clubhead place h seconds after the hit. hand: 1 for a right-handed golfer (stands left of the ball, seen from behind), -1 for left. */
export function clubAt(k: number[], hand: 1 | -1, h: number, raw = false): Vec3 {
  const [tilt, dir, R, low, w, a, j] = k, g = h > 0 ? k[15] : 1, x = g * (w * h + 100 * a * h * h / 2 + (h > 0 ? 0 : 1e4 * j * h ** 3 / 6)), th = low + x, r = R * (1 + k[7] * x + k[8] * x * x), off = k[9] * x * x + k[10] * x ** 3;
  const e1: Vec3 = [Math.cos(dir), 0, Math.sin(dir)], e2: Vec3 = [hand * Math.sin(dir) * Math.cos(tilt), Math.sin(tilt), -hand * Math.cos(dir) * Math.cos(tilt)], n: Vec3 = [hand * -Math.sin(dir) * Math.sin(tilt), Math.cos(tilt), hand * Math.cos(dir) * Math.sin(tilt)];
  const f = r * Math.sin(th) - R * Math.sin(low), u = R * Math.cos(low) - r * Math.cos(th); return [0, 1, 2].map(i => k[11 + i] + f * e1[i] + u * e2[i] + off * n[i] + (raw ? 0 : k[16 + i] * x)) as Vec3;
}
const heading = (k: number[], hand: 1 | -1): Vec3 => { const a = clubAt(k, hand, -1e-5, true), b = clubAt(k, hand, 0, true); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
export const pathOf = (k: number[], hand: 1 | -1) => { const d = heading(k, hand); return Math.atan2(d[2], d[0]) / RAD; };
export const attackOf = (k: number[], hand: 1 | -1) => { const d = heading(k, hand); return Math.atan2(d[1], Math.hypot(d[0], d[2])) / RAD; };
export const speedOf = (k: number[], hand: 1 | -1) => Math.hypot(...heading(k, hand)) / 1e-5;
export function clubResiduals(s: Setup, q: number[], k: number[], seen: SeenHead[], hitS: number, hand: 1 | -1, cam = setupCamera(s, q)): number[] {
  const r: number[] = []; for (const p of seen) { const m = project(cam, clubAt(k, hand, p.t - hitS - k[14] / 100 + sweepDelay(s, q, p.u, p.v))), e = p.sdPx ?? 4; r.push((m.u - p.u) / e, (m.v - p.v) / e); } return r;
}
export const clubBeliefs = (k: number[], hitSd: number, usual = usualArc()) => k.map((x, i) => (x - usual[i]) / (i === 14 ? 100 * hitSd : LOOSE[i]));
export interface BehindClub { swingPlane: Metric; clubPath: Metric; attackAngle: Metric; clubSpeed: Metric; planeDirection: Metric; used: number; rejected: number[]; scatter: number; solved: Solved; hand: 1 | -1; step: number[]; hitS: number; position: (t: number) => Vec3 }
/** Uses frames from 45 ms before the hit to 25 ms after: beyond that the swing is no longer close to one plane. */
export function fitBehindClub(setup: Setup, all: SeenHead[], o: { hitS: number; hitSd: number; hand?: 'right' | 'left'; club?: Club; beforeS?: number; afterS?: number }): BehindClub | null {
  const s = cleanSetup(setup), fine = new Set(cleanSpots(all)), hand = o.hand === 'left' ? -1 : 1, normal = usualArc(o.club), near = all.map((_, i) => i).filter(i => fine.has(all[i]) && all[i].t > o.hitS - (o.beforeS ?? 0.045) && all[i].t < o.hitS + (o.afterS ?? 0.025)); if (near.filter(i => all[i].t < o.hitS).length < 4) return null; // too few frames, or a hit time that is not a number
  const Q = SETUP_N, step = [...SETUP_STEP, ...CLUB_STEP]; let use = near, wide = 1, fit: Solved | null = null; const soft = (e: number) => Math.sign(e) * 2 * Math.sqrt(Math.log(1 + (e / 2) ** 2));
  const run = (q: number[], rounds: number, robust = false) => leastSquares(x => { const a = x.slice(0, Q), k = x.slice(Q); if (k[2] < 0.7 || k[4] < 3 || k[0] < 0.3 || k[0] > 1.5) return [NaN]; const c = setupCamera(s, a); return [...clubResiduals(s, a, k, use.map(i => all[i]), o.hitS, hand, c).map(e => robust ? soft(e / wide) : e / wide), ...setupResiduals(s, a, c), ...clubBeliefs(k, o.hitSd, normal)]; }, q, step, { rounds });
  for (const w of [17, 27, 37]) { const k = [...normal]; k[4] = w; const f = run([...setupStart(s), ...k], 15, true); if (isFinite(f.cost) && (!fit || f.cost < fit.cost)) fit = f; } if (!fit) return null; let q = fit.q;
  for (let n = 0; n < 3; n++) { const c = setupCamera(s, q.slice(0, Q)), e = near.map(i => { const r = clubResiduals(s, q.slice(0, Q), q.slice(Q), [all[i]], o.hitS, hand, c); return Math.hypot(r[0], r[1]) / Math.SQRT2; }), usual = Math.min(3, Math.max(1, median(e) / 0.83)), keep = near.filter((_, i) => e[i] < 2.8 * usual), same = keep.length === use.length; if (keep.filter(i => all[i].t < o.hitS).length < 4) return null; use = keep; fit = run(q, 15); q = fit.q; if (n && same) break; }
  const r = clubResiduals(s, q.slice(0, Q), q.slice(Q), use.map(i => all[i]), o.hitS, hand), chi = Math.sqrt(r.reduce((t, x) => t + x * x, 0) / Math.max(1, r.length - 7)); if (chi > 1.05) { wide = chi; fit = run(q, 10); q = fit.q; }
  const F = fit, K = (x: number[]) => x.slice(Q), few = 'the clubhead was not seen clearly enough around the hit', fig = (f: (x: number[]) => number, most: number, why = few, unit = 'deg') => figure(f, F, step, { unit, most, why, label: 'experimental', frames: use.length, assumptions: ['near the ball the clubhead moves close to one tilted circle'] }), aim = 'mark the target in the picture';
  return {
    swingPlane: fig(x => x[Q] / RAD, 3.5), planeDirection: s.target ? fig(x => x[Q + 1] / RAD, 3.5) : missing('deg', aim, 'experimental'),
    clubPath: s.target ? fig(x => pathOf(K(x), hand), 2.5) : missing('deg', aim, 'experimental'), attackAngle: fig(x => attackOf(K(x), hand), 2.5), clubSpeed: fig(x => speedOf(K(x), hand), 0.05 * speedOf(K(q), hand), 'club speed needs a face-on clip: from behind the club moves mostly away from the camera', 'm/s'),
    used: use.length, rejected: near.filter(i => !use.includes(i)), scatter: chi, solved: F, hand, step, hitS: o.hitS + q[Q + 14] / 100, position: t => clubAt(K(q), hand, t - o.hitS - q[Q + 14] / 100, true),
  };
}
