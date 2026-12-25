// Club speed and ball launch measured at the depth each thing really has, using the camera from camera.ts.
// Every unknown is nudged in turn to see what it does to the answer, so the range is worked out and not guessed.
import { BALL_DIAMETER_M } from '../flight/fly';
import { unroundTimes } from '../decode/unround';
import { fitBallLaunch, type LaunchFit } from '../metrics/ballLaunch';
import { readoutDelay, speedErrorUnknownReadout, READOUT_UNKNOWN, type Readout } from '../metrics/readout';
import { onPlane, PLANE_SLOPE, PLANE_SLOPE_SD, RAD, estimateCamera, ray, swingPlane, type Camera, type CameraEstimate, type CameraInput, type Lens } from './camera';
export interface Seen { t: number; u: number; v: number } // pixels as seen, frame time as in the file
interface Shared { est: CameraEstimate; points: Seen[]; toTarget: 1 | -1; readout?: Readout | 'unknown'; width: number; height: number } // toTarget 1: target on the right of the picture (right-hander filmed face-on)
/** How much of the answer each unknown may cost, as a share of the speed (or degrees, for launch), 1 sd. */
export type Parts = Record<string, number>;
const STEP = [2e-3, 2e-3, 2e-3, 2e-3, 2e-3, 5e-3], NAMES = ['focal length', 'ball size', 'tilt', 'roll', 'lens bend', 'not square'];
/** Slope of an answer against each camera figure, then its total variance and the share of each. Focal length is moved with the ball kept the same size
 *  on screen, so what is left under its name is perspective alone. */
function spread(est: CameraEstimate, f: (p: number[]) => number, useSquare: boolean) {
  const n = useSquare ? 6 : 5, g = STEP.slice(0, n).map((h, j) => { const a = [...est.params], b = [...est.params]; a[j] += h; b[j] -= h; return (f(a) - f(b)) / 2 / h; }), C = est.cov;
  let v = 0; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) v += g[a] * g[b] * C[a][b];
  const sd = [Math.sqrt(C[0][0]), est.sd.scaleFrac, ...[2, 3, 4, 5].map(j => Math.sqrt(C[j][j]))], use = [g[0] + g[1], g[1], ...g.slice(2)]; return { variance: Math.max(0, v), parts: Object.fromEntries(use.map((x, j) => [NAMES[j], Math.abs(x) * sd[j]])) as Parts };
}
/** When each spot was really read. */
const late = (o: Shared) => { const r = o.readout; return (p: Seen) => r && r !== 'unknown' ? p.t + readoutDelay(p.u, p.v, { ...r, width: o.width, height: o.height }) : p.t; };

