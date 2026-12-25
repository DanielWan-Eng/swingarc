// Spin from the curve of the flight. Lift grows with spin, so a ball followed far enough shows how much it spins.
// Fits one flight (speed, launch, start, moment of the hit, spin, axis, wind, air) plus the camera's tilt and lens to every spot the ball was seen in.
// A spot that is not the ball is dropped. What is not known exactly (lens, air) is an unknown too, so it widens the ranges.
// Lens bending and streak ends can bow the track by a fraction of a pixel, which looks just like lift, so that bow is an unknown too.
// Works with any camera: the caller supplies `project`. What is believed beforehand goes in too, so a short flight simply returns it.
import { invert, leastSquares, median, spreadOf } from '../dtl/solve';
import { flightPath } from '../dtl/flightFit';
import { RHO, type Vec3 } from '../flight/fly';
import { spinRange } from './impact';
const RAD = Math.PI / 180;
/** 1 sd, share of spin: real shots with known height, spin worked back through the flight model (54 shots, three sources), missed by 12, 15 and 25% rms. More frames cannot beat this. */
export const LIFT_SD = 0.18;
/** x to the target, y up, z right, metres from the resting ball. `lean`: the camera points this much higher than thought, radians. */
export interface SpinView { project: (p: Vec3, lean: number) => { u: number; v: number }; leanSd: number; /** 1 sd of a smooth bow in the track that is not flight, px */ bowSdPx?: number;
  /** 1 sd, share of the lens length. 3% unless told otherwise, as in engine/dtl/setup.ts. 0 only for a calibrated camera */ lensSd?: number; /** the pixel project() gives for the middle of the lens: a wrong lens stretches the picture around it */ centre?: { u: number; v: number };
  /** where the camera stands, metres. Give it when its distance came from the size of the ball: a longer lens then also means a camera further back */ pos?: Vec3 }
export interface Spot { t: number; u: number; v: number; sdPx: number }
export interface FlightSpinInput { prior: { rpm: number; sdLog: number }; ballMph: number; ballSd?: number; launchDeg: number; launchSd?: number; impact?: { t: number; sd: number }; windTail?: number; windRight?: number; /** m/s, 1 sd. Indoors 0 */ windSd?: number; /** from airDensity() in air.ts, never guessed: left out, the air counts as unknown */ rho?: number; rhoSd?: number; liftSd?: number }
export interface FlightSpin { rpm: number; low: number; high: number; sdLog: number; axisDeg: number; axisSd: number; /** the flight narrowed the spin by at least 30% */ better: boolean; seenM: number; sidewaysM: number; /** 1 sd */ sidewaysSd: number; /** places in the list given that were not the ball */ dropped: number[]; from: 'flight'; assumptions: string[] }
/** Two separate looks at the same spin, weighed by how good each is. The flight one also carries the doubt in the lift model. */
export function joinSpin(prior: { rpm: number; sdLog: number }, flight: { rpm: number; sdLog: number }, liftSd = LIFT_SD) {
  const a = prior.sdLog ** -2, b = 1 / (flight.sdLog ** 2 + liftSd ** 2), sdLog = Math.sqrt(1 / (a + b)), rpm = Math.exp((a * Math.log(prior.rpm) + b * Math.log(flight.rpm)) / (a + b)); return { rpm, sdLog, ...spinRange(rpm, sdLog) };
}
/** 1 sd of air thickness. Unknown is left wide on purpose: how fast the ball slows shows the air better than a guess at sea level, which read mountain spin 16% low.
 *  Known still leaves room for the drag of this ball (assumed). */
