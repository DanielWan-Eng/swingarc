// One made-up shot: the swing, the ball's flight, the camera, and frames of it on demand, with the exact truth beside them.
import { makeAccel, MPH, type Vec3 } from '../../engine/flight/fly';
import { readoutDelay, type Readout } from '../../engine/metrics/readout';
import { drawBackdrop, horizonVec, type Scene } from './backdrop';
import { add, eyeFrom, mul, outline, pixel, RAD, toEye, unit, type Eye, type Lens } from './camera';
import { develop, MARGIN } from './develop';
import { rng } from './noise';
import { clubSolids, flip, golferSolids, rod, shade, sphere, walker, type Dress } from './people';
import { drawSolids, glow, type Flicker, type Light, type Mat, type Region, type Solid, type SpinMark } from './raster';
import { BALL_R, CLUB, CONTACT_S, makeSwing, type ClubKind, type Pose, type SwingInput } from './swing';
export interface CameraOptions {
  view?: 'face_on' | 'down_the_line'; offDeg?: number; distanceM?: number; heightM?: number; lateralM?: number; rollDeg?: number; portrait?: boolean;
  ballAt?: [number, number]; hfovDeg?: number; longPx?: number; k1?: number; k2?: number; shakeDeg?: number; shakeMm?: number; // hfovDeg: along the picture's long side. ballAt: where the ball sits, as shares of width and height
}
export interface Look {
  scene?: Scene; light?: 'sun' | 'cloud' | 'low'; sunAz?: number; sunUp?: number; noise?: number; frozen?: number; sharpen?: number; compress?: number; blurPx?: number; exposure?: number; tone?: 'gamma' | 'linear';
  flat?: boolean; shadows?: boolean; golfer?: boolean; club?: boolean; ball?: boolean; tee?: boolean; strayBalls?: number; blades?: boolean; people?: number; marks?: 'none' | 'line' | 'cross'; darkClub?: boolean; ballCol?: [number, number, number]; flicker?: number; mainsHz?: 100 | 120; // flicker: how far lamps swing either side of their average, 0 to 1. noise: grey levels at mid grey. frozen: share of the noise that never changes. compress: step size, 0 off, 6 good, 16 poor
}
export interface ShotOptions {
  seed?: number; preset?: 'light' | 'full'; hand?: 'right' | 'left'; club?: ClubKind; swing?: Partial<SwingInput>;
  clubMph?: number; attackDeg?: number; pathDeg?: number; faceDeg?: number; planeDeg?: number;
  ballMph?: number; launchDeg?: number; startDeg?: number; spinRpm?: number; axisDeg?: number; teeM?: number; // teeM: gap under the ball
  camera?: CameraOptions; fps?: number; shutterS?: number; readout?: Readout; phase?: number; jitterMs?: number; stampNoiseMs?: number; drop?: number[]; stampTickS?: number; startAtS?: number; beforeS?: number; afterS?: number; look?: Look; // jitterMs: frames really taken early or late. stampNoiseMs: the file's times are wrong by this much. drop: frames missing from the file, counted from the last one before contact (0)
}
export interface Crop { x: number; y: number; w: number; h: number }
export interface View { crop?: Crop; scale?: number } // crop is in full-size pixels; scale 1/3 gives a third of the size
export interface Seen { u: number; v: number; at: number; p: Vec3; depth: number; inFrame: boolean; ends: [{ u: number; v: number; at: number }, { u: number; v: number; at: number }] }
export interface FrameTruth { i: number; t: number; trueT: number; ball: Seen & { d: number; cut: boolean }; head: Seen; hosel: Seen; hands: Seen; grip: Seen }
type XY = { u: number; v: number };
const grey = (v: number): Mat => ({ col: [v, v, v] });

