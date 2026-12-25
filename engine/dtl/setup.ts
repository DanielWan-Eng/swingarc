// What we know about the phone behind the golfer, and how sure we are of it. Everything not known exactly (lens, tilt, aim)
// is an extra unknown in every fit, so its doubt reaches the final range instead of being hidden.
import { BALL_DIAMETER_M } from '../flight/fly';
import type { Metric } from '../analysis';
import type { Readout } from '../metrics/readout';
import { cameraAt, elevationOf, rayOf, type Camera } from './camera';
import { spreadOf, type Solved } from './solve';
export interface Setup {
  width: number; height: number; focalPx: number; focalSdFrac?: number;             // 3% when only the phone's usual lens is known
  rest: { u: number; v: number; diameterPx: number; diameterSdPx: number };         // resting ball, average width of its outline
  distanceM?: { m: number; sd: number };   // tape measure, lens to ball
  lensHeightM?: { m: number; sd: number }; // tape measure, ground to lens
  horizon?: { u: number; v: number; sdPx?: number }[];                              // one or two points on the true horizon
  target?: { u: number; distanceM?: number; sdPx?: number; v?: number };            // where the golfer is aiming, tapped in the picture
  aimDeg?: { deg: number; sd: number }; // which way the lens looks when no target is marked: 0 at the target, -90 face-on to a right-hander, 90 to a left-hander
  pitchDeg?: { deg: number; sd: number }; rollDeg?: { deg: number; sd: number };    // from the phone's tilt sensor, if there is one
  teeM?: number; readout?: Readout | 'unknown';
  sweep?: { axis: 'x' | 'y'; dir: 1 | -1 }; // which way the picture is read out, when that is known but not how long it takes
}
const RAD = Math.PI / 180, real = (...x: (number | undefined)[]) => x.every(n => n === undefined || Number.isFinite(n)), wide = (sd: number | undefined) => sd === undefined || Number.isFinite(sd) && sd > 0;
/** The same setup without facts that are not real numbers, so one bad tap or an empty list counts as "not given". */
export function cleanSetup(s: Setup): Setup {
  const h = s.horizon?.filter(p => real(p.u, p.v) && wide(p.sdPx)), ok = <T extends { sd: number }>(x: T | undefined) => x && real(...Object.values(x) as number[]) && x.sd > 0 ? x : undefined;
  return { ...s, horizon: h?.length ? h : undefined, target: s.target && real(s.target.u, s.target.v, s.target.distanceM) && wide(s.target.sdPx) ? s.target : undefined, distanceM: ok(s.distanceM), lensHeightM: ok(s.lensHeightM), aimDeg: ok(s.aimDeg), pitchDeg: ok(s.pitchDeg), rollDeg: ok(s.rollDeg) };
}
/** Spots that can be used: a place, a time and a real spread. */
export const cleanSpots = <T extends { t: number; u: number; v: number; sdPx?: number }>(all: T[]): T[] => all.filter(p => Number.isFinite(p.t) && Number.isFinite(p.u) && Number.isFinite(p.v) && wide(p.sdPx));
export const cleanHit = (h?: { t: number; sd: number }) => h && Number.isFinite(h.t) && Number.isFinite(h.sd) && h.sd > 0 ? h : undefined;
export const SETUP_STEP = [1e-5, 1e-5, 1e-6, 1e-6, 1e-6, 1e-6, 1e-6]; // lens, distance, yaw, pitch, roll, sweep across, sweep down (seconds x 100)
export const SETUP_N = SETUP_STEP.length;
/** Starting values. The first guess at tilt comes from whatever was measured, best source first. */
export function setupStart(s: Setup): number[] {
  const D = depth(s, 1), f = s.focalPx, h = s.horizon?.[0], down = (s.rest.v - s.height / 2) / f, roll = (s.rollDeg?.deg ?? 0) * RAD;
  const pitch = s.pitchDeg ? s.pitchDeg.deg * RAD : h ? Math.atan((h.v - s.height / 2) / f) : Math.asin(Math.min(0.9, ((s.lensHeightM?.m ?? 1) - 0.02) / (D * Math.hypot(1, down)))) * -1 + Math.atan(down);
  const q = [0, 0, (s.aimDeg?.deg ?? 0) * RAD, pitch, roll, 0, 0]; if (s.target) q[2] = -Math.atan((s.target.u - s.width / 2) / f); return q;
}
const depth = (s: Setup, k: number) => { const f = s.focalPx * k, a = Math.hypot(s.rest.u - s.width / 2, s.rest.v - s.height / 2) / f; return f * BALL_DIAMETER_M / s.rest.diameterPx * (1 + a * a) ** 0.25; }; // the last part undoes the stretch of a ball away from the middle
export function setupCamera(s: Setup, q: number[]): Camera {
  const k = Math.exp(q[0]); return cameraAt({ f: s.focalPx * k, cx: s.width / 2, cy: s.height / 2, yaw: q[2], pitch: q[3], roll: q[4], D: depth(s, k) * Math.exp(q[1]), u0: s.rest.u, v0: s.rest.v });
}
/** How far each measured fact about the phone is missed, in spreads. */
export function setupResiduals(s: Setup, q: number[], c: Camera): number[] {
  const r = [q[0] / (s.focalSdFrac ?? 0.03), q[1] / Math.max(1e-4, s.rest.diameterSdPx / s.rest.diameterPx), (q[4] - (s.rollDeg?.deg ?? 0) * RAD) / ((s.rollDeg?.sd ?? 1.5) * RAD)], lens = c.pos[1] + BALL_DIAMETER_M / 2 + (s.teeM ?? 0);
  if (s.distanceM) r.push((Math.hypot(...c.pos) - s.distanceM.m) / s.distanceM.sd);
  if (s.lensHeightM) r.push((lens - s.lensHeightM.m) / Math.hypot(s.lensHeightM.sd, s.teeM === undefined ? 0.02 : 0.005)); // a tee of unknown height adds 2 cm
  if (s.pitchDeg) r.push((q[3] / RAD - s.pitchDeg.deg) / s.pitchDeg.sd); else r.push((lens - 1.1) / 0.6); // phones stand 0 to 2.3 m high: only stops nonsense
  for (const h of s.horizon ?? []) r.push(elevationOf(c, h.u, h.v) * c.f / (h.sdPx ?? 4));
  if (s.target) { const T = s.target.distanceM ?? 150, v = s.target.v ?? s.horizon?.[0]?.v ?? s.height / 2 + Math.tan(q[3]) * c.f, a = rayOf(c, s.target.u, v), want = Math.atan2(-c.pos[2], T - c.pos[0]), side = Math.abs(c.pos[2]) / T * (s.target.distanceM ? 0.1 : 0.4); r.push((Math.atan2(a[2], a[0]) - want) / Math.hypot((s.target.sdPx ?? 4) / c.f, side)); }
  else if (s.aimDeg) r.push((q[2] / RAD - s.aimDeg.deg) / s.aimDeg.sd);
  else r.push(q[2] / 1e-4); // no target: angles are kept from the lens axis and never shown as "to the target"
  // Picture sweep. Known time: used as it is. Known direction only: a phone at 240 fps takes 1 to 4.2 ms. Nothing known: either way round.
  const R = s.readout === undefined || s.readout === 'unknown' ? null : s.readout, w = (n: number, a: 'x' | 'y') => R ? (q[n] - (R.axis === a ? 100 * R.seconds * R.dir : 0)) / 0.01 : s.sweep ? s.sweep.axis === a ? (q[n] - 0.28 * s.sweep.dir) / 0.09 : q[n] / 0.001 : q[n] / (s.readout === 'unknown' || a === 'y' ? 0.28 : 0.001);
  r.push(w(5, 'x'), w(6, 'y')); return r;
}
export const sweepDelay = (s: Setup, q: number[], u: number, v: number) => (q[5] * (u - s.rest.u) / s.width + q[6] * (v - s.rest.v) / s.height) / 100; // counted from the resting ball's own row
/** A figure with its 95% range, or empty with the reason when the spread is wider than is useful. */
export function figure(f: (q: number[]) => number, fit: Solved, step: number[], o: { unit: string; most: number; /** spreads up to this are still shown, but only as an estimate */ rough?: number; why: string; label?: Metric['label']; floor?: number; assumptions?: string[]; frames?: number }): Metric & { sd?: number } {
  const value = f(fit.q), sd = Math.hypot(spreadOf(f, fit, step), o.floor ?? 0), label: Metric['label'] = sd > o.most ? 'estimated' : o.label ?? 'measured';
  if (!isFinite(value) || !(sd <= (o.rough ?? o.most))) return missing(o.unit, o.why, o.label);
  return { value, unit: o.unit, label, low: value - 1.96 * sd, high: value + 1.96 * sd, sd, confidence: Math.round(100 * Math.max(0, 1 - sd / (o.rough ?? o.most)) * Math.min(1, (o.frames ?? 8) / 8)) / 100, ...(o.assumptions?.length && { assumptions: o.assumptions }) };
}
export const missing = (unit: string, reason: string, label: Metric['label'] = 'measured'): Metric => ({ value: null, unit, label, low: null, high: null, confidence: null, reason });