function solve(X: number[][], y: number[]) { // least squares, with the inverse for its doubts
  const n = X[0].length, A = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0)), X.reduce((s, r, k) => s + r[i] * y[k], 0), ...Array.from({ length: n }, (_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) { const p = A[i][i]; for (let c = 0; c < A[i].length; c++) A[i][c] /= p; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; for (let c = 0; c < A[r].length; c++) A[r][c] -= f * A[i][c]; } } return { b: A.map(r => r[n]), inv: A.map(r => r.slice(n + 1)) };
}
// How the turning rate changes in the last 1/50 s before impact, as a share of it: first and second change, middle and 1 sd. From a two-link swing worked out
// from forces, then widened to three times its scatter because a hand-read real swing sat near the edge. It only matters when frames are few or noisy.
const EASE = { m2: 0.04, s2: 0.06, m3: -0.005, s3: 0.012 }, UNIT = 50, WINDOW_S = 0.05, SHAPE = 0.018; // SHAPE: what is left with perfect points, because a swing is not quite a circle in a flat sheet
/** Speed along the arc at impact. t = 0 at impact, x and y in metres on the sheet. */
function arcSpeed(P: { t: number; x: number; y: number }[]) {
  const c = solve(P.map(p => [p.x, p.y, 1]), P.map(p => p.x * p.x + p.y * p.y)).b, cx = c[0] / 2, cy = c[1] / 2, R = Math.sqrt(c[2] + cx * cx + cy * cy); if (!isFinite(R)) return null; let last = 0;
  const a = P.map((p, i) => { let v = Math.atan2(p.y - cy, p.x - cx); if (i) v -= 2 * Math.PI * Math.round((v - last) / 2 / Math.PI); return last = v; }), X = P.map(p => { const t = p.t * UNIT; return [1, t, t * t, t * t * t]; }), er = P.map(p => Math.hypot(p.x - cx, p.y - cy) - R);
  let w = solve(X.map(r => r.slice(0, 3)), a).b[1], sig = 0.02, f = { b: [0, w, 0, 0], inv: [[0]] };
  for (let n = 0; n < 6; n++) {
    const k = Math.abs(w) || 1e-6, e = sig / R; f = solve([...X.map(r => r.map(x => x / e)), [0, -EASE.m2 / k / EASE.s2, 1 / k / EASE.s2, 0], [0, -EASE.m3 / k / EASE.s3, 0, 1 / k / EASE.s3]], [...a.map(x => x / e), 0, 0]); w = f.b[1];
    const ea = a.map((v, i) => (v - X[i].reduce((s, x, j) => s + x * f.b[j], 0)) * R); sig = Math.max(1e-3, Math.sqrt((ea.reduce((s, x) => s + x * x, 0) + er.reduce((s, x) => s + x * x, 0)) / Math.max(2, 2 * P.length - 6)));
  }
  const speedMps = Math.abs(w) * UNIT * R, sd = Math.hypot(1.15 * Math.sqrt(f.inv[1][1]) * UNIT * R, speedMps * SHAPE); return isFinite(speedMps) ? { speedMps, sd, used: P.length, noise: sig } : null; // 1.15: small samples understate their own scatter
}
export interface ClubSpeed3D { speedMps: number; sd: number; used: number; noisePx: number; parts: Parts; warning?: string }
/** Clubhead speed at impact. Each point is put on the tilted sheet the club swings in, in real metres, so nearer means bigger is allowed for.
 *  ballDirection: what ballLaunch3D found. The ball starts within about 3 degrees of where the club is going, which beats not knowing how square the phone is. */
export function clubSpeed3D(o: Shared & { impactS: number; impactSdS?: number; club: string; slopeDeg?: number; slopeSdDeg?: number; ballDirection?: { offSquareDeg: number; offSquareSdDeg: number } }): ClubSpeed3D | null {
  const time = late(o), P = o.points.map(p => ({ ...p, t: time(p) })).filter(p => p.t <= o.impactS + 1e-9).filter((p, i, a) => p.t > o.impactS - WINDOW_S || i >= a.length - 7), slope = o.slopeDeg ?? PLANE_SLOPE[o.club] ?? 55, slopeSd = o.slopeSdDeg ?? PLANE_SLOPE_SD, dir = o.ballDirection; if (P.length < 6) return null;
  const at = (cam: Camera, slopeDeg: number, offSquareDeg: number, impactS = o.impactS) => {
    const pl = swingPlane({ slopeDeg, offSquareDeg, toTarget: o.toTarget }), Q: { t: number; x: number; y: number }[] = []; for (const p of P) { const q = onPlane(cam, pl, p.u, p.v); if (q) Q.push({ t: p.t - impactS, x: q.x, y: q.y }); }
    return Q.length < 6 ? null : arcSpeed(Q);
  };
  const off = dir?.offSquareDeg ?? o.est.offSquareDeg, base = at(o.est.cam, slope, off); if (!base) return null;
  const S = (cam: Camera, sl = slope, a = off, t = o.impactS) => { const q = at(cam, sl, a, t); return q ? Math.log(q.speedMps) : Math.log(base.speedMps); }, offSd = dir ? Math.hypot(dir.offSquareSdDeg, 3) : Math.hypot(o.est.sd.offSquareDeg, 3); // 3: club path against the target or the ball
  const cam = spread(o.est, p => S(o.est.build(p)), false), dSlope = (S(o.est.cam, slope + 1) - S(o.est.cam, slope - 1)) / 2 * slopeSd;
  const dOff = Math.sqrt((((S(o.est.cam, slope, off + offSd) - S(o.est.cam, slope, off)) ** 2 + (S(o.est.cam, slope, off - offSd) - S(o.est.cam, slope, off)) ** 2) / 2)); // whole steps: straight on, the first nudge costs nothing and the big ones do
  const dT = (S(o.est.cam, slope, off, o.impactS + 1e-4) - S(o.est.cam, slope, off, o.impactS - 1e-4)) / 2e-4 * (o.impactSdS ?? 1e-4), blind = o.readout === 'unknown', last = P.slice(-2), px = Math.hypot(last[1].u - last[0].u, last[1].v - last[0].v), sweep = blind ? speedErrorUnknownReadout(px, o.width) : 0;
  const tracking = base.sd / base.speedMps, parts: Parts = { ...cam.parts, 'not square': dOff, 'club plane': Math.abs(dSlope), tracking, 'impact time': Math.abs(dT), ...(blind && { 'rolling shutter': sweep }) };
  return { speedMps: base.speedMps, sd: base.speedMps * Math.sqrt(cam.variance + dOff ** 2 + dSlope ** 2 + tracking ** 2 + dT ** 2 + sweep ** 2), used: base.used, noisePx: base.noise / o.est.metresPerPixel, parts, ...(blind && { warning: READOUT_UNKNOWN }) };
}

