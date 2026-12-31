// Ball speed and launch from as little as two partial looks at the ball. Every look says where the ball was when the shutter
// opened (tail) and closed (head). Exposure time, impact time, speed, launch and distance are all unknown and solved together.
// With few looks the answer can be lopsided or tied to a limit, so the range is read off thousands of answers that all fit
// the pictures, not off a formula. If those answers still differ too much, there is no speed, only a reason.
import { BALL_DIAMETER_M, makeAccel } from '../flight/fly';
import type { LaunchFit } from '../metrics/ballLaunch';
import { READOUT_UNKNOWN, readoutDelay, speedErrorUnknownReadout, type Readout } from '../metrics/readout';
import { PUSH_S } from './contact';
import { solveSym, type Spot } from './streak';
/** t is the middle of the exposure. cov is for [tail u, tail v, head u, head v]; an end that was hidden simply has a large error. */
export interface Look { t: number; tail: Spot; head: Spot; cov: number[][]; endBiasPx?: number; diameterPx?: number; diameterSdPx?: number } // diameter: width of the streak, which grows when the ball comes toward the camera
/** A moment tied to a picture: `e` exposures after the middle of the picture at t (-0.5 = shutter opens, 0.5 = closes). */
export interface Moment { t: number; e: number }
export interface ShortFlightInput {
  looks: Look[]; points?: { t: number; u: number; v: number; sdPx: number }[]; // points: middle of the ball only
  rest: { u: number; v: number; diameterPx: number; diameterSdPx?: number }; frameS: number;
  focalPx: number; cx: number; cy: number; width: number; height: number; spinRpm: number; rollDeg?: number; startPriorSdDeg?: number; // how far from square to the camera the shot may be, 1 sd. Default 12: a phone placed by eye
  view?: 'face_on' | 'down_the_line';                    // where the phone stood. Leave out if nobody said; a ball seen flying away is then refused where the pictures show it
  pitchDeg?: number; pitchSdDeg?: number;                 // how far the phone looks down. Unknown is fine: it blurs launch when the shot is not square to the camera
  hitAfter?: Moment; hitBefore?: Moment;                  // the ball was still at rest, or already gone, at these moments
  contact?: Moment & { delayS: number; sdS: number };     // club front seen this long before it reaches the ball
  exposure?: { seconds: number; sd: number };             // from the camera, or from the blur of the club
  readout?: Readout | 'unknown'; timeSdS?: number; maxErrorFrac?: number; steps?: number;
}
export type ShortFit = LaunchFit & { low: number; high: number; launchLow: number; launchHigh: number; exposureS: number; exposureSdS: number };
export type ShortFlight = { ok: true; fit: ShortFit; cost: number } | { ok: false; reason: string; atLeastMps?: number; cost?: number }; // atLeastMps: a rough floor, only as good as the looks it came from. Not a measurement, do not show it. cost: how badly the pieces disagree, in squared sds
const RAD = Math.PI / 180; // unknowns: speed, launch, start direction, impact time, exposure (both in frames), distance factor, end bias, camera pitch
const LENS = 0.003; // a phone lens bends straight lines a little: a place this far from the resting ball may be off by this share of the distance
const aside = (x: number) => 1.25 * x * x / Math.sqrt(x * x + 4); // a phone placed by eye is nearly as likely to be 15 degrees off as square: a flat top, the usual tails, and the stated sd (plus 6% for the golfer's own aim)
export const FASTEST = 110; // m/s. No golf ball leaves faster
export const MAX_ERROR = 0.15; // largest 95% half-range, as a share of the speed, that is still worth calling a measurement
export const ROUGH_ERROR = 0.4; // when three or more pictures pin the movement down, only the scale is left in doubt. Up to this much is still shown, labelled as an estimate
const BEHIND = 'filmed from behind the golfer, the ball flies away from the phone and its speed cannot be seen. Film from the side';
function random(seed: number) { let a = seed >>> 0; const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }; }
function chol(A: number[][]) { const n = A.length, L = A.map(() => new Array(n).fill(0)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = A[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) { if (!(s > 0)) return null; L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j]; } return L; }
export function solveShortFlight(i: ShortFlightInput): ShortFlight {
  if (i.view === 'down_the_line') return { ok: false, reason: BEHIND };
  const { rest, focalPx: f, cx, cy, frameS: T } = i, pts = i.points ?? [], limit = i.maxErrorFrac ?? MAX_ERROR;
  if (!i.looks.length && !pts.length) return { ok: false, reason: 'the ball was not seen in flight' };
  // Nothing said about the sweep: upright, it runs sideways and cannot be put right. Landscape, it runs up or down, by up to a whole frame: one more unknown.
  const blind = i.readout === 'unknown' || (i.readout === undefined && i.height > i.width), loose = i.readout === undefined && !blind, N = loose ? 9 : 8;
  const ro = i.readout && i.readout !== 'unknown' ? { ...i.readout, width: i.width, height: i.height } : null, sweep = (q: number[], u: number, v: number) => ro ? readoutDelay(u, v, ro) : loose ? q[8] * T * (v / i.height - 0.5) : 0, tRef = Math.min(...i.looks.map(l => l.t), ...pts.map(p => p.t));
  const stretch = (1 + ((rest.u - cx) ** 2 + (rest.v - cy) ** 2) / f ** 2) ** 0.25; // away from the middle of the picture a round ball looks this much too wide
  const ca = Math.cos(-(i.rollDeg ?? 0) * RAD), sa = Math.sin(-(i.rollDeg ?? 0) * RAD), D0 = f * BALL_DIAMETER_M / rest.diameterPx * stretch, sdK = Math.max(2e-3, (rest.diameterSdPx ?? 0) / rest.diameterPx), sdSt = (i.startPriorSdDeg ?? 12) * RAD, pitch0 = (i.pitchDeg ?? 0) * RAD, sdPitch = (i.pitchSdDeg ?? (i.pitchDeg === undefined ? 6 : 1)) * RAD;
  const X0 = ((rest.u - cx) * ca - (rest.v - cy) * sa) / f, Y0 = ((rest.u - cx) * sa + (rest.v - cy) * ca) / f; // resting place as slopes, camera levelled
  let square = true; // false: forget for a moment that the shot should cross the picture
  const all = [...i.looks.map(l => ({ t: l.t, u: (l.tail.u + l.head.u) / 2, v: (l.tail.v + l.head.v) / 2, near: Math.sqrt(l.cov[0][0]) < 0.3 * rest.diameterPx ? l.tail : l.head })), ...pts.map(p => ({ t: p.t, u: p.u, v: p.v, near: p }))].sort((a, b) => a.t - b.t), far = all[all.length - 1];
  const dir: 1 | -1 = far.u >= rest.u ? 1 : -1; let acc = [0, 0, 0]; const turned = -dir * Math.atan(X0); // people stand the phone square to the ball, then turn it until the ball sits off centre
  let depth = 1; // of the last place asked for, as a share of the resting distance
  const place = (q: number[], h: number): [number, number] => { // h: seconds after impact. Before impact it runs the straight line backwards, which is what a hidden tail needs
    const c = q[0] * Math.cos(q[1]), a = h > 0 ? h * h / 2 : 0, x = c * Math.cos(q[2]) * h + acc[0] * a, y = q[0] * Math.sin(q[1]) * h + acc[1] * a, w = c * Math.sin(q[2]) * h + acc[2] * a, D = D0 * q[5], cp = Math.cos(q[7]), sp = Math.sin(q[7]), z = D - y * sp + w * cp, X = f * (X0 * D + dir * x) / z, Y = f * (Y0 * D - y * cp - w * sp) / z;
    depth = z / D; return [cx + X * ca + Y * sa, cy - X * sa + Y * ca];
  };
  const spot = (q: number[], t: number): [number, number] => { let p = place(q, t); for (let k = 0; (ro || loose) && k < (ro ? 4 : 3); k++) p = place(q, t + sweep(q, p[0], p[1])); return p; };
  const at = (q: number[], m: Moment) => (m.t - tRef) / T + m.e * q[4] + sweep(q, rest.u, rest.v) / T; // in frames; these moments are seen where the ball sat, which has its own reading time
  // Frame times are not perfect either: turn that into pixels along the path.
  const slope = all.length > 1 && far.t > all[0].t ? Math.hypot(far.u - all[0].u, far.v - all[0].v) / (far.t - all[0].t) : Math.hypot(far.u - rest.u, far.v - rest.v) / T, ang = Math.atan2(far.v - rest.v, far.u - rest.u), eu = Math.cos(ang), ev = Math.sin(ang), jit = ((i.timeSdS ?? 1e-5) * slope) ** 2, bend = (u: number, v: number) => (LENS * Math.hypot(u - rest.u, v - rest.v)) ** 2;
  const white: { L: number[][]; l: Look }[] = [];
  for (const l of i.looks) { const w = [eu, ev, eu, ev], L = chol(l.cov.map((r, a) => r.map((x, b) => x + jit * w[a] * w[b] + (a % 2 === b % 2 ? bend((l.tail.u + l.head.u) / 2, (l.tail.v + l.head.v) / 2) : 0)))); if (!L) return { ok: false, reason: 'the ball could not be measured in the picture' }; white.push({ L, l }); }
  const residuals = (q: number[], hard: boolean): number[] | null => {
    const r: number[] = [], lines: number[] = [q[4] - 0.002, 1 - q[4], q[0] - 3, FASTEST - q[0]]; // exposure fits in a frame
    if (loose) lines.push(1 - Math.abs(q[8]));
    if (i.hitAfter) lines.push(q[3] - at(q, i.hitAfter)); if (i.hitBefore) lines.push(at(q, i.hitBefore) + PUSH_S / 2 / T - q[3]);
    for (const x of lines) if (x < 0) { if (hard) return null; r.push(x / 0.003); }
    for (const { L, l } of white) {
      const h = (l.t - tRef) - q[3] * T, b = q[6] * (l.endBiasPx ?? 0), A = spot(q, h - q[4] * T / 2), B = spot(q, h + q[4] * T / 2), e = [l.tail.u - A[0] - b * eu, l.tail.v - A[1] - b * ev, l.head.u - B[0] + b * eu, l.head.v - B[1] + b * ev], y: number[] = [];
      for (let k = 0; k < 4; k++) { let s = e[k]; for (let j = 0; j < k; j++) s -= L[k][j] * y[j]; y.push(s / L[k][k]); } r.push(...y);
      if (l.diameterPx && l.diameterSdPx) { const [u, v] = spot(q, h); r.push((l.diameterPx - rest.diameterPx / depth * (1 + ((u - cx) ** 2 + (v - cy) ** 2) / f ** 2) ** 0.25 / stretch) / l.diameterSdPx); }
    }
    for (const p of pts) { const A = spot(q, p.t - tRef - q[3] * T), s = Math.sqrt(p.sdPx ** 2 + jit + bend(p.u, p.v)); r.push((p.u - A[0]) / s, (p.v - A[1]) / s); }
    if (i.contact) r.push((q[3] - at(q, i.contact) - i.contact.delayS / T) * T / i.contact.sdS);
    if (i.exposure) r.push((q[4] * T - i.exposure.seconds) / i.exposure.sd);
    r.push(square ? aside((q[2] - turned) / sdSt) : 0, (q[5] - 1) / sdK, q[6], (q[7] - pitch0) / sdPitch); if (loose) r.push(q[8] / 0.6);
    return r;
  };
  const cost = (r: number[]) => r.reduce((s, x) => s + x * x, 0), step = [1e-3, 1e-5, 1e-4, 1e-5, 1e-5, 1e-5, 1e-3, 1e-4, 1e-4].slice(0, N), span = [40, 0.5, 0.2, 1, 0.3, 0.1, 1, 0.2, 0.6].slice(0, N);
  const polish = (q: number[]) => {
    let lam = 1e-2, H: number[][] = [], r = residuals(q, false)!;
    for (let it = 0; it < 40; it++) {
      const v = q[0]; acc = makeAccel({ spinRpm: i.spinRpm, startDeg: q[2] / RAD })([v * Math.cos(q[1]) * Math.cos(q[2]), v * Math.sin(q[1]), v * Math.cos(q[1]) * Math.sin(q[2])], 0);
      r = residuals(q, false)!; const J = step.map((h, j) => { const a = q.slice(), b = q.slice(); a[j] += h; b[j] -= h; const x = residuals(a, false)!, y = residuals(b, false)!; return x.length === y.length && x.length === r.length ? x.map((z, k) => (z - y[k]) / (2 * h)) : r.map(() => 0); });
      H = J.map(a => J.map(b => a.reduce((s, x, k) => s + x * b[k], 0))); const g = J.map(a => -a.reduce((s, x, k) => s + x * r[k], 0)), c0 = cost(r); let gain = 0;
      for (let tr = 0; tr < 8; tr++) { const d = solveSym(H.map((row, a) => row.map((x, b) => a === b ? x * (1 + lam) + 1e-12 : x)), g.map(x => [x])), qn = q.map((x, j) => x + d[j][0]), rn = residuals(qn, false)!, c1 = cost(rn); if (c1 < c0) { gain = c0 - c1; q = qn; lam /= 8; break; } lam *= 8; }
      if (gain < 1e-6 * (1 + c0)) break;
    }
    const cov = solveSym(H.map((row, a) => row.map((x, b) => a === b ? x + 1 / span[a] ** 2 : x)), H.map((_, a) => H.map((_, b) => +(a === b))));
    return { q, c: cost(residuals(q, false)!), cov };
  };
  const mpp = D0 / f, dist = Math.hypot(far.u - rest.u, far.v - rest.v) * mpp, tilt = Math.atan2(-(far.v - rest.v), Math.abs(far.u - rest.u)), starts: ReturnType<typeof polish>[] = [];
  for (const e of [0.06, 0.2, 0.4, 0.6, 0.8, 0.95]) for (const back of [0.3, 0.9]) { // how long before the last look the ball left
    const gone = (far.t - tRef) / T + back, v = all.length > 1 ? slope * mpp : dist / (gone * T); starts.push(polish([Math.min(100, Math.max(8, v)), tilt, turned, (far.t - tRef) / T - dist / v / T, e, 1, 0, pitch0, 0].slice(0, N)));
  }
  starts.sort((a, b) => a.c - b.c); const top = starts[0], free = white.length * 4 + pts.length * 2 + +!!i.contact + +!!i.exposure;
  if (!isFinite(top.c) || top.c > 9 + 3 * free || i.steps === 0) return { ok: false, reason: 'the pictures of the ball do not add up to one flight', cost: top.c }; // steps 0: only asked whether the looks agree
  // Seen from behind, a fast ball going away looks just like a slow ball going up. Try flights away from and toward the phone too, with no wish for a crossing one.
  const steep = top.q[1] / RAD; if (steep > 50) return { ok: false, reason: BEHIND, cost: top.c }; // no club launches a full shot this steeply
  square = false; const plain = cost(residuals(top.q, false)!), open = sdSt > 25 * RAD; // plain: how badly the crossing flight misses, with no wish counted
  if (plain > 6 || steep > 35 || open) { // else nothing could fit clearly better
    const best = Math.min(...[-1.35, -0.9, 0.9, 1.35].flatMap(st => [35, 65].map(v => polish([v, v < 50 ? 0.45 : 0.15, st, top.q[3], top.q[4], 1, 0, pitch0, 0].slice(0, N)))).concat(polish(top.q.slice())).map(s => isFinite(s.c) && Math.abs(s.q[2] - turned) > 0.7 ? s.c : Infinity));
    if (best < plain - 6 || (steep > 35 && best < plain + 3)) return { ok: false, reason: BEHIND, cost: top.c };
    if (open && best < plain + 6) return { ok: false, reason: 'the ball may be flying away from the phone or across the picture, and these pictures fit both', cost: top.c };
  }
  square = true;
  // Walk through all answers that fit (Metropolis, adapting its stride while it settles in). Same input, same answer.
  const rnd = random(12345), steps = i.steps ?? 12000, kept: number[][] = [], seeds = [top, ...starts.filter(s => s.c < top.c + 8 && Math.abs(s.q[0] - top.q[0]) > 0.5).slice(-1)];
  { const v = top.q[0]; acc = makeAccel({ spinRpm: i.spinRpm, startDeg: top.q[2] / RAD })([v * Math.cos(top.q[1]) * Math.cos(top.q[2]), v * Math.sin(top.q[1]), v * Math.cos(top.q[1]) * Math.sin(top.q[2])], 0); }
  for (const s0 of seeds) {
    let q = s0.q.slice(), r = residuals(q, true), L = chol(s0.cov) ?? span.map((x, a) => span.map((_, b) => a === b ? 0.05 * x : 0)), size = 0.9;
    for (let k = 0; !r && k < 4000; k++) { const z = span.map(() => rnd.n()), p = s0.q.map((x, a) => x + (0.05 + k / 1500) * L[a].reduce((s: number, y: number, b: number) => s + y * z[b], 0)); r = residuals(p, true); if (r) q = p; }
    if (!r) continue; let c = cost(r); const trail: number[][] = [], settle = Math.round(steps * 0.6);
    for (let k = 0; k < steps + settle; k++) {
      const z = span.map(() => rnd.n()), p = q.map((x, a) => { let s = x; for (let b = 0; b <= a; b++) s += size * L[a][b] * z[b]; return s; }), rp = residuals(p, true), cp = rp ? cost(rp) : Infinity, take = rnd.u() < Math.exp((c - cp) / 2);
      if (take) { q = p; c = cp; } if (k < settle) { size *= Math.exp((+take - 0.25) * 2 / (1 + k / 60)); trail.push(q); }
      if (k < settle && k % 1200 === 1199) { const a = trail.slice(trail.length >> 1), m = span.map((_, j) => a.reduce((s, x) => s + x[j], 0) / a.length), C = span.map((_, x) => span.map((_, y) => a.reduce((s, t) => s + (t[x] - m[x]) * (t[y] - m[y]), 0) / a.length + (x === y ? (1e-4 * span[x]) ** 2 : 0))); const n = chol(C); if (n) { L = n; size = 0.9; } }
      if (k >= settle && k % 4 === 0) kept.push(q);
    }
  }
  if (kept.length < 200) return { ok: false, reason: 'the pictures of the ball do not add up to one flight' };
  const col = (j: number) => Float64Array.from(kept, q => q[j]).sort(), Q = (a: Float64Array, p: number) => a[Math.min(a.length - 1, Math.floor(p * a.length))], sdOf = (a: Float64Array) => { const m = a.reduce((s, x) => s + x, 0) / a.length; return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); };
  const V = col(0), LA = col(1), ST = col(2), TI = col(3), EX = col(4), speed = Q(V, 0.5), wide = Math.max(Q(V, 0.975) - speed, speed - Q(V, 0.025));
  if (Q(V, 0.975) > 108) return { ok: false, reason: 'the pictures of the ball do not add up to one flight', cost: top.c }; // pressed against the fastest speed allowed: no real shot is there, so something else was seen
  if (!(Q(V, 0.975) - Q(V, 0.025) <= 2 * limit * speed)) return { ok: false, cost: top.c, atLeastMps: Math.min(Q(V, 0.002), i.hitAfter ? dist * (1 - 3 * sdK) / (far.t - i.hitAfter.t + T) : Infinity), reason: 1.96 * sdK > 0.8 * limit ? 'the resting ball is not clear enough to set the scale' : all.length === 1 ? 'the ball is in only one picture, and one picture cannot tell a fast ball from a slow shutter' : 'too little of the ball is visible to tell a fast ball from a slow shutter' };
  const mid3 = [[0, speed, sdOf(V)], [1, Q(LA, 0.5), sdOf(LA)], [3, Q(TI, 0.5), sdOf(TI)]]; let best = kept[0], off = Infinity; // one answer near the middle of them all, to draw with
  for (const q of kept) { const d = mid3.reduce((s, [j, m, w]) => s + Math.abs(q[j] - m) / w, 0); if (d < off) { off = d; best = q; } }
  const extra = blind ? speed * speedErrorUnknownReadout(speed / mpp * T, i.width) : 0, sd = Math.hypot(wide / 1.96, extra), la = Q(LA, 0.5) / RAD, laWide = Math.max(Q(LA, 0.975) / RAD - la, la - Q(LA, 0.025) / RAD);
  const px = white.map(({ l }) => { const h = l.t - tRef - best[3] * T, A = spot(best, h - best[4] * T / 2), B = spot(best, h + best[4] * T / 2), seen = (k: number) => Math.sqrt(l.cov[k][k]) < 0.3 * rest.diameterPx; return [seen(0) ? Math.hypot(A[0] - l.tail.u, A[1] - l.tail.v) : 0, seen(2) ? Math.hypot(B[0] - l.head.u, B[1] - l.head.v) : 0]; }).flat().concat(pts.map(p => { const A = spot(best, p.t - tRef - best[3] * T); return Math.hypot(A[0] - p.u, A[1] - p.v); }));
  return { ok: true, cost: top.c, fit: {
    speedMps: speed, launchDeg: la, startDeg: Q(ST, 0.5) / RAD, impactTimeS: tRef + Q(TI, 0.5) * T, direction: dir, speedSd: sd, launchSdDeg: laWide / 1.96, startSdDeg: sdOf(ST) / RAD, impactSdS: sdOf(TI) * T,
    low: blind ? speed - 1.96 * sd : Q(V, 0.025), high: blind ? speed + 1.96 * sd : Q(V, 0.975), launchLow: Q(LA, 0.025) / RAD, launchHigh: Q(LA, 0.975) / RAD, exposureS: Q(EX, 0.5) * T, exposureSdS: sdOf(EX) * T,
    rmsPx: Math.sqrt(px.reduce((s, x) => s + x * x, 0) / px.length), used: all.length, rejected: [], ...(blind && { warning: READOUT_UNKNOWN }),
    predict: t => { const p = spot(best, t - tRef - best[3] * T); return { u: p[0], v: p[1] }; },
  } };
}
