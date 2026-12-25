// Ball speed when it is already known where the ball sat and when it left: size it exactly, then follow it out.
import { findShortFlight } from '../ball/findFlight';
import { measureRestingBall } from '../calibrate/circle';
import { ROLL_SD } from '../calibrate/camera';
import { BALL_DIAMETER_M } from '../flight/fly';
import type { Readout } from '../metrics/readout';
import type { LaunchResult } from './measureLaunch';
export interface Cut { frames: Float32Array[]; times: number[]; W: number; H: number; x0: number; y0: number }
export interface FromRest {
  before: Cut; /** a small piece around the ball, while it lay still */ after: Cut; /** the same piece once it has gone, club out of the way */
  flight: Cut; /** a wide piece from about 8 pictures before the hit to 10 after */ restFrame: number; /** which of those shows it at rest */
  start: { x: number; y: number; d: number }; width: number; height: number; focalPx: number; spinRpm: number; readout?: Readout | 'unknown'; rollSdDeg?: number; startPriorSdDeg?: number;
}
/** The resting ball to a small part of a pixel, from a rough place and size. */
export function sizeBall(i: Pick<FromRest, 'before' | 'after' | 'start'>) {
  const { before: b, start } = i, all = [0.9, 1.1, 1.3].map(q => measureRestingBall(b.frames, b.W, b.H, { x: start.x - b.x0, y: start.y - b.y0, r: q * start.d / 2 }, i.after.frames)).filter(q => q !== null).filter(q => Math.hypot(q.x + b.x0 - start.x, q.y + b.y0 - start.y) < 0.7 * start.d);
  if (!all.length) return null; const best = all.reduce((p, q) => q.rmsPx < p.rmsPx ? q : p), near = all.filter(q => q.rmsPx < 1.5 * best.rmsPx + 0.05); // equally clean outlines that disagree widen the error
  return { x: best.x + b.x0, y: best.y + b.y0, d: 2 * best.r, sd: Math.max(best.sdDiameterPx, ...near.map(q => Math.abs(q.r - best.r))) };
}
export function launchFromRest(i: FromRest): LaunchResult {
  const rest = sizeBall(i); if (!rest) return { ok: false, reason: 'the resting ball is not clear enough to set the scale', found: null, rest: null, looks: [] };
  const f = i.flight, g = findShortFlight({ frames: f.frames.map((g, k) => ({ t: f.times[k], g })), W: f.W, H: f.H, x0: f.x0, y0: f.y0, restFrame: i.restFrame, rest: { u: rest.x, v: rest.y, diameterPx: rest.d, diameterSdPx: rest.sd }, camera: { focalPx: i.focalPx, cx: i.width / 2, cy: i.height / 2, width: i.width, height: i.height, spinRpm: i.spinRpm, readout: i.readout, startPriorSdDeg: i.startPriorSdDeg ?? 11 } });
  const looks = g.looks.map(l => ({ ...l, i: l.frame })); let r = g.result; if (!r.ok) return { ...r, found: null, rest, looks };
  const F = r.fit, roll = i.rollSdDeg ?? ROLL_SD, grow = (x: number, s: number) => F.launchDeg + s * Math.hypot(x - F.launchDeg, 1.96 * roll); // a leaning phone tips the launch angle by just as much
  r = { ...r, fit: { ...F, launchSdDeg: Math.hypot(F.launchSdDeg, roll), launchLow: grow(F.launchLow, -1), launchHigh: grow(F.launchHigh, 1) } };
  return { ...r, found: null, rest, looks };
}
/** Two answers for one shot, from two ways of looking. They share the pictures, so agreeing does not narrow the range; disagreeing widens it.
 *  `a` is the closer look that starts from the resting ball. A slow ball stays whole and bright, so if `a` sized the ball but did not see it leave, a slow answer from `b` followed something else. */
export function settle(a: LaunchResult | null, b: LaunchResult | null, fps?: number): LaunchResult | null {
  if (a && !a.ok && a.rest && b?.ok && fps && b.fit.speedMps / fps < 2 * BALL_DIAMETER_M) return a;
  if (!a?.ok || !b?.ok) return a?.ok ? a : b?.ok ? b : a ?? b;
  const [p, q] = a.fit.speedSd <= b.fit.speedSd ? [a, b] : [b, a], gap = Math.abs(p.fit.speedMps - q.fit.speedMps), far = gap > 1.96 * Math.hypot(p.fit.speedSd, q.fit.speedSd) || Math.abs(p.fit.launchDeg - q.fit.launchDeg) > 1.96 * Math.hypot(p.fit.launchSdDeg, q.fit.launchSdDeg);
  if (!far) return p; const f = p.fit, g = q.fit;
  return { ...p, fit: { ...f, speedSd: Math.hypot(f.speedSd, gap / 1.96), launchSdDeg: Math.hypot(f.launchSdDeg, (f.launchDeg - g.launchDeg) / 1.96), low: Math.min(f.low, g.low), high: Math.max(f.high, g.high), launchLow: Math.min(f.launchLow, g.launchLow), launchHigh: Math.max(f.launchHigh, g.launchHigh) } };
}