export function makeShot(o: ShotOptions = {}) {
  const seed = o.seed ?? 1, r = rng(seed * 7919 + 13), side = o.hand === 'left' ? -1 : 1, club = o.club ?? 'driver', K = CLUB[club], c = o.camera ?? {}, lk = o.look ?? {}, view = c.view ?? 'face_on', fps = o.fps ?? 240, E = o.shutterS ?? 1 / 1000;
  // The swing is worked out right-handed, so a left-hander's sideways angles are turned over first and the whole golfer mirrored after.
  const clubMph = o.clubMph ?? K.mph, si: SwingInput = { club, clubMph, attackDeg: o.attackDeg ?? K.attack, pathDeg: side * (o.pathDeg ?? 0), faceDeg: side * (o.faceDeg ?? 0), planeDeg: o.planeDeg ?? K.plane, leanDeg: 3, lagM: 0.04, droopM: 0.025, swayM: 0.05, armM: 0.62, topArmDeg: 115, cockDeg: 95, tempo: 3, closeDegS: 2000, strike: [0, 0], keepSpeed: 0.7, ...o.swing };
  const swing = makeSwing(si), M = (v: Vec3): Vec3 => side === 1 ? v : [v[0], v[1], -v[2]];
  const ballMph = o.ballMph ?? swing.clubMph * K.smash, launchDeg = o.launchDeg ?? K.launch, startDeg = o.startDeg ?? 0, spinRpm = o.spinRpm ?? K.spin, axisDeg = o.axisDeg ?? 0, teeM = o.teeM ?? (club === 'driver' ? 0.04 : 0), groundY = -(BALL_R + teeM - (teeM ? 0 : 0.003)); // on the ground it settles 3 mm into the turf
  // Clocks. File time 0 is wherever the file starts; the face touches the ball a fraction `phase` of a frame after frame impactFrame.
  // A lost frame leaves a gap in the times; impactFrame is always the last frame in the file before contact.
  const light = (o.preset ?? 'light') === 'light', before = o.beforeS ?? (light ? 0.05 : 0.35 - swing.startS), after = o.afterS ?? (light ? 0.05 : 0.9), hit = Math.round(before * fps), T0 = o.startAtS ?? 0.5, phase = o.phase ?? r.range(0.02, 0.98);
  const taken = Array.from({ length: hit + Math.max(1, Math.round(after * fps)) + 1 }, (_, i) => ({ i, t: T0 + i / fps + (o.jitterMs ? 1e-3 * o.jitterMs * r.n() : 0) })).filter(f => !o.drop?.includes(f.i - hit)), trueT = taken.map(f => f.t), n = taken.length, impactFrame = Math.max(0, taken.filter(f => f.i <= hit).length - 1);
  const tick = o.stampTickS, wrong = rng(seed * 6029 + 7), times = trueT.map(t => { const s = t + (o.stampNoiseMs ? 1e-3 * o.stampNoiseMs * wrong.n() : 0); return tick ? Math.round(s / tick) * tick : s; }), contactS = T0 + (hit + phase) / fps, impactS = contactS + CONTACT_S / 2;
  // Ball flight: the project's own flight model in fine steps, after a steady push over the contact time.
  const V0 = mul([Math.cos(launchDeg * RAD) * Math.cos(startDeg * RAD), Math.sin(launchDeg * RAD), Math.cos(launchDeg * RAD) * Math.sin(startDeg * RAD)], ballMph * MPH), acc = makeAccel({ spinRpm, startDeg, axisDeg }), H = 2.5e-4, F: { p: Vec3; u: Vec3 }[] = [{ p: [0, 0, 0], u: V0 }], floor = groundY + BALL_R - 0.004; let landS: number | null = null, rolling = false;
  for (let i = 0; i * H < after + 0.1; i++) {
    const { p, u } = F[i], t = i * H, a = acc(u, t), along = Math.hypot(u[0], u[2]); if (rolling) { const k = Math.max(0, 1 - 0.2 * 9.81 * H / (along || 1)), v: Vec3 = [(u[0] + a[0] * H) * k, 0, (u[2] + a[2] * H) * k]; F.push({ p: add(p, v, H), u: along < 0.02 ? [0, 0, 0] : v }); continue; }
    const b = acc(add(u, a, H / 2), t + H / 2), d = acc(add(u, b, H / 2), t + H / 2), e = acc(add(u, d, H), t + H), P = add(add(p, u, H), [a[0] + b[0] + d[0], a[1] + b[1] + d[1], a[2] + b[2] + d[2]], H * H / 6);
    const v = [0, 1, 2].map(j => u[j] + H / 6 * (a[j] + 2 * b[j] + 2 * d[j] + e[j])) as Vec3; if (P[1] >= floor || v[1] >= 0) { F.push({ p: P, u: v }); continue; }
    // Touchdown: a plain bounce (Penner's turf figures), rubbing off some forward speed, then a roll. Good enough to look at, not a truth to score a carry on.
    landS ??= impactS + t; const vn = -v[1], up = vn < 20 ? 0.51 - 0.0375 * vn + 0.000903 * vn * vn : 0.12, vt = Math.hypot(v[0], v[2]), keep = 1 - Math.min(2 / 7, 0.4 * (1 + up) * vn / (vt || 1)); rolling = up * vn < 0.15; F.push({ p: [P[0], floor, P[2]], u: [v[0] * keep, rolling ? 0 : up * vn, v[2] * keep] });
  }
  const ballAt = (t: number): Vec3 => {
    const w = t - contactS; if (w <= 0) return [0, 0, 0]; if (w < CONTACT_S) return mul(V0, w * w / 2 / CONTACT_S);
    const x = (t - impactS) / H, i = Math.min(F.length - 2, Math.floor(x)), u = Math.min(1, x - i), a = F[i], b = F[i + 1], h1 = u * u * (3 - 2 * u), m0 = u * (1 - u) ** 2 * H, m1 = u * u * (u - 1) * H; return [0, 1, 2].map(j => a.p[j] * (1 - h1) + b.p[j] * h1 + a.u[j] * m0 + b.u[j] * m1) as Vec3;
  };
  // Camera. It is turned until the resting ball sits at the wanted place in the picture.
  const long = c.longPx ?? 1920, short = Math.round(long * 9 / 16), W = c.portrait ? short : long, Hh = c.portrait ? long : short, L: Lens = { W, H: Hh, f: long / 2 / Math.tan((c.hfovDeg ?? 69) * RAD / 2), cx: (W - 1) / 2, cy: (Hh - 1) / 2, k1: c.k1 ?? 0, k2: c.k2 ?? 0 };
  const D = c.distanceM ?? 4, off = (c.offDeg ?? 0) * RAD, C: Vec3 = view === 'face_on' ? [D * Math.sin(off) + (c.lateralM ?? 0), (c.heightM ?? 1) + groundY, side * D * Math.cos(off)] : [-D * Math.cos(off), (c.heightM ?? 1) + groundY, D * Math.sin(off) + (c.lateralM ?? 0)];
  const s0 = view === 'face_on' ? side : -side, at = c.ballAt ?? (c.portrait ? [0.5 - 0.1 * s0, 0.76] : [0.5 - 0.09 * s0, 0.8]), goal = { u: at[0] * W - 0.5, v: at[1] * Hh - 0.5 }, roll = (c.rollDeg ?? 0) * RAD;
  let yaw = Math.atan2(-C[2], -C[0]), pitch = Math.atan2(-C[1], Math.hypot(C[0], C[2]));
  for (let k = 0; k < 12; k++) { const g = (y: number, p: number) => pixel(L, toEye(eyeFrom(C, y, p, roll), [0, 0, 0])), q = g(yaw, pitch), a = g(yaw + 1e-5, pitch), b = g(yaw, pitch + 1e-5), J = [(a.u - q.u) * 1e5, (b.u - q.u) * 1e5, (a.v - q.v) * 1e5, (b.v - q.v) * 1e5], det = J[0] * J[3] - J[1] * J[2], du = goal.u - q.u, dv = goal.v - q.v; yaw += (J[3] * du - J[1] * dv) / det; pitch += (J[0] * dv - J[2] * du) / det; }
  // Hand shake: a few slow wobbles plus a small fast tremble, in angle and in place.
  const sh = c.shakeDeg ?? 0, mm = c.shakeMm ?? sh * 10, wob = Array.from({ length: 6 }, () => [[0.4, 0.75], [1.1, 0.55], [2.7, 0.3], [8.5, 0.05]].map(([f, a]) => [f * r.range(0.7, 1.3) * 2 * Math.PI, a * Math.SQRT2, r.range(0, 6.3)])), w = (k: number, t: number) => wob[k].reduce((s, [f, a, p]) => s + a * Math.sin(f * t + p), 0), still = !sh && !mm;
  const fixed = eyeFrom(C, yaw, pitch, roll), eye = (t: number): Eye => still ? fixed : eyeFrom(add(C, [w(3, t), w(4, t), w(5, t)], mm / 1000), yaw + sh * RAD * w(0, t), pitch + sh * RAD * w(1, t), roll + 0.5 * sh * RAD * w(2, t));
  const delay = (p: XY) => o.readout ? readoutDelay(p.u, p.v, { ...o.readout, width: W, height: Hh }) : 0;
  const flicker: Flicker | null = lk.flicker ? { amp: lk.flicker, hz: lk.mainsHz ?? 120, phase: rng(seed * 4409 + 5).range(0, 2 * Math.PI) } : null;
  const poseAt = (t: number) => swing.pose(t - contactS), project = (p: Vec3, t: number) => pixel(L, toEye(eye(t), p));
  /** Where a moving point lands in frame i: its line is read at a moment that depends on where it is, so solve for both. */
  const land = (f: (t: number) => Vec3, t0: number) => { let t = t0, q = project(f(t), t); for (let k = 0; k < 60; k++) { const x = t0 + delay(q), moved = Math.abs(x - t); t = x; q = project(f(t), t); if (moved < 1e-11) break; } return { ...q, at: t }; };
  const see = (f: (t: number) => Vec3, i: number): Seen => { const m = land(f, trueT[i]), p = f(m.at), depth = toEye(eye(m.at), p)[2]; return { ...m, p, depth, inFrame: depth > 0.1 && m.u >= 0 && m.v >= 0 && m.u <= W - 1 && m.v <= Hh - 1, ends: [land(f, trueT[i] - E / 2), land(f, trueT[i] + E / 2)] }; };
  const oval = (p: Vec3, t: number) => { const q = outline(L, eye(t), p, [[BALL_R, 0, 0], [0, BALL_R, 0], [0, 0, BALL_R]]); return 2 * (q.uu * q.vv - q.uv * q.uv) ** 0.25; };
  // The net swallows the ball: from netS on it is neither drawn nor said to be in the picture.
  const scene = lk.scene ?? 'grass', netD = scene === 'net' ? (view === 'face_on' ? 2.7 : 3.6) : Infinity, axn = unit([fixed.w[0], 0, fixed.w[2]]), past = (t: number) => { const p = ballAt(t); return p[0] * axn[0] + p[2] * axn[2] > netD; };
  let netS: number | null = null; for (let t = contactS; netS === null && netD < Infinity && t < trueT[n - 1] + E + (o.readout?.seconds ?? 0); t += 1e-3) if (past(t)) { let a = t - 1e-3, b = t; for (let k = 0; k < 40; k++) { const m = (a + b) / 2; if (past(m)) b = m; else a = m; } netS = b; }
  const gone = (t: number) => netS !== null && t >= netS;
  const frames: FrameTruth[] = trueT.map((t, i) => { const b = see(ballAt, i); return { i, t: times[i], trueT: t, ball: { ...b, inFrame: b.inFrame && !gone(b.at), cut: gone(b.ends[1].at) && !gone(b.ends[0].at), d: oval(b.p, b.at) }, head: see(t => M(poseAt(t).head), i), hosel: see(t => M(poseAt(t).hosel), i), hands: see(t => M(poseAt(t).hands), i), grip: see(t => M(poseAt(t).grip), i) }; });
  const v0 = project([0, 0, 0], contactS), depth = toEye(eye(contactS), [0, 0, 0])[2], rest = { u: v0.u, v: v0.v, d: oval([0, 0, 0], contactS), depth };
  const truth = {
    ballMph, launchDeg, startDeg, spinRpm, axisDeg, clubMph: swing.clubMph, attackDeg: swing.attackDeg, pathDeg: side * swing.pathDeg, faceDeg: side * si.faceDeg, handMph: swing.handMph, smash: ballMph / swing.clubMph, downswingS: swing.downswingS, tempo: si.tempo, contactS, impactS, topS: contactS + swing.topS, topFromS: contactS + swing.topFromS, takeawayS: contactS + swing.startS, landS, netS,
    rest, metresPerPixel: depth / L.f, focalPx: L.f, cx: L.cx, cy: L.cy, k1: L.k1, k2: L.k2, ballHeightM: -groundY, flicker, spinMark: null as SpinMark | null, camera: { p: C, yawDeg: yaw / RAD, pitchDeg: pitch / RAD, rollDeg: c.rollDeg ?? 0 }, frames,
  };
  // Looks. Colours are chosen by the seed so that shots differ, unless given.
  const kind = lk.light ?? 'cloud', lit: Light = { sun: kind === 'sun' ? 0.85 : 0.18, sky: kind === 'sun' ? 0.42 : kind === 'low' ? 0.6 : 0.85, dir: horizonVec(lk.sunAz ?? r.range(0, 360), lk.sunUp ?? r.range(35, 65)) }, flat = lk.flat, hue = (a: number, b: number): Mat => { const k = r.range(a, b); return { col: [k * r.range(0.6, 1.3), k * r.range(0.6, 1.2), k * r.range(0.6, 1.5)] }; };
  const skin: Mat = { col: r.pick([[0.55, 0.33, 0.24], [0.4, 0.22, 0.14], [0.16, 0.09, 0.06]] as [number, number, number][]) }, darkClub = lk.darkClub ?? r.u() < 0.8, dress: Dress = { shirt: hue(0.05, 0.75), trousers: hue(0.02, 0.45), skin, shoes: grey(0.75), glove: r.u() < 0.8 ? grey(0.8) : skin, hair: hue(0.02, 0.7), crown: { ...grey(darkClub ? 0.02 : 0.75), spec: 0.8 }, face: { ...grey(club === 'driver' || club === 'wood' ? 0.12 : 0.4), spec: 1.2 }, shaft: { ...grey(club === 'driver' || club === 'wood' ? r.pick([0.04, 0.1, 0.35]) : 0.45), spec: 1 }, grip: grey(0.03) };
  if (flat) for (const k of Object.keys(dress) as (keyof Dress)[]) dress[k] = { col: [1, 1, 1], flat: true };
  const white: Mat = flat ? { col: [1, 1, 1], flat: true } : { col: lk.ballCol ?? [0.86, 0.86, 0.84], spec: 0.12, marks: !!lk.marks && lk.marks !== 'none' }, plain: Mat = { col: [0.84, 0.84, 0.82], spec: 0.1 }, exposure = lk.exposure ?? (kind === 'sun' ? 0.95 : kind === 'low' ? 0.9 : 1), noise = lk.noise ?? (kind === 'low' ? 6 : kind === 'cloud' ? 2.5 : 1.5);
  const stray: Solid[] = Array.from({ length: lk.strayBalls ?? 0 }, () => { const a = r.range(0, 6.28), q = r.range(0.25, 1.8); return sphere([q * Math.cos(a), groundY + BALL_R - 0.003, q * Math.sin(a)], BALL_R, plain); }), face = view === 'face_on';
  const folk = Array.from({ length: lk.people ?? 0 }, () => ({ far: r.range(4, 9), across: r.range(-2.5, 2.5), speed: r.range(-1.4, 1.4), tall: r.range(1.55, 1.9), shirt: hue(0.05, 0.7), trousers: hue(0.03, 0.4) })), stanceX = (() => { const p = swing.pose(swing.startS); return p.hub[0] + 0.02; })();
  const az = startDeg * RAD, ax = axisDeg * RAD, mark: SpinMark = { axis: [-Math.sin(az) * Math.cos(ax), -Math.sin(ax), Math.cos(az) * Math.cos(ax)], rate: spinRpm * 2 * Math.PI / 60, t0: contactS + CONTACT_S / 2, width: 0.09, poles: lk.marks === 'cross' ? [unit([r.n(), r.n(), r.n()]), unit([r.n(), r.n(), r.n()])] : [unit([r.n(), r.n(), r.n()])] }; if (white.marks) truth.spinMark = mark;
  const own = (s: Solid[]) => side === 1 ? s : s.map(flip);
  const clubNow = (t: number) => lk.club === false ? [] : own(clubSolids(poseAt(t), club, dress)), bodyNow = (t: number) => lk.golfer === false ? [] : own(golferSolids(poseAt(t), groundY, dress, stanceX)), ballNow = (t: number): Solid[] => { if (lk.ball === false) return []; return [sphere(gone(t) ? [0, -99, 0] : ballAt(t), BALL_R, white)]; };
  const people = (t: number) => folk.flatMap(f => face ? walker(f.across, -side * f.far, groundY, t - contactS, f.speed, f.tall, f.shirt, f.trousers, skin) : walker(f.far * 1.4, f.across, groundY, t - contactS, f.speed, f.tall, f.shirt, f.trousers, skin));
  const tee: Solid[] = teeM && lk.tee !== false && lk.ball !== false && !flat ? [rod([0, groundY - 0.01, 0], [0, -BALL_R - 0.002, 0], 0.0024, 0.0045, grey(0.7))] : [];
  // A ball on turf has blades standing in front of its lower edge, so its bottom is never a clean curve.
  const turf: Solid[] = lk.blades === false || flat || teeM > 0 || scene !== 'grass' || lk.ball === false ? [] : Array.from({ length: 46 }, () => { const a = r.range(0, 6.28), q = BALL_R * r.range(0.75, 1.9), x = q * Math.cos(a), z = q * Math.sin(a), tall = r.range(0.004, 0.012), k = r.range(0.6, 1.3); return rod([x, groundY, z], [x + r.range(-0.005, 0.005), groundY + tall, z + r.range(-0.005, 0.005)], 0.0011, 0.0005, { col: [0.13 * k, 0.22 * k, 0.06 * k] }); }), nearSide = turf.filter(q => 'a' in q && q.a[0] * fixed.w[0] + q.a[2] * fixed.w[2] < 0);
  const kept = new Map<string, Float32Array[]>();
  function planes(i: number, v: View, C3: 1 | 3) {
    const s = v.scale ?? 1, cr = v.crop ?? { x: 0, y: 0, w: W, h: Hh }, x0 = Math.floor(cr.x * s + 1e-6), y0 = Math.floor(cr.y * s + 1e-6), part = (a: number) => a < 1e-6 ? 0 : a, fx = part(cr.x * s - x0), fy = part(cr.y * s - y0), w0 = Math.max(1, Math.round(cr.w * s)), h0 = Math.max(1, Math.round(cr.h * s)), gx = Math.floor((x0 - MARGIN) / 8) * 8, gy = Math.floor((y0 - MARGIN) / 8) * 8, g: Region = { x: gx, y: gy, w: x0 + w0 + MARGIN - gx, h: y0 + h0 + MARGIN - gy, scale: s, fx, fy };
    const x = { t0: trueT[i] - E / 2, E, readout: o.readout }, key = [gx, gy, fx, fy, g.w, g.h, s, C3].join(), have = still ? kept.get(key) : undefined, buf = have ? have.map(b => b.slice()) : Array.from({ length: C3 }, () => new Float32Array(g.w * g.h));
    if (!have) { drawBackdrop(buf, g, L, x, eye, { scene, groundY, light: lit, shift: seed * 37.3, netD, grassK: 0.9 }, still); if (still) { if (kept.size > 3) kept.delete(kept.keys().next().value!); kept.set(key, buf.map(b => b.slice())); } }
    const mono = (m: Solid[]): Solid[] => C3 === 3 ? m : m.map(q => ({ ...q, m: { ...q.m, col: [0.3 * q.m.col[0] + 0.59 * q.m.col[1] + 0.11 * q.m.col[2], 0, 0] as [number, number, number] } }));
    const draw = (f: (t: number) => Solid[], tableS?: number, maxN?: number) => drawSolids(buf, g, L, x, eye, t => mono(f(t)), lit, { tableS, maxN, mark, flicker });
    const t0 = x.t0, t1 = t0 + E + (o.readout?.seconds ?? 0), hits = t0 < contactS + 2 * CONTACT_S && t1 > contactS - CONTACT_S, fine = hits ? 4e-5 : 2.5e-4, tm = (t0 + t1) / 2;
    if (lk.shadows !== false && scene !== 'plain') { // all shade goes on one mask, so overlapping shadows do not add up
      const mask = [new Float32Array(g.w * g.h).fill(1)], cast = (f: (t: number) => Solid[], tableS: number, maxN: number) => drawSolids(mask, g, L, x, eye, t => f(t).map(q => shade(q, groundY, lit)), lit, { tableS, maxN });
      cast(() => stray, 1, 1); cast(bodyNow, 2e-3, 8); cast(t => [...clubNow(t), ...ballNow(t)], fine, 60); for (const b of buf) for (let j = 0; j < b.length; j++) b[j] *= mask[0][j];
    }
    draw(people, 5e-3, 8); draw(() => stray, 1);
    const p = poseAt(tm), e = eye(tm), hd = toEye(e, M(p.head))[2], ho = toEye(e, M(p.hands))[2], hb = toEye(e, M(p.hub))[2], behind = lk.golfer !== false && (hd + ho) / 2 > hb; // the club passes behind the golfer near the top
    if (behind) draw(clubNow, fine); draw(bodyNow, 1e-3, 24); draw(() => [...tee, ...turf], 1); draw(t => behind ? ballNow(t) : [...clubNow(t), ...ballNow(t)], fine); draw(() => nearSide, 1);
    if (flicker) { const side = o.readout?.axis === 'x', G = Float32Array.from({ length: side ? g.w : g.h }, (_, l) => { const f = (l + (side ? gx + fx : gy + fy) + 0.5) / s - 0.5; return glow(flicker, trueT[i] + delay({ u: f, v: f }), E); }); for (const b of buf) for (let y = 0, j = 0; y < g.h; y++) for (let a = 0; a < g.w; a++, j++) b[j] *= G[side ? a : y]; }
    const dev = develop(buf, g, i, { blurPx: lk.blurPx ?? 0.65, noise, frozen: lk.frozen ?? 0.5, tone: lk.tone ?? 'gamma', exposure: flat ? 1 : exposure, sharpen: lk.sharpen ?? 0.7, compress: lk.compress ?? 6, seed });
    return { dev, w: w0, h: h0, dx: x0 - gx, dy: y0 - gy, gw: g.w };
  }
  const byte = (v: number) => v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
  return {
    o, times, width: W, height: Hh, fps, impactFrame, truth, project, frameCount: n,
    /** Grey frame, 0 to 255 in whole steps (fractions are kept when tone is 'linear'). */
    grey(i: number, v: View = {}): Float32Array { const { dev, w, h, dx, dy, gw } = planes(i, v, 1), a = new Float32Array(w * h), f = lk.tone === 'linear' ? (x: number) => x : byte; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = f(dev[0][(y + dy) * gw + x + dx]); return a; },
    /** Colour frame laid out like getImageData. */
    rgba(i: number, v: View = {}): Uint8ClampedArray { const { dev, w, h, dx, dy, gw } = planes(i, v, 3), a = new Uint8ClampedArray(4 * w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = 4 * (y * w + x), q = (y + dy) * gw + x + dx; a[k] = dev[0][q]; a[k + 1] = dev[1][q]; a[k + 2] = dev[2][q]; a[k + 3] = 255; } return a; },
    /** Exact 3D pose at any file time. */
    at(t: number): Pose & { ball: Vec3 } { const p = poseAt(t), q = { ...p, ball: ballAt(t) }; for (const k of ['hub', 'hands', 'grip', 'head', 'hosel', 'bend', 'toe', 'face', 'crown'] as const) q[k] = M(p[k]); return q; },
    /** Smallest window holding the ball (resting place too), clubhead or hands over some frames, kept inside the picture. */
    crop(q: { ball?: boolean; head?: boolean; hands?: boolean; from: number; to: number; pad?: number }): Crop {
      const P: XY[] = [], add2 = (s: Seen) => { for (const e of [s, ...s.ends]) if (e.u > -W && e.u < 2 * W && e.v > -Hh && e.v < 2 * Hh) P.push(e); }; if (q.ball && q.from <= impactFrame) P.push(rest);
      for (const f of frames.slice(Math.max(0, q.from), q.to + 1)) { if (q.ball) add2(f.ball); if (q.head) add2(f.head); if (q.hands) add2(f.hands); } const d = (q.pad ?? 30) + rest.d / 2, u = P.map(p => p.u), v = P.map(p => p.v), cl = (x: number, m: number) => Math.min(m, Math.max(0, x));
      const x = Math.floor(cl(Math.min(...u) - d, W - 16)), y = Math.floor(cl(Math.min(...v) - d, Hh - 16)); return { x, y, w: Math.max(16, Math.ceil(cl(Math.max(...u) + d, W)) - x), h: Math.max(16, Math.ceil(cl(Math.max(...v) + d, Hh)) - y) };
    },
  };
}
export type Shot = ReturnType<typeof makeShot>;
