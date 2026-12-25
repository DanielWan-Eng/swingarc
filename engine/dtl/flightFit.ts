// Ball flight seen from behind: one real 3D flight (gravity, drag, lift, wind) fitted to every frame the ball is seen in.
// Speed comes from how quickly the ball rises toward the horizon and shrinks. Start direction and curve come almost straight from the picture.
import { makeAccel, type Vec3 } from '../flight/fly';
import type { Metric } from '../analysis';
import { ballSizePx, project } from './camera';
import { cleanHit, cleanSetup, cleanSpots, figure, missing, SETUP_N, SETUP_STEP, setupCamera, setupResiduals, setupStart, sweepDelay, type Setup } from './setup';
import { leastSquares, median, spreadOf, type Solved } from './solve';
export interface SeenBall { t: number; u: number; v: number; sdPx?: number; diameterPx?: number; diameterSdPx?: number; /** doubt all spots share after the phone's own movement was taken out, px. Missing: the phone may have moved. */ steadyPx?: number }
export interface FlightPriors { spinRpm: number; spinTypedIn?: boolean; impact?: { t: number; sd: number }; windTail?: number; windRight?: number; windSd?: number; rho?: number; /** error all spots share, px */ leanPx?: number }
const RAD = Math.PI / 180;
// Flight unknowns: speed, launch, start, impact time (x100), log spin, axis tilt, air thickness, wind along, wind across, size lean (px), middle lean u, v (px)
export const FLIGHT_STEP = [1e-3, 1e-6, 1e-6, 1e-6, 1e-4, 1e-4, 1e-4, 1e-3, 1e-3, 1e-3, 1e-3, 1e-3], FLIGHT_N = FLIGHT_STEP.length;
export const unsteady = (seen: SeenBall[]) => seen.some(p => p.steadyPx === undefined);
/** A few pictures whose movement could not be found are left out rather than putting all the others in doubt. */
const mostlySteady = (all: SeenBall[]) => { const ok = all.filter(p => p.steadyPx !== undefined); return ok.length >= 0.8 * all.length ? ok : all; };
// A phone in the hand turns slowly by up to about half a degree, which looks just like flight. For spots not known to be steadied this
// turning is added to the error every spot has, as something neighbouring pictures share. SWAY: swings per second and how strong each is,
// close together from very slow to a tremble, because a gap between them would count a perfectly normal hand as impossible.
const SWAY = Array.from({ length: 22 }, (_, i) => { const f = 0.25 * 1.22 ** i; return [f, 1 / (1 + (f / 1.5) ** 1.5)]; }), ALL = Math.hypot(...SWAY.map(x => x[1])), HAND = 0.45 * RAD, LOOSE_PX = 0.5;
interface Shared { /** misses in px made independent of each other, in spreads */ plain: (e: number[]) => number[]; /** what is left of each miss once the turning is taken out, in spreads */ own: (e: number[]) => number[] }
const shares = new WeakMap<SeenBall[], Shared>();
function shared(seen: SeenBall[], hit: number, f: number): Shared {
  const old = shares.get(seen); if (old) return old; const n = seen.length, sd = seen.map(p => Math.hypot(p.sdPx ?? 0.4, LOOSE_PX)), L = seen.map(() => new Float64Array(n));
  const W = seen.map(p => SWAY.flatMap(([z, k]) => { const w = 2 * Math.PI * z * (p.t - hit), g = k / ALL * HAND * f; return [g * Math.sin(w), g * (1 - Math.cos(w))]; })), turn = (i: number, j: number) => { let t = 0; for (let k = 0; k < W[i].length; k++) t += W[i][k] * W[j][k]; return t; }; // zero at the hit, where the resting ball was measured
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let x = turn(i, j) + (i === j ? sd[i] ** 2 : 0); for (let k = 0; k < j; k++) x -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(1e-9, x)) : x / L[j][j]; }
  const plain = (e: number[]) => { const y = new Array<number>(n); for (let i = 0; i < n; i++) { let x = e[i]; for (let k = 0; k < i; k++) x -= L[i][k] * y[k]; y[i] = x / L[i][i]; } return y; };
  const own = (e: number[]) => { const y = plain(e); for (let i = n - 1; i >= 0; i--) { let x = y[i]; for (let k = i + 1; k < n; k++) x -= L[k][i] * y[k]; y[i] = x / L[i][i]; } return y.map((x, i) => x * sd[i]); };
  const out = { plain, own }; shares.set(seen, out); return out;
}
/** Position t seconds after impact, for one set of flight unknowns, good up to `until`. */
export function flightPath(b: number[], until: number): (t: number) => Vec3 {
  const [s, la, st, , ls, ax, k, wt, wr] = b, acc = makeAccel({ spinRpm: Math.exp(ls), startDeg: st / RAD, axisDeg: ax / RAD, windTail: wt, windRight: wr, rho: k }), n = Math.max(2, Math.ceil(until / 0.02)), h = Math.max(until, 1e-3) / n;
  let p: Vec3 = [0, 0, 0], u: Vec3 = [s * Math.cos(la) * Math.cos(st), s * Math.sin(la), s * Math.cos(la) * Math.sin(st)]; const P = [p], U = [u], A = [acc(u, 0)];
  for (let i = 0; i < n; i++) { // half-step method: the error over a second of flight is under a millimetre
    const a = A[i], m = u.map((x, j) => x + h / 2 * a[j]) as Vec3, am = acc(m, (i + 0.5) * h); p = p.map((x, j) => x + h * u[j] + h * h / 2 * am[j]) as Vec3; u = u.map((x, j) => x + h * am[j]) as Vec3; P.push(p); U.push(u); A.push(acc(u, (i + 1) * h));
  }
  return t => { const i = Math.min(n - 1, Math.max(0, Math.floor(t / h))), x = t - i * h, e = x / h; return [0, 1, 2].map(j => P[i][j] + x * U[i][j] + x * x * (A[i][j] / 2 + (A[i + 1][j] - A[i][j]) * e / 6)) as Vec3; };
}
export function flightResiduals(s: Setup, q: number[], b: number[], seen: SeenBall[], tRef: number, cam = setupCamera(s, q), own = false): number[] {
  const last = Math.max(...seen.map(p => p.t)) - tRef - b[3] / 100, at = flightPath(b, last + 0.006), r: number[] = [], du: number[] = [], dv: number[] = [], sizes: number[] = [];
  for (const p of seen) {
    const x = at(p.t - tRef - b[3] / 100 + sweepDelay(s, q, p.u, p.v)), m = project(cam, x), d = ballSizePx(cam, x), k = (d + 4) / 8; du.push(m.u + k * b[10] - p.u); dv.push(m.v + k * b[11] - p.v); // k: a ball with one side lost against the sky is off by a share of its size
    if (p.diameterPx) sizes.push((d + k * b[9] - p.diameterPx) / (p.diameterSdPx ?? 0.4));
  }
  const S = unsteady(seen) ? shared(seen, tRef + b[3] / 100, cam.f) : null, g = (e: number[]) => S ? own ? S.own(e) : S.plain(e) : e.map((x, i) => x / (seen[i].sdPx ?? 0.4)), U = g(du), V = g(dv); U.forEach((x, i) => r.push(x, V[i])); return own ? r : [...r, ...sizes];
}
/** How far each spot is from the flight, in its own spreads. */
export function spotMisses(s: Setup, q: number[], b: number[], seen: SeenBall[], tRef: number): number[] { const r = flightResiduals(s, q, b, seen, tRef, setupCamera(s, q), true); return seen.map((_, i) => Math.hypot(r[2 * i], r[2 * i + 1]) / Math.SQRT2); }
/** What is believed about the shot before looking: wide, and only there to stop nonsense. */
export function flightBeliefs(b: number[], o: FlightPriors, tRef: number): number[] {
  const w = o.windSd ?? 2.5; return [(b[0] - 55) / 40, (b[1] / RAD - 15) / 25, (b[2] / RAD) / 20, (b[4] - Math.log(o.spinRpm)) / (o.spinTypedIn ? 0.05 : 0.35), b[5] / RAD / 15, (b[6] - (o.rho ?? 1.2)) / 0.09, (b[7] - (o.windTail ?? 0)) / w, (b[8] - (o.windRight ?? 0)) / (o.windSd ?? 3.5), b[9] / Math.max(0.3, o.leanPx ?? 0), b[10] / (o.leanPx ?? 0.2), b[11] / (o.leanPx ?? 0.2), ...(o.impact ? [(b[3] / 100 + tRef - o.impact.t) / o.impact.sd] : [])];
}
export interface BehindFlight {
  ballSpeed: Metric; launchAngle: Metric; startDirection: Metric; curve: Metric; spinAxis: Metric; spin: Metric;
  impactTimeS: number; impactSdS: number; used: number; rejected: number[]; scatter: number; seenToM: number; solved: Solved; tRef: number; step: number[];
  predict: (t: number) => { u: number; v: number; d: number; sdPx: number } | null; position: (t: number) => Vec3;
}
/** First guess, tried from many starting speeds, launches and directions so a few wrong spots cannot lead it astray. */
export function firstGuess(s: Setup, seen: SeenBall[], o: FlightPriors, tRef: number): number[] {
  const q = setupStart(s), cam = setupCamera(s, q); let best = Infinity, out = [55, 0.2, 0, 0, Math.log(o.spinRpm), 0, o.rho ?? 1.2, 0, 0, 0, 0, 0]; const from = o.impact ? [o.impact.t - tRef] : [0, -0.004, -0.008, -0.013, -0.02, -0.03];
  const few = seen.length > 14 ? seen.filter((_, i) => i % Math.ceil(seen.length / 14) === 0) : seen, far = seen.reduce((a, p) => p.t > a.t ? p : a), n = 1.5;
  for (const t0 of from) for (let v = 20; v < 92; v *= 1.12) {
    // a chosen speed and the last seen spot fix the launch and start direction
    const T = far.t - tRef - t0; if (T <= 0) continue; let la = 0.2, st = 0; for (let k = 0; k < 4; k++) { const e = (a: number, b: number) => { const m = project(cam, flightPath([v, a, b, 0, out[4], 0, out[6], 0, 0], T)(T)); return [m.u - far.u, m.v - far.v]; }, z = e(la, st), a = e(la + 1e-3, st), b = e(la, st + 1e-3), A = (a[0] - z[0]) * 1e3, B = (b[0] - z[0]) * 1e3, C = (a[1] - z[1]) * 1e3, E = (b[1] - z[1]) * 1e3, d = A * E - B * C; la -= (E * z[0] - B * z[1]) / d; st -= (A * z[1] - C * z[0]) / d; la = Math.min(1.2, Math.max(-0.3, la)); st = Math.min(0.8, Math.max(-0.8, st)); }
    const at = flightPath([v, la, st, 0, out[4], 0, out[6], 0, 0], T); let c = 0; for (const p of few) { const m = project(cam, at(p.t - tRef - t0)); c += m.z > 0.3 ? Math.min(50, Math.hypot(m.u - p.u, m.v - p.v)) ** n : 400; }
    if (c < best) { best = c; out = [v, la, st, 100 * t0, ...out.slice(4)]; }
  }
  return out;
}
const LOW = 'the ball stayed close to the ground and may have bounced or rolled while it was followed';
export function fitBehindFlight(setup: Setup, seen: SeenBall[], given: FlightPriors): BehindFlight | null {
  const s = cleanSetup(setup), o = { ...given, impact: cleanHit(given.impact) }, from = new Map<SeenBall, SeenBall>(), all = mostlySteady(cleanSpots(seen)).map(p => { const c = p.diameterPx === undefined || p.diameterPx > 0 && (p.diameterSdPx === undefined || p.diameterSdPx > 0) ? p : { ...p, diameterPx: undefined }; from.set(c, p); return c; }); // a bad width only costs the width
  const done = (F: BehindFlight | null, use: SeenBall[]) => { if (F) { const kept = new Set(use.filter((_, i) => !F.rejected.includes(i)).map(p => from.get(p)!)); F.rejected = seen.map((_, i) => i).filter(i => !kept.has(seen[i])); } return F; };
  let use = all, F = fitOnce(s, use, o);
  // The fit is one free flight. With little upward pace the ball is back on the ground soon, and what it does after that is no flight.
  for (let n = 0; F && n < 4; n++) {
    const i = SETUP_N, q = F.solved.q, rise = (x: number[]) => x[i] * Math.sin(x[i + 1]), down = F.impactTimeS + 0.9 * 2 / 9.81 * (rise(q) - 2 * spreadOf(rise, F.solved, F.step)), late = use.filter(p => p.t < down); if (late.length === use.length) break;
    const G = n < 3 && late.length >= 5 ? fitOnce(s, late, o) : null; if (!G) { const no = (m: Metric): Metric => m.value === null ? m : missing(m.unit, LOW, m.label === 'calculated' ? 'calculated' : 'measured'); return done({ ...F, ballSpeed: no(F.ballSpeed), launchAngle: no(F.launchAngle), startDirection: no(F.startDirection), curve: no(F.curve), spinAxis: no(F.spinAxis), impactSdS: Infinity }, use); }
    use = late; F = G;
  }
  return done(F, use);
}
function fitOnce(s: Setup, all: SeenBall[], given: FlightPriors): BehindFlight | null {
  if (all.length < 5) return null; const o = { ...given, leanPx: Math.hypot(Math.max(0.2, 0.6 * median(all.map(p => p.sdPx ?? 0.4))), median(all.map(p => p.steadyPx ?? 0))) }; // poorly seen spots are mostly off to the same side
  const tRef = Math.min(...all.map(p => p.t)), loose = unsteady(all), step = [...SETUP_STEP, ...FLIGHT_STEP], Q = SETUP_N; let use = all.map((_, i) => i), q = [...setupStart(s), ...firstGuess(s, all, o, tRef)], wide = 1, fit: Solved | null = null;
  const soft = (e: number) => Math.sign(e) * 2 * Math.sqrt(Math.log(1 + (e / 2) ** 2)); // a far-off spot stops pulling
  const run = (from: number[], rounds: number, robust = false, P = use.map(i => all[i])) => leastSquares(x => { const a = x.slice(0, Q), b = x.slice(Q); if (b[0] < 5 || b[0] > 130 || Math.abs(b[2]) > 1.2) return [NaN]; const c = setupCamera(s, a); return [...flightResiduals(s, a, b, P, tRef, c).map(e => robust ? soft(e / wide) : e / wide), ...setupResiduals(s, a, c), ...flightBeliefs(b, o, tRef)]; }, from, step, { rounds });
  const missOf = (x: number[]) => spotMisses(s, x.slice(0, Q), x.slice(Q), all, tRef);
  fit = run(q, 40, true); if (!isFinite(fit.cost)) return null; q = fit.q;
  for (let k = 0; k < 4; k++) { // drop spots beyond 3.7 usual spreads, fit the rest plainly, look again
    const e = missOf(q), usual = Math.min(3, Math.max(1, median(e) / 0.83)), keep = all.map((_, i) => i).filter(i => e[i] < 2.7 * usual), same = keep.length === use.length && keep.every((x, i) => x === use[i]);
    if (keep.length < 5) return null; if (k && same) break; use = keep; fit = run(q, 15); q = fit.q;
  }
  const used = missOf(q), dof = Math.max(1, use.length - 3), chi = Math.sqrt(use.reduce((t, i) => t + used[i] ** 2, 0) / dof), joint = loose ? Math.sqrt(flightResiduals(s, q.slice(0, Q), q.slice(Q), use.map(i => ({ ...all[i], diameterPx: undefined })), tRef).reduce((t, e) => t + e * e, 0) / Math.max(1, 2 * use.length - 6)) : 0, spread = Math.max(chi, joint); if (spread > 1.05) { wide = spread; fit = run(q, 12); q = fit.q; } // more scatter than expected widens every range
  const B = q.slice(Q), cam = setupCamera(s, q.slice(0, Q)), t0 = tRef + B[3] / 100, lastT = Math.max(...use.map(i => all[i].t)) - t0, path = flightPath(B, lastT + 0.25), seenTo = path(lastT), F = fit!, frames = use.length;
  if (frames < 5) return null;
  const J = (n: number) => (x: number[]) => x[Q + n], tee = `${loose ? 'the phone may have moved in the hand and ' : ''}the ball was followed for only ${Math.hypot(...seenTo).toFixed(0)} m`, fig = (f: (x: number[]) => number, m: Parameters<typeof figure>[3]) => figure(f, F, step, { frames, ...m });
  const bend = (x: number[]) => { const b = x.slice(Q), p = flightPath(b, lastT)(lastT); return -p[0] * Math.sin(b[2]) + p[2] * Math.cos(b[2]); }; // sideways from the line it started on
  const level = !s.horizon?.length && !s.lensHeightM && !s.pitchDeg;
  return {
    ballSpeed: fig(J(0), { unit: 'm/s', most: 0.05 * B[0], rough: 0.13 * B[0], why: `${tee}, not enough to judge its speed from behind` }),
    launchAngle: fig(x => x[Q + 1] / RAD, { unit: 'deg', most: 1.5, rough: level ? 1.5 : 3, why: level ? 'the tilt of the phone is not known: mark the horizon, or enter the lens height' : tee }),
    startDirection: s.target ? fig(x => x[Q + 2] / RAD, { unit: 'deg', most: 1.5, why: tee }) : missing('deg', 'mark the target in the picture'),
    curve: fig(bend, { unit: 'm', most: 0.6, why: tee }),
    spinAxis: fig(x => x[Q + 5] / RAD, { unit: 'deg', most: 6, label: 'calculated', why: `${tee}, too short to separate curve from wind`, assumptions: ['side wind under about 5 m/s'] }),
    spin: missing('rpm', 'from behind, spin changes the visible flight less than wind and air do', 'calculated'), // tried on made-up shots: off by up to 50%, so it is not shown
    impactTimeS: t0, impactSdS: Math.sqrt(F.cov[Q + 3][Q + 3]) / 100, used: frames, rejected: all.map((_, i) => i).filter(i => !use.includes(i)), scatter: chi, seenToM: Math.hypot(...seenTo), solved: F, tRef, step,
    position: t => path(t - t0),
    predict: t => { const h = t - t0; if (h < 0 || h > lastT + 0.25) return null; const x = path(h), m = project(cam, x); if (m.z < 0.2) return null; const at = (k: 'u' | 'v') => (y: number[]) => project(setupCamera(s, y.slice(0, Q)), flightPath(y.slice(Q), h + 0.02)(h - (y[Q + 3] - B[3]) / 100))[k]; return { u: m.u, v: m.v, d: ballSizePx(cam, x), sdPx: Math.hypot(sp(at('u')), sp(at('v'))) }; function sp(f: (y: number[]) => number) { const g = step.map((e, j) => { const a = [...q], b = [...q]; a[j] += e; b[j] -= e; return (f(a) - f(b)) / 2 / e; }); return Math.sqrt(Math.max(0, g.reduce((t, x, i) => t + x * g.reduce((w, y, j) => w + y * F.cov[i][j], 0), 0))); } },
  };
}