/** Scatter worked out from few numbers is itself unsure, so its 95% range must reach further (Student's t against the bell curve). n: numbers left over. */
const small = (n: number) => 1 + 1.24 / Math.max(1, n) + 1.2 / Math.max(1, n) ** 2 + 3 / Math.max(1, n) ** 3;
export interface BallLaunch3D extends LaunchFit { offSquareDeg: number; offSquareSdDeg: number; parts: Parts; launchParts: Parts } // offSquareDeg: where the ball started, against square to the phone, + away from it
/** Ball speed and launch. The picture is first turned, on the spot, to what a level phone square to the shot would have seen; that is exact at every distance. */
export function ballLaunch3D(o: Shared & { spinRpm: number; noisePx?: number; offPriorSdDeg?: number; rest: { u: number; v: number } }): BallLaunch3D | null {
  const e = o.est, time = late(o), T = o.points.map(time), W = o.width, H = o.height;
  const at = (cam: Camera, offDeg: number, sizeSd: number) => {
    const b = o.toTarget * offDeg * RAD, c = Math.cos(b), s = Math.sin(b), see = (u: number, v: number) => { const d = ray(cam, u, v), z = -d[0] * s + d[2] * c; return { u: cam.cx + cam.f * (d[0] * c + d[2] * s) / z, v: cam.cy - cam.f * d[1] / z }; }, depth = cam.C[0] * s - cam.C[2] * c;
    return fitBallLaunch({ points: o.points.map((p, j) => ({ t: T[j], ...see(p.u, p.v) })), rest: { ...see(o.rest.u, o.rest.v), diameterPx: cam.f * BALL_DIAMETER_M / depth, diameterSdPx: sizeSd * cam.f * BALL_DIAMETER_M / depth }, focalPx: cam.f, cx: cam.cx, cy: cam.cy, height: H, width: W, spinRpm: o.spinRpm, noisePx: o.noisePx, startPriorSdDeg: Math.hypot(3, o.offPriorSdDeg ?? o.est.sd.offSquareDeg) });
  }, kept = new Map<string, LaunchFit | null>(), moved = (p: number[]) => { const k = p.join(); if (!kept.has(k)) kept.set(k, at(e.build(p), e.offSquareDeg, e.sd.scaleFrac)); return kept.get(k); }; // speed, launch and start all ask for the same nudged fits
  const fit = at(e.cam, e.offSquareDeg, e.sd.scaleFrac); if (!fit || !isFinite(fit.speedMps + fit.speedSd + fit.launchDeg) || (fit.rejected.length && fit.used < 5 && fit.rmsPx > 2 + (o.noisePx ?? 0))) return null; // four points that do not even agree once one was thrown out show nothing
  const speed = spread(e, p => Math.log(moved(p)?.speedMps ?? fit.speedMps), false), launch = spread(e, p => moved(p)?.launchDeg ?? fit.launchDeg, false), start = spread(e, p => moved(p)?.startDeg ?? fit.startDeg, false);
  const few = small(2 * fit.used - 4), tight = at(e.cam, e.offSquareDeg, 1e-5) ?? fit, blind = o.readout === 'unknown', a = o.points[0], z = o.points[1], sweep = blind ? speedErrorUnknownReadout(z.u - a.u, W) : 0, own = few * tight.speedSd / tight.speedMps, tilt = few * tight.launchSdDeg, turn = few * tight.startSdDeg; // own: tracking and direction, with the size held
  return { ...fit, speedSd: fit.speedMps * Math.sqrt(speed.variance + own ** 2 + sweep ** 2), launchSdDeg: Math.sqrt(launch.variance + tilt ** 2), startSdDeg: Math.sqrt(start.variance + turn ** 2), offSquareDeg: e.offSquareDeg + fit.startDeg, offSquareSdDeg: Math.sqrt(start.variance + turn ** 2),
    parts: { ...speed.parts, 'tracking and direction': own, ...(blind && { 'rolling shutter': sweep }) }, launchParts: { ...launch.parts, 'tracking and direction': tilt }, ...(blind && { warning: READOUT_UNKNOWN }) };
}

