// Where the phone stood and how it was turned, worked out from the resting ball and whatever else is known. Then every pixel becomes
// a line of sight in 3D, so clubhead and ball are measured at their own distance and not all at the distance of the ball.
// World: origin at the middle of the resting ball, metres, x to the right of the picture (level), y up, z away from the phone.
import { BALL_DIAMETER_M, type Vec3 } from '../flight/fly';
export const RAD = Math.PI / 180;
export interface Camera { f: number; cx: number; cy: number; k1: number; k2: number; pitch: number; roll: number; C: Vec3 } // angles in radians. pitch > 0 looks up, roll > 0 turns the scene clockwise on screen (as in fitBallLaunch)
export interface Pixel { u: number; v: number }
export type Lens = 'main' | 'ultrawide' | 'tele2x' | 'tele3x' | 'tele5x' | { mm35: number } | { hfovDeg: number; sdDeg?: number };
/** Field of view along the long side of 16:9 video. Phones do not publish it for each mode, and steadying the picture crops it by up to a tenth, so each has a range. */
const LENSES: Record<string, { hfovDeg: number; sdDeg: number; k1Sd: number }> = {
  main: { hfovDeg: 67.5, sdDeg: 3.5, k1Sd: 0.015 }, ultrawide: { hfovDeg: 104, sdDeg: 5, k1Sd: 0.03 }, tele2x: { hfovDeg: 37, sdDeg: 2.5, k1Sd: 0.01 }, tele3x: { hfovDeg: 25, sdDeg: 2, k1Sd: 0.01 }, tele5x: { hfovDeg: 15, sdDeg: 1.5, k1Sd: 0.01 },
};
export function lensView(l: Lens): { hfovDeg: number; sdDeg: number; k1Sd: number } {
  if (typeof l === 'string') return LENSES[l];
  if ('mm35' in l) return { hfovDeg: 2 * Math.atan(17.3 / l.mm35) / RAD, sdDeg: 2, k1Sd: l.mm35 < 18 ? 0.03 : 0.015 }; // 17.3 mm: half the width of a 4:3 frame with the diagonal of 35 mm film
  return { hfovDeg: l.hfovDeg, sdDeg: l.sdDeg ?? 1.5, k1Sd: 0.015 };
}
/** Focal length in pixels. Always from the long side: upright video is the same picture turned, not a narrower one. */
export const focalFrom = (hfovDeg: number, width: number, height: number) => Math.max(width, height) / 2 / Math.tan(hfovDeg * RAD / 2);

const turnIn = (c: { pitch: number; roll: number }, d: Vec3): Vec3 => { // level world direction to camera axes: right, down, forward
  const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch), x = d[0], y = -(d[1] * cp - d[2] * sp), z = d[1] * sp + d[2] * cp, a = Math.cos(c.roll), b = Math.sin(c.roll); return [x * a - y * b, x * b + y * a, z];
};
const turnOut = (c: { pitch: number; roll: number }, q: Vec3): Vec3 => {
  const a = Math.cos(c.roll), b = Math.sin(c.roll), x = q[0] * a + q[1] * b, y = -(-q[0] * b + q[1] * a), cp = Math.cos(c.pitch), sp = Math.sin(c.pitch); return [x, y * cp + q[2] * sp, -y * sp + q[2] * cp];
};
/** Straight-line slopes of the sight line through a pixel, with the lens bend taken out. */
function unbend(c: Camera, u: number, v: number): [number, number] {
  const x = (u - c.cx) / c.f, y = (v - c.cy) / c.f, R = Math.hypot(x, y); if (!R || (!c.k1 && !c.k2)) return [x, y];
  let r = R; for (let n = 0; n < 8; n++) { const q = r * r; r -= (r * (1 + q * (c.k1 + c.k2 * q)) - R) / (1 + q * (3 * c.k1 + 5 * c.k2 * q)); } return [x * r / R, y * r / R];
}
/** Direction of the sight line through a pixel, in the world. */
export const ray = (c: Camera, u: number, v: number): Vec3 => { const [x, y] = unbend(c, u, v), d = turnOut(c, [x, y, 1]), n = Math.hypot(...d); return [d[0] / n, d[1] / n, d[2] / n]; };
/** Pixel of a point in the world, or null behind the phone. */
export function project(c: Camera, P: Vec3): Pixel | null {
  const q = turnIn(c, [P[0] - c.C[0], P[1] - c.C[1], P[2] - c.C[2]]); if (!(q[2] > 0.05)) return null;
  const x = q[0] / q[2], y = q[1] / q[2], r = x * x + y * y, g = 1 + r * (c.k1 + c.k2 * r); return { u: c.cx + c.f * g * x, v: c.cy + c.f * g * y };
}
/** The pixel a straight, level phone in the same spot would have seen. Exact at every distance, because turning a camera on the spot does not
 *  change what lines up. Feed these to fitBallLaunch, which assumes a level phone. */