const AIR_SD = { unknown: 0.2, known: 0.05 };
// unknowns: speed m/s, launch, start, hit time x100, ln spin, axis, tail wind, side wind, camera lean, bow across, bow down (px), air thickness, ln lens
const STEP = [1e-2, 1e-5, 1e-5, 1e-4, 1e-2, 1e-3, 1e-2, 1e-2, 1e-6, 1e-2, 1e-2, 1e-3, 1e-4];
const flight = (b: number[], until: number) => flightPath([b[0], b[1], b[2], 0, b[4], b[5], b[11], b[6], b[7]], Math.max(until, 1e-3));
const look = (view: SpinView, p: Vec3, b: number[]) => { const k = Math.exp(b[12]), c = view.centre ?? { u: 0, v: 0 }, m = view.project(view.pos ? p.map((x, j) => x - (k - 1) * view.pos![j]) as Vec3 : p, b[8]); return { u: c.u + k * (m.u - c.u), v: c.v + k * (m.v - c.v) }; };
const spots = (b: number[], t: number[], view: SpinView, t0: number, end: number) => { const at = flight(b, end - b[3] / 100); return t.map(x => { const p = look(view, at(Math.max(0, x - b[3] / 100)), b), w = (x - t0) / (end - t0), bow = 4 * w * (1 - w); return { u: p.u + b[9] * bow, v: p.v + b[10] * bow }; }); };
const start = (i: FlightSpinInput) => [i.ballMph * 0.44704, i.launchDeg * RAD, 0, 100 * (i.impact?.t ?? 0), Math.log(i.prior.rpm), 0, i.windTail ?? 0, i.windRight ?? 0, 0, 0, 0, i.rho ?? RHO, 0];
const loose = (i: FlightSpinInput, view: SpinView, spinSd: number) => [(i.ballSd ?? 15) * 0.44704, (i.launchSd ?? 8) * RAD, 6 * RAD, 100 * (i.impact?.sd ?? 0.004), spinSd, 12 * RAD, Math.max(1e-3, i.windSd ?? 0), Math.max(1e-3, i.windSd ?? 0), Math.max(1e-7, view.leanSd), view.bowSdPx ?? 0.5, view.bowSdPx ?? 0.5, Math.max(1e-4, i.rhoSd ?? (i.rho === undefined ? AIR_SD.unknown : AIR_SD.known)), Math.max(1e-6, view.lensSd ?? 0.03)];
export function fitFlightSpin(seen: Spot[], view: SpinView, i: FlightSpinInput): FlightSpin | null {
  const good = seen.map((_, k) => k).filter(k => { const s = seen[k]; return isFinite(s.t + s.u + s.v) && s.sdPx > 0; }), T = good.map(k => seen[k].t), t0 = Math.min(...T), end = Math.max(...T); if (good.length < 5 || !(end > t0)) return null;
  const q0 = start(i), SD = loose(i, view, 1.5), soft = (e: number) => Math.sign(e) * 2 * Math.sqrt(Math.log(1 + (e / 2) ** 2)); // almost no opinion on spin: the club estimate is joined afterwards. soft: a far-off spot stops pulling
  const miss = (b: number[], use: number[]) => b[0] < 5 || b[0] > 120 || b[4] < 4 || b[4] > 10 || b[11] < 0.5 ? [NaN] : spots(b, use.map(k => seen[k].t), view, t0, end).flatMap((p, n) => { const s = seen[use[n]]; return [(p.u - s.u) / s.sdPx, (p.v - s.v) / s.sdPx]; });
  const run = (q: number[], use: number[], rounds: number, robust = false) => leastSquares(b => [...miss(b, use).map(e => robust ? soft(e) : e), ...b.map((x, j) => (x - q0[j]) / SD[j])], q, STEP, { rounds });
  let use = good, s = run(q0, use, 15), n = 0; const far = (q: number[]) => { const r = miss(q, good); return good.map((_, k) => Math.hypot(r[2 * k], r[2 * k + 1]) / Math.SQRT2); };
  if (median(far(s.q)) > 3 || Math.max(...far(s.q)) > 2.7) s = run(s.q, good, 30, true); // something does not fit: look again without letting it pull
  for (; n < 4 && isFinite(s.cost); n++) { // drop spots beyond 3.7 usual spreads, fit the rest plainly, look again
    const e = far(s.q), usual = Math.min(3, Math.max(1, median(e) / 0.83)), keep = good.filter((_, k) => e[k] < 2.7 * usual), same = keep.length === use.length && keep.every((x, k) => x === use[k]);
    if (keep.length < 5 || keep.length < 0.6 * good.length) return null; if (n && same) break; use = keep; s = run(q0, use, 30); // from the start again: a fit bent by a wrong spot can stay stuck where it was
  }
  if (!isFinite(s.cost) || !isFinite(s.cov[4][4])) return null;
  const wide = Math.max(1, Math.sqrt(s.cost / (2 * use.length))), j = joinSpin(i.prior, { rpm: Math.exp(s.q[4]), sdLog: wide * Math.sqrt(s.cov[4][4]) }, i.liftSd), last = Math.max(...use.map(k => seen[k].t)), to = (q: number[]) => flight(q, last - q[3] / 100)(last - q[3] / 100), side = (q: number[]) => { const p = to(q); return p[2] * Math.cos(q[2]) - p[0] * Math.sin(q[2]); };
  return { ...j, axisDeg: s.q[5] / RAD, axisSd: wide * Math.sqrt(s.cov[5][5]) / RAD, better: j.sdLog < 0.7 * i.prior.sdLog, seenM: Math.hypot(...to(s.q)), sidewaysM: side(s.q), sidewaysSd: wide * spreadOf(side, s, STEP), dropped: seen.map((_, k) => k).filter(k => !use.includes(k)), from: 'flight',
    assumptions: ['spin is worked out from the curve of the flight, not measured', ...(i.rho === undefined ? ['weather not entered: air thickness counted as unknown'] : []), ...(view.lensSd === undefined ? ['lens length known to about 3%'] : [])] };
}
/** How far the ball must be followed before its flight says more about spin than the club estimate does. Worked out from the geometry, no noise drawn. */
export function spinKnownFrom(view: SpinView, i: { ballMph: number; launchDeg: number; spinRpm: number; priorSd: number; windSd: number; rhoSd?: number; fps?: number; sdPx?: number; liftSd?: number; maxS?: number }): { metres: number | null; table: { metres: number; sdLog: number }[] } {
  const f = { prior: { rpm: i.spinRpm, sdLog: i.priorSd }, ballMph: i.ballMph, launchDeg: i.launchDeg, windSd: i.windSd, rhoSd: i.rhoSd }, b = start(f), SD = loose(f, view, 1.5), fps = i.fps ?? 60, sd = i.sdPx ?? 0.4, table: { metres: number; sdLog: number }[] = [], T = Array.from({ length: 16 }, (_, k) => 0.1 * 1.255 ** k).filter(x => x <= (i.maxS ?? 3));
  for (const until of T) {
    const t = Array.from({ length: Math.floor(until * fps) }, (_, k) => (k + 1) / fps), J = STEP.map((h, j) => { const at = (d: number) => spots(b.map((x, m) => m === j ? x + d : x), t, view, t[0], until); const p = at(h), n = at(-h); return p.flatMap((x, k) => [(x.u - n[k].u) / (2 * h * sd), (x.v - n[k].v) / (2 * h * sd)]); });
    const C = invert(J.map((x, a) => J.map((y, c) => { let s = a === c ? SD[a] ** -2 : 0; for (let k = 0; k < x.length; k++) s += x[k] * y[k]; return s; }))); if (!C) continue;
    table.push({ metres: Math.hypot(...flight(b, until)(until)), sdLog: Math.hypot(Math.sqrt(C[4][4]), i.liftSd ?? LIFT_SD) });
  }
  return { metres: table.find(x => x.sdLog < i.priorSd)?.metres ?? null, table };
}