export interface Shot3D { est: CameraEstimate | null; ball: BallLaunch3D | null; club: ClubSpeed3D | null } // est is null only when the ball has no usable width
interface Shot3DInput { camera: CameraInput; ball: Seen[]; club: Seen[]; clubName: string; spinRpm: number; toTarget: 1 | -1; readout?: Readout | 'unknown'; impactS?: number }
const PHONE: Lens[] = ['main', 'ultrawide', 'tele2x'];
/** Frame times without the steps the file wrote them in, and how unsure each still is (s, 1 sd) when the steps cannot be undone. */
function evenTimes(p: Seen[], all: number[]): { points: Seen[]; sdS: number } {
  const u = unroundTimes(all); if (u.changed) { const m = new Map(all.map((t, i) => [t, u.timesS[i]])); return { points: p.map(q => ({ ...q, t: m.get(q.t)! })), sdS: 0 }; }
  const t = p.map(q => q.t), tick = [1 / 600, 1 / 1000].find(k => t.every(x => Math.abs(x / k - Math.round(x / k)) < 0.02)), gaps = t.slice(1).map((x, i) => x - t[i]), least = Math.min(...gaps); // too few to undo, or a mix: a gap that is no whole number of the smallest gives rounding away
  return { points: p, sdS: tick && gaps.some(g => Math.abs(g / least - Math.round(g / least)) * least > 0.5 * tick) ? tick / Math.sqrt(12) : 0 };
}
/** Everything in one go. The ball's flight shows how square the phone was (to about 2 degrees), so the camera is worked out again with that, then the club.
 *  When the lens is not known the whole shot is solved once for each. The answer is the likeliest (the main lens when nobody said) and its range reaches as far as every other lens that fits. */