export function levelPixel(c: Camera, u: number, v: number): Pixel { const d = ray(c, u, v); return { u: c.cx + c.f * d[0] / d[2], v: c.cy - c.f * d[1] / d[2] }; }
export function unlevelPixel(c: Camera, u: number, v: number): Pixel | null { const d: Vec3 = [(u - c.cx) / c.f, -(v - c.cy) / c.f, 1]; return project(c, [c.C[0] + d[0], c.C[1] + d[1], c.C[2] + d[2]]); }
/** Away from the middle of the picture a ball shows as an oval, stretched outward. Its mean width, compared with a ball at the same depth in the middle. */
function stretch(c: Camera, u: number, v: number) { const [x, y] = unbend(c, u, v), r = x * x + y * y; return (1 + Math.sqrt(1 + r)) / 2 * (1 + 2 * c.k1 * r + 3 * c.k2 * r * r); }
/** Depth of a ball along the line the phone points, from its mean width. */
export const ballDepth = (c: Camera, u: number, v: number, widthPx: number) => c.f * BALL_DIAMETER_M * stretch(c, u, v) / widthPx;
/** Width the resting ball would have for the level phone of levelPixel, seen the plain way: focal length times size over depth. */
export function levelBallWidth(c: Camera) { return c.f * BALL_DIAMETER_M / -c.C[2]; }

export interface Plane { point: Vec3; t: Vec3; s: Vec3; n: Vec3 } // t and s are unit directions lying in the plane, n is square to it
/** The tilted sheet the clubhead moves in near the ball. slope: angle from the ground. offSquareDeg: how far the shot points away from the phone (+) or toward it (-).
 *  toTarget 1: target on the right of the picture. The golfer stands on the far side of the ball, or on the near side when filmed from behind the back. */
