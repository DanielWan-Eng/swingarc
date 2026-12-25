// Shaft plane from behind: how steep the club lies at address, halfway down (shaft 45 degrees above flat) and at the hit.
// The plane holds the shaft and the target line, so a lean toward the target changes nothing and neither does most of the unseen depth.
import type { Vec3 } from '../flight/fly';
import type { Metric } from '../analysis';
import { project } from './camera';
import { cleanSetup, figure, missing, SETUP_N, SETUP_STEP, setupCamera, setupResiduals, setupStart, type Setup } from './setup';
import { leastSquares, median } from './solve';
type Spot = { u: number; v: number };
export interface SeenShaft { t: number; hands: Spot; head: Spot; handsSdPx?: number; headSdPx?: number } // hands: the same place on the grip every time
export interface ShaftPlane { address: Metric; downswing: Metric; impact: Metric; /** later minus address, + is steeper */ downShift: Metric; impactShift: Metric; clubM: number; downAtS: number | null }
const RAD = Math.PI / 180, Q = SETUP_N, SIX = [1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-4];
/** Degrees above flat of the plane through the shaft and the target line. */
export const shaftTilt = (hands: Vec3, head: Vec3) => Math.atan2(Math.abs(hands[1] - head[1]), Math.abs(hands[2] - head[2])) / RAD;
const lengthOf = (p: number[], i: number) => Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]), riseOf = (p: number[], i: number) => Math.asin((p[i + 4] - p[i + 1]) / lengthOf(p, i));
/** What is believed about where hands and clubhead can be: middle and spread for x, y, z of each. Wide: the picture fixes height and side. */
type Belief = [number, number][];
const steep = (a: Vec3, b: Vec3, hand: number) => { const up = a[1] < b[1] ? -1 : 1; return Math.atan2(up * (a[1] - b[1]), -up * hand * (a[2] - b[2])) / RAD; }; // same angle whichever end is on top; past 90 means tipped over the other way
export function fitShaftPlane(setup: Setup, all: SeenShaft[], o: { hitS: number; topS: number; hand?: 'right' | 'left'; addressS?: number }): ShaftPlane | null {
  const s = cleanSetup(setup), seen = all.filter(p => [p.t, p.hands.u, p.hands.v, p.head.u, p.head.v].every(Number.isFinite) && (p.handsSdPx ?? 1) > 0 && (p.headSdPx ?? 1) > 0), hand = o.hand === 'left' ? -1 : 1, before = o.addressS ?? o.topS - 0.5, still = seen.filter(p => p.t < before), noAddress = 'hands and clubhead were not both seen while standing still at the ball', why = 'the shaft was not seen clearly enough', no = (r: string) => missing('deg', r);
  if (still.length < 3) return seen.length ? { address: no(noAddress), downswing: no(noAddress), impact: no(noAddress), downShift: no(noAddress), impactShift: no(noAddress), clubM: NaN, downAtS: null } : null;
  // Middle of the still frames. Several looks at the same still thing share their error, so only half of the usual gain is taken.
  const k = Math.max(0.5, 1 / Math.sqrt(still.length)), mid = (f: (p: SeenShaft) => number) => median(still.map(f)), A: SeenShaft = { t: 0, hands: { u: mid(p => p.hands.u), v: mid(p => p.hands.v) }, head: { u: mid(p => p.head.u), v: mid(p => p.head.v) }, handsSdPx: k * mid(p => p.handsSdPx ?? 8), headSdPx: k * mid(p => p.headSdPx ?? 5) };
  const atBall: Belief = [[0, 0.12], [0.75, 0.25], [-hand * 0.55, 0.3], [-0.05, 0.03], [0, 0.05], [0, 0.06]];
  const solve = (B?: { p: SeenShaft; belief: Belief }) => leastSquares(x => {
    const a = x.slice(0, Q), cam = setupCamera(s, a), r = setupResiduals(s, a, cam), look = (p: SeenShaft, i: number, bl: Belief) => { for (const [w, sd, j] of [[p.hands, p.handsSdPx ?? 8, i], [p.head, p.headSdPx ?? 5, i + 3]] as const) { const m = project(cam, [x[j], x[j + 1], x[j + 2]]); r.push((m.u - w.u) / sd, (m.v - w.v) / sd); } bl.forEach(([m, sd], n) => r.push((x[i + n] - m) / sd)); };
    look(A, Q, atBall); if (B) { look(B.p, Q + 6, B.belief); r.push((lengthOf(x, Q + 6) - lengthOf(x, Q)) / 0.025); } return r; // the shaft bends a little and hands slide a little
  }, [...setupStart(s), ...atBall.map(b => b[0]), ...(B ? B.belief.map(b => b[0]) : [])], [...SETUP_STEP, ...SIX, ...(B ? SIX : [])], { rounds: 25 });
  const tilt = (i: number) => (x: number[]) => steep([x[i], x[i + 1], x[i + 2]], [x[i + 3], x[i + 4], x[i + 5]], hand), fig = (f: (x: number[]) => number, z: ReturnType<typeof solve>, most: number, floor: number) => figure(f, z, z.q.length > Q + 6 ? [...SETUP_STEP, ...SIX, ...SIX] : [...SETUP_STEP, ...SIX], { unit: 'deg', most, why, floor });
  const base = solve(), address = fig(tilt(Q), base, 2.5, 0.3), out: ShaftPlane = { address, downswing: no(why), impact: no(why), downShift: no(why), impactShift: no(why), clubM: lengthOf(base.q, Q), downAtS: null };
  if (tilt(Q)(base.q) > 88) { const x = no('the shaft leans to the other side of the ball: check that right- or left-handed is set correctly'); return { address: x, downswing: x, impact: x, downShift: x, impactShift: x, clubM: NaN, downAtS: null }; }
  // At the hit the clubhead is back at the ball, so its depth is known again.
  const last = seen.filter(p => p.t <= o.hitS && p.t > o.hitS - 0.0095).at(-1);
  if (last) { const w = o.hitS - last.t, z = solve({ p: last, belief: [[0, 0.12], [0.8, 0.25], [-hand * 0.55, 0.3], [-0.05 - 40 * w, 0.03 + 12 * w], [0.02, 0.1], [0, 0.1]] }); out.impact = fig(tilt(Q + 6), z, 2.5, 0.3); out.impactShift = fig(x => tilt(Q + 6)(x) - tilt(Q)(x), z, 2.5, 0.3); }
  // Halfway down: frames with the shaft near 45 degrees above flat, read off at exactly 45.
  const down = seen.filter(p => p.t > o.topS + 0.02 && p.t < o.hitS - 0.02).map(p => { const z = solve({ p, belief: [[-0.4, 0.2], [1.05, 0.35], [-hand * 0.6, 0.35], [-0.8, 0.35], [1.6, 0.5], [-hand * 0.8, 0.5]] }); return { t: p.t, z, up: riseOf(z.q, Q + 6) / RAD, tilt: tilt(Q + 6)(z.q) }; }), cross = (n: number) => n > 0 && down[n].up <= 45 && down[n - 1].up > 45 && down[n].t - down[n - 1].t < 0.03; let i = down.length - 1; while (i > 0 && !cross(i)) i--; // the last time: near the top the shaft can hover around 45
  if (i > 0) { const near = down.filter(p => Math.abs(p.up - 45) < 15 && Math.abs(p.t - down[i].t) < 0.03), n = near.length, mu = near.reduce((t, p) => t + p.up, 0) / n, sxx = near.reduce((t, p) => t + (p.up - mu) ** 2, 0), slope = n > 3 && sxx > 60 ? near.reduce((t, p) => t + (p.up - mu) * p.tilt, 0) / sxx : 0, at = near.reduce((t, p) => t + p.tilt, 0) / n + slope * (45 - mu);
    const z = down[i].z, move = (m: Metric & { sd?: number }, v: number): Metric => m.value === null ? m : { ...m, value: v, low: v + m.low! - m.value, high: v + m.high! - m.value }; out.downswing = move(fig(tilt(Q + 6), z, 4, 0.5), at); out.downShift = move(fig(x => tilt(Q + 6)(x) - tilt(Q)(x), z, 4, 0.5), at - tilt(Q)(z.q)); const p = down[i - 1], q = down[i]; out.downAtS = p.t + (q.t - p.t) * (p.up - 45) / (p.up - q.up); }
  return out;
}