export function measureShot3D(o: Shot3DInput): Shot3D {
  const real = (p: Seen[]) => p.filter(q => isFinite(q.t + q.u + q.v)).sort((a, b) => a.t - b.t), b = o.camera.ball, said = o.camera.lens, lenses = said === undefined ? PHONE : Array.isArray(said) ? said : [said]; if (!(b.diameterPx > 0) || !isFinite(b.diameterPx + b.u + b.v + b.sdPx) || !lenses.length) return { est: null, ball: null, club: null };
  const ball0 = real(o.ball), club0 = real(o.club), all = [...new Set([...club0, ...ball0].map(p => p.t))].sort((x, y) => x - y), B = evenTimes(ball0, all), C = evenTimes(club0, all), n = B.points.length, pace = n > 1 ? Math.hypot(B.points[n - 1].u - B.points[0].u, B.points[n - 1].v - B.points[0].v) / (B.points[n - 1].t - B.points[0].t) : 0;
  const runs = lenses.map(lens => solveShot({ ...o, camera: { ...o.camera, lens }, ball: B.points, club: C.points }, B.sdS ? Math.hypot(0.3, pace * B.sdS) : undefined)), sharp = Math.max(1, Math.min(...runs.map(r => r.first?.rmsPx ?? Infinity))); // 1 px: lens bend alone moves points that much, so a smaller difference says nothing about which lens it was
  const cost = runs.map(r => r.cost + (r.first ? (r.first.startDeg / Math.hypot(3, r.offSd)) ** 2 + 2 * r.first.used * (r.first.rmsPx / sharp) ** 2 : 0)), k = said === undefined ? 0 : cost.indexOf(Math.min(...cost)), pick = runs[k], others = runs.filter((_, j) => j !== k && cost[j] - cost[k] < 9); // 9: a hundredth as likely
  if (!others.length) return { est: pick.est, ball: pick.ball, club: pick.club };
  const reach = <T,>(from: T | null, get: (r: typeof pick) => T | null, value: (x: T) => number, sd: (x: T) => number) => from ? Math.max(sd(from), ...others.map(r => { const x = get(r); return x ? Math.abs(value(x) - value(from)) / 1.96 + sd(x) : 0; })) : 0, rest = (whole: number, own: number) => Math.sqrt(Math.max(0, whole ** 2 - own ** 2));
  const { est, ball, club } = pick, offSd = reach(est, r => r.est, x => x.offSquareDeg, x => x.sd.offSquareDeg), sB = reach(ball, r => r.ball, x => x.speedMps, x => x.speedSd), sL = reach(ball, r => r.ball, x => x.launchDeg, x => x.launchSdDeg), sO = reach(ball, r => r.ball, x => x.offSquareDeg, x => x.offSquareSdDeg), sC = reach(club, r => r.club, x => x.speedMps, x => x.sd);
  return { est: { ...est, sd: { ...est.sd, offSquareDeg: offSd }, notes: [...est.notes, said === undefined ? 'nobody said which lens was used, so the 1x lens is assumed and the ranges are wider' : 'more than one of the lenses given fits, so the ranges are wider'] },
    ball: ball && { ...ball, speedSd: sB, launchSdDeg: sL, offSquareSdDeg: sO, parts: { ...ball.parts, 'which lens': rest(sB, ball.speedSd) / ball.speedMps }, launchParts: { ...ball.launchParts, 'which lens': rest(sL, ball.launchSdDeg) } }, club: club && { ...club, sd: sC, parts: { ...club.parts, 'which lens': rest(sC, club.sd) / club.speedMps } } };
}
/** The shot with one lens. first: the ball before its own direction was fed back, which is what may be used to weigh the lens. */
function solveShot(o: Shot3DInput, noisePx?: number) {
  const c = o.camera, base = { toTarget: o.toTarget, readout: o.readout, width: c.width, height: c.height }, fly = (est: CameraEstimate, offPriorSdDeg?: number) => o.ball.length > 3 ? ballLaunch3D({ ...base, est, points: o.ball, rest: c.ball, spinRpm: o.spinRpm, noisePx, offPriorSdDeg }) : null;
  let est = estimateCamera(c), ball = fly(est); const first = ball, cost = est.cost, offSd = est.sd.offSquareDeg; if (ball && c.offSquareDeg === undefined) { est = estimateCamera({ ...c, offSquareDeg: ball.offSquareDeg, offSquareSdDeg: Math.hypot(ball.offSquareSdDeg, 3) }); const again = fly(est, offSd); if (again) ball = { ...again, offSquareSdDeg: Math.max(again.offSquareSdDeg, ball.offSquareSdDeg) }; } // 3: how far off line a ball starts, as for the club above. The second look uses the same points, so it gets the same loose start and may not claim to be surer
  const impactS = ball?.impactTimeS ?? o.impactS, dir = ball && { offSquareDeg: ball.offSquareDeg, offSquareSdDeg: ball.offSquareSdDeg };
  return { est, ball, first, cost, offSd, club: impactS === undefined ? null : clubSpeed3D({ ...base, est, points: o.club, impactS, impactSdS: ball?.impactSdS, club: o.clubName, ballDirection: dir ?? undefined }) };
}