export function swingPlane(o: { slopeDeg: number; offSquareDeg?: number; toTarget?: 1 | -1; golferFar?: boolean; point?: Vec3 }): Plane {
  const a = (o.offSquareDeg ?? 0) * RAD, b = o.slopeDeg * RAD, d = o.toTarget ?? 1, far = o.golferFar === false ? -1 : 1, t: Vec3 = [d * Math.cos(a), 0, Math.sin(a)], h: Vec3 = [-d * Math.sin(a) * far, 0, Math.cos(a) * far], s: Vec3 = [h[0] * Math.cos(b), Math.sin(b), h[2] * Math.cos(b)];
  return { point: o.point ?? [0, 0, 0], t, s, n: [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]] };
}
/** The upright sheet the ball starts out in. */
export const flightPlane = (offSquareDeg = 0, toTarget: 1 | -1 = 1) => swingPlane({ slopeDeg: 90, offSquareDeg, toTarget });
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Where a pixel's sight line meets a plane: x along the target line, y up the slope, both in metres from the ball. Null when the plane is seen too nearly edge-on. */
export function onPlane(c: Camera, p: Plane, u: number, v: number): { x: number; y: number; P: Vec3; depth: number } | null {
  const d = ray(c, u, v), k = dot(d, p.n); if (Math.abs(k) < 0.2) return null;
  const q: Vec3 = [p.point[0] - c.C[0], p.point[1] - c.C[1], p.point[2] - c.C[2]], m = dot(q, p.n) / k; if (!(m > 0.2)) return null;
  const P: Vec3 = [c.C[0] + m * d[0], c.C[1] + m * d[1], c.C[2] + m * d[2]], r: Vec3 = [P[0] - p.point[0], P[1] - p.point[1], P[2] - p.point[2]]; return { x: dot(r, p.t), y: dot(r, p.s), P, depth: m };
}
/** Usual slope of the sheet for each club. Trackman gives 45 to 50 degrees for drivers; the shorter the club, the steeper. Golfers differ by about 4 (one sd). */
export const PLANE_SLOPE: Record<string, number> = { driver: 49, '3-wood': 52, '5-wood': 53, hybrid: 55, '4-iron': 56, '5-iron': 57, '6-iron': 58, '7-iron': 59, '8-iron': 60, '9-iron': 61, 'pitching-wedge': 62 };
export const PLANE_SLOPE_SD = 4;

