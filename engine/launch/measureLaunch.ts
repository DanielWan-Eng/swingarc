// From grey pictures around the hit to ball speed and launch: find the ball, measure each streak exactly, solve the flight.
import { ROLL_SD } from '../calibrate/camera';
import { fitStreak, type Spot } from '../ball/streak';
import { ROUGH_ERROR, solveShortFlight, type Look, type ShortFlight } from '../ball/shortFlight';
import { averageGray, measureRestingBall } from '../calibrate/circle';
import type { Readout } from '../metrics/readout';
import { findLaunch, type Launch } from './findLaunch';
import { steady } from './steady';
import { unroundTimes } from '../decode/unround';
export interface LaunchInput {
  frames: Float32Array[]; times: number[]; W: number; H: number; x0?: number; y0?: number; // pictures may be a cut-out whose corner is at x0, y0
  rollSdDeg?: number; // how far from level the phone may be, 1 sd
  quiet?: number; // this many pictures at the start are only for sizing the resting ball
  width: number; height: number; focalPx: number; spinRpm: number; readout?: Readout | 'unknown'; startPriorSdDeg?: number; // how far the shot may be from square to the camera, 1 sd. A phone placed by eye: about 11
}
export type LaunchResult = ShortFlight & { found: Launch | null; rest: { x: number; y: number; d: number; sd: number } | null; looks: (Look & { i: number })[]; blurred?: { i: number; t: number; u: number; v: number }[]; bend?: number };
const LENS_SD = 0.015; // same as calibrate/camera.ts uses for a main phone camera
/** Middle value of the pictures shortly before and after, so the ball itself is not in it. */
function emptyScene(F: Float32Array[], i: number, last: number) {
  const pick = [-4, -3, -2, 2, 3, 4].map(d => i + d).filter(j => j >= 0 && j < F.length && (j > last || i > last + 3)).map(j => F[j]), use = pick.length >= 2 ? pick : [-4, -3, -2, 2, 3, 4].map(d => F[i + d]).filter(Boolean), o = new Float32Array(F[0].length), v = new Array<number>(use.length);
  for (let k = 0; k < o.length; k++) { for (let q = 0; q < use.length; q++) v[q] = use[q][k]; v.sort((a, b) => a - b); const h = v.length >> 1; o[k] = v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; } return o;
}
/** Lamps flicker, so one picture can be brighter than the next. Matches the empty scene to this picture using the strip around the streak, not the streak itself. */
function sameLight(bg: Float32Array, now: Float32Array, W: number, H: number, a: Spot, b: Spot, d: number) {
  const L = Math.hypot(b.u - a.u, b.v - a.v) || 1, ux = (b.u - a.u) / L, uy = (b.v - a.v) / L, m = 2.2 * d, q: number[] = [];
  for (let y = Math.max(0, Math.floor(Math.min(a.v, b.v) - m)); y <= Math.min(H - 1, Math.max(a.v, b.v) + m); y++) for (let x = Math.max(0, Math.floor(Math.min(a.u, b.u) - m)); x <= Math.min(W - 1, Math.max(a.u, b.u) + m); x++) {
    const s = Math.min(L, Math.max(0, (x - a.u) * ux + (y - a.v) * uy)), r = Math.hypot(x - a.u - s * ux, y - a.v - s * uy); if (r < 1.1 * d || r > m) continue; const k = y * W + x; if (bg[k] > 8) q.push(now[k] / bg[k]);
  }
  if (q.length < 30) return bg; q.sort((x, y) => x - y); const g = q[q.length >> 1]; return Math.abs(g - 1) < 0.01 ? bg : bg.map(v => v * g);
}
export function measureLaunch(given: LaunchInput): LaunchResult {
  const i = { ...given, times: unroundTimes(given.times).timesS };
  const { W, H } = i, quiet = i.quiet ?? 0, all = steady(i.frames, W, H, Math.min(quiet + 4, i.frames.length - 1)).frames, F = all.slice(quiet), T = i.times.slice(quiet), x0 = i.x0 ?? 0, y0 = i.y0 ?? 0, no = (reason: string, found: Launch | null = null, rest: LaunchResult['rest'] = null, looks: LaunchResult['looks'] = []): LaunchResult => ({ ok: false, reason, found, rest, looks });
  const L = findLaunch(F, W, H); if (!L) return no('ball flight not found');
  const before = all.slice(Math.max(0, quiet + L.lastAtRest - 48), Math.max(1, quiet + L.lastAtRest)), after = F.slice(L.lastAtRest + 4), still = averageGray(before);
  // The bright spot may be only the sunny side of the ball, so its size is also looked for near the width of the ball in flight.
  const wide = 1.3 * L.streaks.map(q => q.widthPx).sort((a, b) => a - b)[L.streaks.length >> 1], miss = (r: number) => Math.abs(Math.log(2 * r / wide));
  const sizes = [L.rest.diameterPx, wide, 1.4 * wide].map(q => measureRestingBall(before, W, H, { x: L.rest.x, y: L.rest.y, r: q / 2 }, after)).filter(q => q !== null).filter(q => Math.hypot(q.x - L.rest.x, q.y - L.rest.y) < Math.max(q.r, 0.5 * L.rest.diameterPx));
  // A small tight reading can be just the lit top of the ball. So the pick is by how clean the outline is and how well it matches the ball in flight, and readings that disagree widen the error.
  const worth = (q: { r: number; rmsPx: number }) => Math.exp(-0.5 * (miss(q.r) / 0.35) ** 2) / (0.05 + q.rmsPx), pick = sizes.sort((a, b) => worth(b) - worth(a))[0];
  const c = pick && { ...pick, sdDiameterPx: Math.max(pick.sdDiameterPx, ...sizes.map(q => Math.abs(q.r - pick.r) * Math.min(1, 2 * worth(q) / worth(pick)))) };
  if (!c) return no('the resting ball is not clear enough to set the scale', L);
  const d = 2 * c.r, rest = { x: c.x + x0, y: c.y + y0, d, sd: c.sdDiameterPx };
  const around: number[] = []; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) around.push(still[(Math.round(c.y) + y) * W + Math.round(c.x) + x]); const ballLight = (around.reduce((a, b) => a + b, 0) / around.length / 255) ** 2.2;
  // The fit only knows about picture noise. Shake, uneven light and compression add more: some moves the whole streak, some one end.
  // Right after the hit the club can cover the back end, so that end is hardly trusted.
  const real = (s: { cov: number[][] }, atClub: boolean) => { const all = (0.3 + 0.02 * d) ** 2, one = (0.3 + 0.02 * d) ** 2; return s.cov.map((r, a) => r.map((x, b) => x + (a % 2 === b % 2 ? all : 0) + (a === b ? one + (atClub && a < 2 ? d * d : 0) : 0))); };
  const v = Math.hypot(L.step.x, L.step.y), ux = L.step.x / v, uy = L.step.y / v, looks: LaunchResult['looks'] = [], blurred: { i: number; t: number; u: number; v: number; sdPx: number }[] = [];
  for (const m of L.streaks) {
    const half = Math.max(0.5, (m.lengthPx - d) / 2), end = (s: number): Spot => ({ u: m.x + s * half * ux, v: m.y + s * half * uy });
    const s = fitStreak({ frame: F[m.i], background: sameLight(emptyScene(F, m.i, L.lastAtRest), F[m.i], W, H, end(-1), end(1), d), W, H, start: { tail: end(-1), head: end(1) }, diameterPx: d, ballLight }); if (!s) { blurred.push({ i: m.i, t: T[m.i], u: m.x + x0, v: m.y + y0, sdPx: Math.hypot(0.15 * d, 0.05 * m.lengthPx) }); continue; } // too smeared by compression for its ends, but its middle still counts
    if ((s.head.u - s.tail.u) * ux + (s.head.v - s.tail.v) * uy < -0.3 * d || s.lengthPx > 1.15 * v) continue; // backwards, or longer than one frame of travel
    looks.push({ i: m.i, t: T[m.i], tail: { u: s.tail.u + x0, v: s.tail.v + y0 }, head: { u: s.head.u + x0, v: s.head.v + y0 }, cov: real(s, Math.hypot(s.tail.u - c.x, s.tail.v - c.y) < 4 * d), endBiasPx: s.endBiasPx });
  }
  const gaps = i.times.slice(1).map((t, k) => t - i.times[k]).sort((a, b) => a - b), frameS = gaps[gaps.length >> 1];
  const len = (l: Look) => Math.hypot(l.head.u - l.tail.u, l.head.v - l.tail.v), usual = looks.map(len).sort((a, b) => a - b)[looks.length >> 1];
  if (looks.length > 2) for (let k = looks.length - 1; k >= 0; k--) if (Math.abs(len(looks[k]) - usual) > 0.3 * usual + 0.4 * d) looks.splice(k, 1); // the shutter is the same every time, so the streaks are nearly the same length
  if (looks.length + blurred.length < 2) return no('the ball is too faint in flight to measure', L, rest, looks);
  // A phone lens bends the picture a little. How much is unknown, so it is worked out along with the shot, and the range covers what is left.
  const mx = i.width / 2, my = i.height / 2, straight = (p: Spot, k: number): Spot => { const x = (p.u - mx) / i.focalPx, y = (p.v - my) / i.focalPx, R = Math.hypot(x, y); let q = R; for (let n = 0; n < 6; n++) q -= (q * (1 + k * q * q) - R) / (1 + 3 * k * q * q); const g = R ? q / R : 1; return { u: mx + (p.u - mx) * g, v: my + (p.v - my) * g }; };
  const solve = (use: typeof looks, k: number, steps?: number) => { const o = straight({ u: rest.x, v: rest.y }, k), r = Math.hypot(rest.x - mx, rest.y - my) / i.focalPx; return solveShortFlight({ points: blurred.map(p => ({ ...p, ...straight(p, k) })), looks: use.map(l => ({ ...l, tail: straight(l.tail, k), head: straight(l.head, k) })), rest: { ...o, diameterPx: d / (1 + 2 * k * r * r), diameterSdPx: rest.sd }, frameS, focalPx: i.focalPx, cx: mx, cy: my, width: i.width, height: i.height, spinRpm: i.spinRpm, readout: i.readout, startPriorSdDeg: i.startPriorSdDeg ?? 11, hitAfter: { t: T[Math.max(0, L.lastAtRest - 1)], e: -0.5 }, maxErrorFrac: ROUGH_ERROR, steps }); };
  const bend = (use: typeof looks) => { // lowest point of: how badly the looks disagree, plus how unusual the lens would be
    const at = [-0.03, -0.015, 0, 0.015, 0.03].map(k => ({ k, c: (solve(use, k, 0).cost ?? 1e9) + (k / LENS_SD) ** 2 })), m = at.reduce((a, b) => b.c < a.c ? b : a), n = at.filter(q => q !== m), l = n.filter(q => q.k < m.k).pop(), h = n.find(q => q.k > m.k);
    if (!l || !h) return { k: m.k, c: m.c, sd: LENS_SD / 2 }; const curve = (l.c + h.c - 2 * m.c) / (m.k - l.k) ** 2, k = curve > 0 ? m.k - (h.c - l.c) / (h.k - l.k) / curve : m.k; return { k: Math.max(l.k, Math.min(h.k, k)), c: m.c, sd: Math.min(LENS_SD, curve > 0 ? Math.sqrt(2 / curve) : LENS_SD) };
  };
  let use = looks, k = bend(use), r = solve(use, k.k);
  while (!r.ok && use.length > 3 && /add up/.test(r.reason)) { // one streak may be spoilt by the club, the net or a bright background: leave out the one that disagrees
    const tries = use.map((_, q) => use.filter((_, j) => j !== q)).map(u => ({ u, k: bend(u) })).sort((a, b) => a.k.c - b.k.c); use = tries[0].u; k = tries[0].k; r = solve(use, k.k);
  }
  if (r.ok && r.cost > 3 + 4.8 * use.length + 2.4 * blurred.length) r = { ok: false, reason: 'the pictures of the ball do not add up to one flight', cost: r.cost }; // the errors given to the looks are honest, so a worse fit than this means one of them is wrong
  if (r.ok) {
    const sides = [-1, 1].map(s => solve(use, k.k + s * k.sd)).filter(q => q.ok), f = r.fit, extra = Math.max(0, ...sides.map(q => q.ok ? Math.abs(q.fit.speedMps - f.speedMps) : 0)), tilt = Math.hypot(i.rollSdDeg ?? ROLL_SD, ...sides.map(q => q.ok ? Math.abs(q.fit.launchDeg - f.launchDeg) : 0)); // a leaning phone tips the launch angle by just as much
    const grow = (x: number, mid: number, e: number, s: number) => mid + s * Math.hypot(x - mid, 1.96 * e), predict = f.predict, bent = (p: Spot): Spot => { const x = (p.u - mx) / i.focalPx, y = (p.v - my) / i.focalPx, g = 1 + k.k * (x * x + y * y); return { u: mx + (p.u - mx) * g, v: my + (p.v - my) * g }; };
    r = { ...r, fit: { ...f, speedSd: Math.hypot(f.speedSd, extra), launchSdDeg: Math.hypot(f.launchSdDeg, tilt), low: grow(f.low, f.speedMps, extra, -1), high: grow(f.high, f.speedMps, extra, 1), launchLow: grow(f.launchLow, f.launchDeg, tilt, -1), launchHigh: grow(f.launchHigh, f.launchDeg, tilt, 1), predict: t => bent(predict(t)) } };
  }
  return { ...r, found: L, rest, looks: use, blurred, bend: k.k };
}
