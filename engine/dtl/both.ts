// One shot filmed by two phones, one face-on and one behind the golfer: a single flight and a single clubhead path fitted to both.
// Each phone keeps its own lens, tilt, place and clock. The clocks are tied together only at the hit, which each clip finds for itself.
// Face-on sees speed well and direction badly, from behind it is the other way round, so together they fill each other's gaps.
import type { Metric } from '../analysis';
import { project } from './camera';
import { CLUB_N, CLUB_STEP, attackOf, clubAt, clubBeliefs, clubResiduals, fitBehindClub, pathOf, speedOf, usualArc, type SeenHead } from './clubFit';
import { fitBehindFlight, FLIGHT_N, FLIGHT_STEP, flightBeliefs, flightPath, flightResiduals, spotMisses, type FlightPriors, type SeenBall } from './flightFit';
import { cleanHit, cleanSetup, cleanSpots, figure, missing, SETUP_N, SETUP_STEP, setupCamera, setupResiduals, setupStart, sweepDelay, type Setup } from './setup';
import { leastSquares, median, spreadOf } from './solve';
import type { Club } from '../quality/clubs';
const RAD = Math.PI / 180, Q = SETUP_N, soft = (e: number) => Math.sign(e) * 2 * Math.sqrt(Math.log(1 + (e / 2) ** 2));
export interface FlightClip { setup: Setup; seen: SeenBall[]; impact?: { t: number; sd: number } }
export type BothFlight = { ok: true; ballSpeed: Metric; launchAngle: Metric; startDirection: Metric; curve: Metric; spinAxis: Metric; impactBehindS: number; impactFaceS: number; usedBehind: number; usedFace: number; scatter: { behind: number; face: number } } | { ok: false; reason: string };
/** Face-on setups need `aimDeg` (-90 for a right-hander, 90 for a left-hander, sd about 4) unless the phone's direction is known better. */
export function fitBothFlight(behind: FlightClip, face: FlightClip, o: Omit<FlightPriors, 'impact'>): BothFlight {
  const no = (reason: string): BothFlight => ({ ok: false, reason });
  behind = { setup: cleanSetup(behind.setup), seen: cleanSpots(behind.seen), impact: cleanHit(behind.impact) }; face = { setup: cleanSetup(face.setup), seen: cleanSpots(face.seen), impact: cleanHit(face.impact) };
  if (face.seen.length < 4) return no('the ball was not followed long enough in the face-on clip');
  const one = fitBehindFlight(behind.setup, behind.seen, { ...o, impact: behind.impact }); if (!one) return no('the ball was not followed long enough in the clip from behind'); if (!isFinite(one.impactSdS)) return no(one.ballSpeed.reason ?? 'the ball could not be followed in the clip from behind');
  const S = face.setup, tF = Math.min(...face.seen.map(p => p.t)), near = behind.seen.filter((_, i) => !one.rejected.includes(i)), N = Q + FLIGHT_N, M = N + Q, step = [...SETUP_STEP, ...FLIGHT_STEP, ...SETUP_STEP, 1e-4, 1e-3, 1e-3, 1e-3];
  let use = face.seen, wideF = 1; const wideB = Math.max(1, one.scatter);
  /** The shared flight as the face-on clip sees it: same ball, its own clock and its own small tracking leans. */
  const seenBy = (x: number[]) => { const b = x.slice(Q, N); b[3] = x[M]; b[9] = x[M + 1]; b[10] = x[M + 2]; b[11] = x[M + 3]; return b; };
  const faceRes = (x: number[], P: SeenBall[], robust = false) => { const a = x.slice(N, M), c = setupCamera(S, a); return [...flightResiduals(S, a, seenBy(x), P, tF, c).map(e => robust ? soft(e / wideF) : e / wideF), ...setupResiduals(S, a, c), x[M + 1] / 0.3, x[M + 2] / 0.2, x[M + 3] / 0.2, ...(face.impact ? [(x[M] / 100 + tF - face.impact.t) / face.impact.sd] : [])]; };
  const behindRes = (x: number[]) => { const a = x.slice(0, Q), c = setupCamera(behind.setup, a); return [...flightResiduals(behind.setup, a, x.slice(Q, N), near, one.tRef, c).map(e => e / wideB), ...setupResiduals(behind.setup, a, c)]; };
  const fair = (x: number[]) => x[Q] > 5 && x[Q] < 130 && Math.abs(x[Q + 2]) < 1.2, beliefs = (x: number[], hit = true) => flightBeliefs(x.slice(Q, N), { ...o, impact: hit ? behind.impact : undefined }, one.tRef);
  // Start: the flight seen from behind, and the hit time that puts it best on the face-on spots.
  const from = [...one.solved.q, ...setupStart(S), 0, 0, 0, 0]; let best = Infinity, hit = 0; for (let k = 0; k < 40; k++) { const x = [...from]; x[M] = -100 * k * 0.00075; const c = faceRes(x, use, true).reduce((t, e) => t + e * e, 0); if (c < best) { best = c; hit = x[M]; } } from[M] = hit;
  const spotMiss = (x: number[]) => { return spotMisses(S, x.slice(N, M), seenBy(x), face.seen, tF); };
  // Face-on by itself first: drops wrong spots, and shows whether the two clips can be the same shot.
  const alone = (x0: number[], rounds: number, robust = false) => leastSquares(x => fair(x) ? [...faceRes(x, use, robust), ...beliefs(x, false), ...setupResiduals(behind.setup, x.slice(0, Q), setupCamera(behind.setup, x.slice(0, Q))), x[Q + 3] / 1] : [NaN], x0, step, { rounds });
  let A = alone(from, 30, true); if (!isFinite(A.cost)) return no('the ball in the face-on clip does not move like a golf ball');
  for (let n = 0; n < 3; n++) { const e = spotMiss(A.q), usual = Math.min(3, Math.max(1, median(e) / 0.83)), keep = face.seen.filter((_, i) => e[i] < 2.8 * usual); if (keep.length < 4) return no('the ball in the face-on clip does not move like a golf ball'); const same = keep.length === use.length; use = keep; A = alone(A.q, 15); if (same) break; }
  const chi = (e: number[], P: SeenBall[], all: SeenBall[], free: number) => Math.sqrt(all.reduce((t, p, i) => t + (P.includes(p) ? e[i] ** 2 : 0), 0) / Math.max(1, P.length - free)); wideF = Math.max(1, chi(spotMiss(A.q), use, face.seen, 2)); if (wideF > 1.05) A = alone(A.q, 10);
  for (const j of [0, 1]) { const f = (x: number[]) => x[Q + j], sd = Math.hypot(spreadOf(f, A, step), spreadOf(f, one.solved, one.step)); if (Math.abs(f(A.q) - one.solved.q[Q + j]) > 3.5 * sd) return no(`the clips do not look like the same shot: ${j ? 'launch angle' : 'ball speed'} differs too much`); }
  const start = [...one.solved.q, ...A.q.slice(N)], F = leastSquares(x => fair(x) ? [...behindRes(x), ...faceRes(x, use), ...beliefs(x)] : [NaN], start, step, { rounds: 30 }); if (!isFinite(F.cost)) return no('the two clips could not be joined');
  const faceChi = chi(spotMiss(F.q), use, face.seen, 2); if (faceChi > 3 * wideF) return no('the clips do not look like the same shot: no single flight fits both');
  const T = one.tRef + F.q[Q + 3] / 100, last = Math.max(...near.map(p => p.t)) - T, frames = near.length + use.length, fig = (f: (x: number[]) => number, m: Omit<Parameters<typeof figure>[3], 'frames'>) => figure(f, F, step, { frames, ...m }), why = 'the ball was not followed far enough';
  return { ok: true, ballSpeed: fig(x => x[Q], { unit: 'm/s', most: 0.04 * F.q[Q], why, floor: 0.002 * F.q[Q] }), launchAngle: fig(x => x[Q + 1] / RAD, { unit: 'deg', most: 1.5, why }), startDirection: behind.setup.target ? fig(x => x[Q + 2] / RAD, { unit: 'deg', most: 1.5, why }) : missing('deg', 'mark the target in the clip from behind'),
    curve: fig(x => { const b = x.slice(Q, N), p = flightPath(b, last)(last); return p[2] * Math.cos(b[2]) - p[0] * Math.sin(b[2]); }, { unit: 'm', most: 0.6, why }), spinAxis: fig(x => x[Q + 5] / RAD, { unit: 'deg', most: 6, label: 'calculated', why: `${why} to separate curve from wind`, assumptions: ['side wind under about 5 m/s'] }),
    impactBehindS: T, impactFaceS: tF + F.q[M] / 100, usedBehind: near.length, usedFace: use.length, scatter: { behind: one.scatter, face: faceChi } };
}
export interface ClubClip { setup: Setup; seen: SeenHead[]; hitS: number; hitSd: number }
export interface BothClub { clubSpeed: Metric; clubPath: Metric; attackAngle: Metric; swingPlane: Metric; planeDirection: Metric; usedBehind: number; usedFace: number; scatter: number }
export function fitBothClub(behind: ClubClip, face: ClubClip, o: { hand?: 'right' | 'left'; club?: Club }): BothClub | null {
  behind = { ...behind, setup: cleanSetup(behind.setup), seen: cleanSpots(behind.seen) }; face = { ...face, setup: cleanSetup(face.setup), seen: cleanSpots(face.seen) };
  const hand = o.hand === 'left' ? -1 : 1, one = fitBehindClub(behind.setup, behind.seen, { hitS: behind.hitS, hitSd: behind.hitSd, ...o }), S = face.setup, normal = usualArc(o.club), N = Q + CLUB_N, M = N + Q; if (!one) return null;
  const B = behind.seen.filter((p, i) => p.t > behind.hitS - 0.045 && p.t < behind.hitS + 0.025 && !one.rejected.includes(i)), all = face.seen.filter(p => p.t > face.hitS - 0.045 && p.t < face.hitS + 0.025); if (all.filter(p => p.t < face.hitS).length < 4) return null;
  // Extra unknowns for the face-on clip: its own hit time, and how far the spot it follows sits from the one followed from behind (m).
  const step = [...SETUP_STEP, ...CLUB_STEP, ...SETUP_STEP, 1e-4, 1e-4, 1e-4, 1e-4]; let use = all, wide = 1;
  const faceSpots = (x: number[], P: SeenHead[], c = setupCamera(S, x.slice(N, M))) => { const k = x.slice(Q, N), a = x.slice(N, M); return P.flatMap(p => { const w = clubAt(k, hand, p.t - face.hitS - x[M] / 100 + sweepDelay(S, a, p.u, p.v)), m = project(c, [w[0] + x[M + 1], w[1] + x[M + 2], w[2] + x[M + 3]]), e = p.sdPx ?? 4; return [(m.u - p.u) / e, (m.v - p.v) / e]; }); };
  const run = (q: number[], rounds: number, robust = false) => leastSquares(x => { const a = x.slice(0, Q), k = x.slice(Q, N), b = x.slice(N, M); if (k[2] < 0.7 || k[4] < 3 || k[0] < 0.3 || k[0] > 1.5) return [NaN]; const c = setupCamera(behind.setup, a), d = setupCamera(S, b), g = (e: number) => robust ? soft(e / wide) : e / wide;
    return [...clubResiduals(behind.setup, a, k, B, behind.hitS, hand, c).map(g), ...faceSpots(x, use, d).map(g), ...setupResiduals(behind.setup, a, c), ...setupResiduals(S, b, d), ...clubBeliefs(k, behind.hitSd, normal), x[M] / 100 / face.hitSd, x[M + 1] / 0.015, x[M + 2] / 0.015, x[M + 3] / 0.015]; }, q, step, { rounds });
  let F = run([...one.solved.q, ...setupStart(S), 0, 0, 0, 0], 25, true); if (!isFinite(F.cost)) return null;
  for (let n = 0; n < 3; n++) { const r = faceSpots(F.q, all), e = all.map((_, i) => Math.hypot(r[2 * i], r[2 * i + 1]) / Math.SQRT2), usual = Math.min(3, Math.max(1, median(e) / 0.83)), keep = all.filter((_, i) => e[i] < 2.8 * usual), same = keep.length === use.length; if (keep.filter(p => p.t < face.hitS).length < 4) return null; use = keep; F = run(F.q, 12); if (same) break; }
  const r = [...clubResiduals(behind.setup, F.q.slice(0, Q), F.q.slice(Q, N), B, behind.hitS, hand), ...faceSpots(F.q, use)], chi = Math.sqrt(r.reduce((t, x) => t + x * x, 0) / Math.max(1, r.length - 10)); if (chi > 1.05) { wide = chi; F = run(F.q, 10); }
  const K = (x: number[]) => x.slice(Q, N), fig = (f: (x: number[]) => number, most: number, unit = 'deg') => figure(f, F, step, { unit, most, why: 'the clubhead was not seen clearly enough around the hit', label: 'experimental', frames: B.length + use.length, assumptions: ['near the ball the clubhead moves close to one tilted circle'] }), aim = 'mark the target in the clip from behind', T = behind.setup.target;
  return { clubSpeed: fig(x => speedOf(K(x), hand), 0.05 * speedOf(K(F.q), hand), 'm/s'), clubPath: T ? fig(x => pathOf(K(x), hand), 2.5) : missing('deg', aim, 'experimental'), attackAngle: fig(x => attackOf(K(x), hand), 2.5), swingPlane: fig(x => x[Q] / RAD, 3.5), planeDirection: T ? fig(x => x[Q + 1] / RAD, 3.5) : missing('deg', aim, 'experimental'), usedBehind: B.length, usedFace: use.length, scatter: chi };
}