export interface Segment { u1: number; v1: number; u2: number; v2: number; sdDeg?: number } // sdDeg: how far the real thing may be from true, 1 sd
export interface CameraInput {
  width: number; height: number; ball: Pixel & { diameterPx: number; sdPx: number }; teeM?: number; // teeM: gap under the ball
  lens?: Lens | Lens[]; // several: the one that fits best is used. Leave out when nobody said: measureShot3D then lets the range reach the other lenses a phone has
  distanceM?: number; distanceSdM?: number; heightM?: number; heightSdM?: number; // phone to ball, and phone above the ground, when measured
  pitchDeg?: number; pitchSdDeg?: number; rollDeg?: number; rollSdDeg?: number; // from the phone's level, or from the picture (levelFromPicture)
  verticals?: Segment[]; // flagsticks, posts, walls
  groundLines?: Segment[]; // lying along the target line: mat edge, alignment stick
  club?: { head: Pixel; end: Pixel; lengthM: number; sdM?: number; slopeDeg?: number; slopeSdDeg?: number }; // at address, on the ground behind the ball: middle of the head and the end of the grip
  golfer?: { feet: Pixel; top: Pixel; heightM: number; sdM?: number; behindM?: number }; // standing upright, feet about behindM beyond the ball
  stick?: { a: Pixel; b: Pixel; lengthM: number; sdM?: number; nearSdM?: number }; // both ends of something of known length on the ground, along the target line, in line with the ball. nearSdM: how far nearer or farther than the ball it may lie, 1 sd
  offSquareDeg?: number; offSquareSdDeg?: number; k1?: number; k1Sd?: number;
}
export interface CameraEstimate {
  cam: Camera; hfovDeg: number; distanceM: number; heightM: number; offSquareDeg: number; metresPerPixel: number; // at the ball, square to the line the phone points
  sd: { focalFrac: number; distanceM: number; heightM: number; pitchDeg: number; rollDeg: number; offSquareDeg: number; k1: number; scaleFrac: number };
  params: number[]; cov: number[][]; build: (params: number[]) => Camera; // params: log focal, log depth of the ball, pitch, roll, k1, angle off square, slope of the club at address
  lens: Lens; known: string[]; notes: string[]; cost: number; // cost: how badly it all fits, to weigh one lens against another
}
function invert(M: number[][]) {
  const n = M.length, A = M.map((r, i) => [...r, ...r.map((_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) { const d = A[i][i]; for (let c = 0; c < 2 * n; c++) A[i][c] /= d; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; if (f) for (let c = 0; c < 2 * n; c++) A[r][c] -= f * A[i][c]; } } return A.map(r => r.slice(n));
}
/** Weighs everything that is known, each with its own doubt, and returns the best camera and what is still unsure about it. */
export function estimateCamera(i: CameraInput): CameraEstimate {
  // A length on the ground shrinks the same whether it points away or toward the phone, so both are tried.
  const turns = (i.stick || i.groundLines?.length || i.club) && i.offSquareDeg === undefined ? [0, 12, -12] : [0], all = (Array.isArray(i.lens) ? i.lens : [i.lens ?? 'main']).flatMap(l => turns.map(t => solveCamera(i, l, t))).sort((a, b) => a.cost - b.cost), best = all[0], cost = best.cost;
  // Other answers that fit nearly as well are part of the doubt.
  const w = all.map(a => Math.exp((cost - a.cost) / 2)), rivals = all.map((a, k) => ({ w: w[k], lens: a.lens, d: a.params.map((x, j) => x - best.params[j]) })).filter((r, k) => k && r.w > 0.01 && r.d.some((x, j) => Math.abs(x) > 0.2 * Math.sqrt(best.cov[j][j]))), seen: typeof rivals = []; // the same answer found twice counts once
  for (const r of rivals) if (!seen.some(q => q.d.every((x, j) => Math.abs(x - r.d[j]) < 0.2 * Math.sqrt(best.cov[j][j])))) seen.push(r);
  if (!seen.length) return best;
  const total = 1 + seen.reduce((t, r) => t + r.w, 0), cov = best.cov.map((row, a) => row.map((x, b) => x + seen.reduce((t, r) => t + r.w * r.d[a] * r.d[b], 0) / total)); if (seen.some(r => r.lens !== best.lens)) best.notes.push('two lenses fit about equally well, so the distance is unsure');
  return { ...best, cov, sd: doubts(best.params, cov, best.build) };
}
/** Plain-worded doubts, 1 sd, from the full table of them. */
function doubts(p: number[], cov: number[][], build: (p: number[]) => Camera): CameraEstimate['sd'] {
  const cam = build(p), sd = (j: number) => Math.sqrt(cov[j][j]), g = p.map((_, j) => { const a = [...p]; a[j] += 1e-4; return (build(a).C[1] - cam.C[1]) / 1e-4; });
  return { focalFrac: sd(0), distanceM: Math.hypot(...cam.C) * sd(1), heightM: Math.sqrt(g.reduce((s, x, a) => s + g.reduce((t, y, b) => t + x * y * cov[a][b], 0), 0)), pitchDeg: sd(2) / RAD, rollDeg: sd(3) / RAD, offSquareDeg: sd(5) / RAD, k1: sd(4), scaleFrac: Math.sqrt(Math.max(0, cov[0][0] + cov[1][1] - 2 * cov[0][1])) };
}
/** How crooked people hold or prop a phone they mean to have level, 1 sd in degrees. A judgement: no published figure was found. It only matters for launch,
 *  which it shifts degree for degree, and reading the phone's own level replaces it. */
export const ROLL_SD = 3;
function solveCamera(i: CameraInput, lens: Lens, turnDeg = 0): CameraEstimate {
  const { width: W, height: H, ball } = i, L = lensView(lens), cx = (W - 1) / 2, cy = (H - 1) / 2, f0 = focalFrom(L.hfovDeg, W, H), ground = -(BALL_DIAMETER_M / 2 + (i.teeM ?? 0)), notes: string[] = [], known: string[] = ['ball size'];
  const fSd = Math.abs(Math.log(focalFrom(L.hfovDeg + L.sdDeg, W, H) / f0)), slope0 = (i.club?.slopeDeg ?? 50) * RAD, k0 = i.k1 ?? 0, kSd = i.k1Sd ?? (i.k1 === undefined ? L.k1Sd : 0.004);
  const build = (p: number[]): Camera => { const c: Camera = { f: Math.exp(p[0]), cx, cy, k1: p[4], k2: 0, pitch: p[2], roll: p[3], C: [0, 0, 0] }, [x, y] = unbend(c, ball.u, ball.v), z = Math.exp(p[1]), q = turnOut(c, [x * z, y * z, z]); return { ...c, C: [-q[0], -q[1], -q[2]] }; };
  const mean = [Math.log(f0), 0, (i.pitchDeg ?? 0) * RAD, (i.rollDeg ?? 0) * RAD, k0, (i.offSquareDeg ?? 0) * RAD, slope0], sds = [fSd, 0, (i.pitchDeg === undefined ? 15 : i.pitchSdDeg ?? 0.7) * RAD, (i.rollDeg === undefined ? ROLL_SD : i.rollSdDeg ?? 0.5) * RAD, kSd, (i.offSquareDeg === undefined ? 10 : i.offSquareSdDeg ?? 3) * RAD, (i.club?.slopeSdDeg ?? 5) * RAD];
  if (i.pitchDeg !== undefined) known.push('tilt'); if (i.rollDeg !== undefined) known.push('roll');
  /** How far a drawn line is from where a world direction would point there, in units of its doubt. */
  const lean = (c: Camera, s: Segment, dir: Vec3, slack: number) => {
    const m = [(s.u1 + s.u2) / 2, (s.v1 + s.v2) / 2], d = ray(c, m[0], m[1]), P: Vec3 = [c.C[0] + 4 * d[0], c.C[1] + 4 * d[1], c.C[2] + 4 * d[2]], a = project(c, P), b = project(c, [P[0] + 0.02 * dir[0], P[1] + 0.02 * dir[1], P[2] + 0.02 * dir[2]]); if (!a || !b) return 0;
    const len = Math.hypot(s.u2 - s.u1, s.v2 - s.v1), e = Math.sin(Math.atan2(s.v2 - s.v1, s.u2 - s.u1) - Math.atan2(b.v - a.v, b.u - a.u)); return e / Math.hypot(1 / len, (s.sdDeg ?? slack) * RAD); // 1 px of doubt between its two ends
  };
  const residuals = (p: number[]) => {
    const c = build(p), r = p.map((x, j) => j === 1 ? 0 : (x - mean[j]) / sds[j]), z = Math.exp(p[1]), h = c.C[1] - ground;
    r.push((Math.log(ballDepth(c, ball.u, ball.v, ball.diameterPx)) - p[1]) / Math.max(1e-4, ball.sdPx / ball.diameterPx));
    r.push((h - (i.heightM ?? 1)) / (i.heightM === undefined ? 0.42 : i.heightSdM ?? 0.05)); // unmeasured: tripods, bags and hands put a phone anywhere from about 0.3 to 1.7 m up. The tilt then follows from where the ball sits in the picture, so its own guess is loose (15 degrees)
    if (i.distanceM !== undefined) r.push((Math.hypot(...c.C) - i.distanceM) / (i.distanceSdM ?? 0.05));
    for (const s of i.verticals ?? []) r.push(lean(c, s, [0, 1, 0], 0.7));
    for (const s of i.groundLines ?? []) r.push(lean(c, s, [Math.cos(p[5]), 0, Math.sin(p[5])], 1.5));
    if (i.club) { // both ends lie on the leaning sheet the shaft makes at address, a little behind the ball
      const pl = swingPlane({ slopeDeg: p[6] / RAD, offSquareDeg: p[5] / RAD, point: [0, ground, 0] }), a = onPlane(c, pl, i.club.head.u, i.club.head.v), b = onPlane(c, pl, i.club.end.u, i.club.end.v), sd = Math.hypot(i.club.sdM ?? 0.01, 0.02);
      r.push(a && b ? (Math.hypot(b.x - a.x, b.y - a.y) - i.club.lengthM) / sd : 5);
    }
    if (i.stick) { const k = i.stick, pl = swingPlane({ slopeDeg: 90, offSquareDeg: p[5] / RAD, point: [0, ground, 0] }), a = onPlane(c, pl, k.a.u, k.a.v), b = onPlane(c, pl, k.b.u, k.b.v); r.push(a && b ? (Math.abs(b.x - a.x) - k.lengthM) / Math.hypot(k.sdM ?? 0.003, 1.41 * 1.5 * z / c.f, k.lengthM * (k.nearSdM ?? 0.03) / z) : 5); for (const e of [a, b]) r.push(e ? e.y / Math.hypot(0.01, 1.5 * z / c.f) : 5); } // 1.5 px of doubt at each end, and both ends lie on the ground, give or take 1 cm
    if (i.golfer) { const g = i.golfer, pl = swingPlane({ slopeDeg: 90, point: [0, 0, g.behindM ?? 0.8] }), a = onPlane(c, pl, g.feet.u, g.feet.v), b = onPlane(c, pl, g.top.u, g.top.v); r.push(a && b ? (Math.hypot(b.x - a.x, b.y - a.y) / g.heightM - 1) / Math.hypot((g.sdM ?? 0.02) / g.heightM, 0.15 / z, 0.015) : 5); }
    return r;
  };
  if (i.distanceM !== undefined) known.push('distance'); if (i.heightM !== undefined) known.push('phone height'); if (i.verticals?.length) known.push('upright lines'); if (i.groundLines?.length) known.push('ground line'); if (i.club) known.push('club length'); if (i.stick) known.push('stick length'); if (i.golfer) known.push('golfer height');
  let p = [...mean]; p[5] += turnDeg * RAD; p[1] = Math.log(f0 * BALL_DIAMETER_M / ball.diameterPx); if (i.pitchDeg === undefined) p[2] = Math.atan2((i.heightM ?? 1) * -1, Math.exp(p[1])) + Math.atan((ball.v - cy) / f0); // start with the tilt that puts the phone at its usual height
  const step = [1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-4, 1e-4], sum = (r: number[]) => r.reduce((s, x) => s + x * x, 0); let r = residuals(p), HM: number[][] = [], lam = 1e-3;
  for (let it = 0; it < 40; it++) {
    const J = step.map((h, j) => { const a = [...p], b = [...p]; a[j] += h; b[j] -= h; const ra = residuals(a), rb = residuals(b); return ra.map((x, k) => (x - rb[k]) / 2 / h); }); HM = J.map(a => J.map(b => a.reduce((s, x, k) => s + x * b[k], 0)));
    const g = J.map(a => -a.reduce((s, x, k) => s + x * r[k], 0)), c0 = sum(r); let gain = -1;
    for (let t = 0; t < 8; t++) { const inv = invert(HM.map((h, a) => h.map((x, b) => a === b ? x * (1 + lam) : x))), q = p.map((x, j) => x + inv[j].reduce((s, y, k) => s + y * g[k], 0)), rn = residuals(q), c1 = sum(rn); if (c1 <= c0) { gain = c0 - c1; p = q; r = rn; lam /= 10; break; } lam *= 10; }
    if (gain < 1e-9 * (1 + c0)) break;
  }
  const cov = invert(HM), cam = build(p), z = Math.exp(p[1]);
  if (Math.abs(p[0] - mean[0]) > 2.5 * fSd) notes.push('the focal length needed is outside what this lens should have: check the lens, distance or lengths given');
  if (sum(r) > 9 + 2 * r.length) notes.push('the measurements given do not agree with each other');
  return { cost: sum(r) + 2 * Math.log(fSd), cam, hfovDeg: 2 * Math.atan(Math.max(W, H) / 2 / cam.f) / RAD, distanceM: Math.hypot(...cam.C), heightM: cam.C[1] - ground, offSquareDeg: p[5] / RAD, metresPerPixel: z / cam.f, sd: doubts(p, cov, build), params: p, cov, build, lens, known, notes };
}
