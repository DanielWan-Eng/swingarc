// Test code only: a made-up 3D golfer with exactly known motion, seen through a made-up camera with realistic landmark faults.
// X = toward the target, Y = up, Z = from the golfer toward the ball, metres. Built right-handed; a left-hander is its mirror image.
import { INDEX, JOINTS, LANDMARK_SD_M, named, partOf, type Hand, type Joint, type PoseFrame, type PosePoint, type View } from '../landmarks';
export type V3 = [number, number, number];
const D = Math.PI / 180, add = (a: V3, b: V3, k = 1): V3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]], sub = (a: V3, b: V3) => add(a, b, -1), dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V3) => Math.sqrt(dot(a, a)), mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k], unit = (a: V3) => mul(a, 1 / len(a)), cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mid = (a: V3, b: V3) => mul(add(a, b), 0.5);
export function random(seed: number) {
  let a = seed >>> 0; const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); return { u, n, range: (lo: number, hi: number) => lo + (hi - lo) * u() };
}
export interface Golfer {
  hand: Hand; size: number; hold: number; back: number; down: number; onset: number; settle: number; lead: number; // seconds; onset and settle = how gently the backswing starts and stops (2 = steady push); lead = body starts down this much before the hands
  armTop: number; armHit: number; plane: number; elbowTop: number; elbowHit: number; elbowThrough: number; overTop: number; shoulderTop: number; shoulderHit: number; hipTop: number; hipHit: number;
  bend: number; bendTop: number; bendHit: number; side: number; sideTop: number; sideHit: number; swayTop: number; swayHit: number; thrustHit: number; riseHit: number; headTop: number; headHit: number; stance: number; crouch: number; shoulderTilt: number; wing: number; // wing: where a bent lead elbow points after impact, 0 = behind the golfer (hidden from the front), 1 = up and out (seen)
}
export const golfer = (seed: number, o: Partial<Golfer> = {}): Golfer => { const r = random(seed ^ 0x51ed), R = r.range; return {
  hand: r.u() < 0.3 ? 'left' : 'right', size: R(0.9, 1.1), hold: R(0.35, 0.7), back: R(0.65, 1.05), down: R(0.21, 0.33), onset: R(2, 3), settle: R(1.7, 2.7), lead: R(0.01, 0.06), armTop: R(-145, -112), armHit: R(3, 9), plane: R(16, 28), elbowTop: R(4, 45), elbowHit: R(2, 14), elbowThrough: R(10, 60), overTop: R(-0.05, 0.14),
  shoulderTop: R(70, 108), shoulderHit: R(-32, -5), hipTop: R(28, 58), hipHit: R(-48, -15), bend: R(28, 42), bendTop: R(-6, 4), bendHit: R(-16, 5), side: R(1, 9), sideTop: R(-8, 14), sideHit: R(8, 26), swayTop: R(-0.11, 0.03), swayHit: R(0.02, 0.18), thrustHit: R(-0.02, 0.11), riseHit: R(-0.01, 0.06), headTop: R(-0.1, 0.03), headHit: R(-0.09, 0.05), stance: R(0.36, 0.58), crouch: R(0.02, 0.055), shoulderTilt: R(2, 12), wing: R(0, 1), ...o }; };
/** Smooth curve through (time, value) marks that never overshoots them. */
function through(T: number[], Y: number[]) {
  const n = T.length, d = T.slice(1).map((t, i) => (Y[i + 1] - Y[i]) / (t - T[i])), m = T.map((_, i) => i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return (t: number) => { if (t <= T[0]) return Y[0]; if (t >= T[n - 1]) return Y[n - 1]; let i = 0; while (t > T[i + 1]) i++; const h = T[i + 1] - T[i], u = (t - T[i]) / h; return (1 + 2 * u) * (1 - u) ** 2 * Y[i] + u * (1 - u) ** 2 * h * m[i] + u * u * (3 - 2 * u) * Y[i + 1] + u * u * (u - 1) * h * m[i + 1]; };
}
/** Middle joint of a two-bone limb, bent toward `pole`. */
function hinge(a: V3, c: V3, l1: number, l2: number, pole: V3): V3 { const v = sub(c, a), d = Math.min(len(v), (l1 + l2) * 0.9999), e = unit(v), x = (d * d + l1 * l1 - l2 * l2) / (2 * d), p = unit(sub(pole, mul(e, dot(pole, e)))); return add(add(a, e, x), p, Math.sqrt(Math.max(0, l1 * l1 - x * x))); }
export type Body = Record<Joint, V3> & { club: V3 };
export interface Swing { g: Golfer; at: (t: number) => Body; start: number; top: number; hit: number; end: number }
export function swing(g: Golfer): Swing {
  const start = g.hold, top = start + g.back, hit = top + g.down, end = hit + 0.95, bodyTop = top - g.lead, K = g.size;
  const k = (topV: number, hitV: number, endV: number, a = 0) => through([start - 1, start, bodyTop, hit, hit + 0.45, end + 1], [a, a, topV, hitV, endV, endV]), ease = (u: number) => u ** g.onset / (u ** g.onset + (1 - u) ** g.settle);
  const hipTurn = k(g.hipTop, g.hipHit, -88), chestTurn = k(g.shoulderTop, g.shoulderHit, -105), sway = k(g.swayTop, g.swayHit, g.swayHit + 0.05), thrust = k(g.thrustHit * 0.1, g.thrustHit, g.thrustHit + 0.05), rise = k(-0.01, g.riseHit, 0.07), bend = k(g.bend + g.bendTop, g.bend + g.bendHit, 5, g.bend), side = k(g.sideTop, g.sideHit, 6, g.side), headX = k(g.headTop, g.headHit, 0.1), roll = k(4, g.shoulderTilt + 6, 0, g.shoulderTilt);
  const elbow = through([start - 1, start, top, hit, hit + 0.16, hit + 0.5, end + 1], [6, 6, g.elbowTop, g.elbowHit, g.elbowThrough, 75, 75]), over = through([start, top, top + 0.55 * g.down, hit, end], [0, 0, g.overTop, 0, 0]), cock = through([start - 1, start, start + 0.12, top, top + 0.45 * g.down, hit, hit + 0.12, hit + 0.5, end + 1], [0, 0, -8, -95, -88, 0, 25, 95, 95]);
  const arm = (t: number) => { if (t <= start) return 0; if (t < top) return g.armTop * ease((t - start) / g.back); const full = g.armTop - g.armHit; if (t <= hit) return g.armHit + full * (1 - ((t - top) / g.down) ** 1.95); const rate = -full * 1.95 / g.down, tau = 0.17; return g.armHit + 0.8 * rate * tau * (1 - Math.exp(-(t - hit) / tau)); };
  const heel = through([0, hit - 0.02, hit + 0.45, end + 1], [0, 0, 0.13, 0.13]);
  const at0 = (t: number): Body => {
    const hipY = (0.92 - g.crouch) * K + rise(t), hips: V3 = [sway(t), hipY, -0.12 * K + thrust(t)], S = unit([-Math.tan(side(t) * D), 1, Math.tan(bend(t) * D)]);
    const axis = (yaw: number, up: V3, tilt: number) => { const u = unit(sub([1, 0, 0], mul(up, up[0]))), f = cross(u, up), v = add(mul(u, Math.cos(yaw * D)), f, Math.sin(yaw * D)); return add(mul(v, Math.cos(tilt * D)), up, Math.sin(tilt * D)); }; // f points at the ball
    const pelvis = axis(hipTurn(t), unit([0, 1, 0.2]), side(t) * 0.35), chest = axis(chestTurn(t), S, roll(t)), J = {} as Body;
    J.leadHip = add(hips, pelvis, 0.115 * K); J.trailHip = add(hips, pelvis, -0.115 * K); const neck = add(hips, S, 0.5 * K);
    J.leadShoulder = add(neck, chest, 0.18 * K); J.trailShoulder = add(neck, chest, -0.18 * K);
    const N0 = 0.5 * K, h0: V3 = [-Math.tan(g.side * D) * N0 * 0.8, (0.92 - g.crouch) * K + N0 * Math.cos(g.bend * D) + 0.2 * K, -0.12 * K + N0 * Math.sin(g.bend * D) + 0.09 * K], head: V3 = [h0[0] + headX(t), h0[1] + 0.6 * rise(t) - 0.02 * Math.sin(Math.min(1, Math.max(0, (t - start) / g.back)) * Math.PI), h0[2] + 0.4 * thrust(t)];
    const hy = 0.25 * chestTurn(t), hd = axis(hy, unit([0, 1, 0.5]), 0), hf = cross(hd, unit([0, 1, 0.5]));
    J.leadEar = add(head, hd, 0.075); J.trailEar = add(head, hd, -0.075); J.nose = add(add(head, hf, 0.1), [0, -0.02, 0]); J.leadEye = add(add(head, hf, 0.08), hd, 0.03); J.trailEye = add(add(head, hf, 0.08), hd, -0.03);
    const a = arm(t) * D, e2: V3 = [0, -Math.cos(g.plane * D), Math.sin(g.plane * D)], dir = (x: number) => add(mul([1, 0, 0], Math.sin(x)), e2, Math.cos(x)), la = 0.28 * K, lf = 0.25 * K, b = elbow(t) * D, reach = Math.sqrt(la * la + lf * lf + 2 * la * lf * Math.cos(b));
    J.leadWrist = add(add(J.leadShoulder, dir(a), reach), [0, 0, 1], over(t)); const w1 = g.wing * Math.min(1, Math.max(0, (t - hit) / 0.05)); J.leadElbow = hinge(J.leadShoulder, J.leadWrist, la, lf, add(mul(add(chest, [0, -0.6, 0]), 1 - w1), [0.3, 1, 0], w1));
    const w = (arm(t) + cock(t)) * D, shaft = dir(w), across = unit(cross(shaft, [0, 0.3, 1])), grip = add(add(J.leadWrist, shaft, 0.045), dir(a), 0.03);
    J.trailWrist = add(add(grip, shaft, 0.03), across, -0.05); J.club = add(grip, shaft, 1.02);
    J.leadIndex = add(grip, across, 0.02); J.leadPinky = add(add(grip, shaft, -0.05), across, 0.03); J.leadThumb = add(grip, across, -0.03); J.trailIndex = add(add(grip, shaft, 0.09), across, -0.02); J.trailPinky = add(add(grip, shaft, 0.04), across, 0.03); J.trailThumb = add(add(grip, shaft, 0.08), across, 0.03);
    J.trailElbow = hinge(J.trailShoulder, J.trailWrist, la, lf, add([0, -1, 0], chest, -0.5));
    const lift = heel(t), half = g.stance / 2;
    J.leadAnkle = [half, 0.09, -0.02]; J.trailAnkle = [-half + lift * 0.6, 0.09 + lift, -0.02]; for (const s of ['lead', 'trail'] as const) { const A = J[named(s, 'ankle')], out = s === 'lead' ? 1 : -1; J[named(s, 'heel')] = add(A, [-0.02 * out, -0.05, -0.05]); J[named(s, 'toe')] = add(A, [0.06 * out, s === 'trail' ? -0.06 - lift * 0.9 : -0.06, 0.17]); J[named(s, 'knee')] = hinge(J[named(s, 'hip')], A, 0.43 * K, 0.42 * K, unit([0.35 * out, 0, 1])); }
    return J;
  };
  const flip = (p: V3): V3 => [-p[0], p[1], p[2]];
  return { g, start, top, hit, end, at: t => { const b = at0(t); return g.hand === 'right' ? b : Object.fromEntries(Object.entries(b).map(([n, p]) => [n, flip(p)])) as Body; } };
}
export interface Camera { view: View; w: number; h: number; f: number; distance: number; height: number; yaw: number; pitch: number; roll: number; aimX: number }
export const camera = (view: View, seed: number, o: Partial<Camera> = {}): Camera => { const r = random(seed ^ 0xca3), R = r.range, up = r.u() < 0.6, distance = R(3, 5.5), height = R(0.8, 1.4), size = 1920; return { view, w: up ? 1080 : 1920, h: up ? 1920 : 1080, f: size / 2 / Math.tan(R(64, 72) * D / 2), distance, height, yaw: 5 * r.n(), pitch: Math.atan2(height - 0.95, distance) / D + 1.5 * r.n(), roll: 1.0 * r.n(), aimX: 0.12 * r.n(), ...o }; };
/** Picture position, distance and view axes. Face on: stands past the ball looking back at the golfer. Down the line: stands behind, looking at the target. */
export function lens(c: Camera, hand: Hand) {
  const m = hand === 'right' ? 1 : -1, base: V3 = c.view === 'face_on' ? [0, 0, -1] : [m, 0, 0], y = c.yaw * D, p = c.pitch * D, flat: V3 = [base[0] * Math.cos(y) - base[2] * Math.sin(y), 0, base[0] * Math.sin(y) + base[2] * Math.cos(y)], F: V3 = [flat[0] * Math.cos(p), -Math.sin(p), flat[2] * Math.cos(p)], R0 = unit(cross(F, [0, 1, 0])), U0 = cross(R0, F), a = c.roll * D, R = add(mul(R0, Math.cos(a)), U0, Math.sin(a)), U = cross(R, F), E = add(add([0, c.height, c.view === 'face_on' ? 0 : 0.25], flat, -c.distance), R0, c.aimX);
  const cam = (q: V3): V3 => { const v = sub(q, E); return [dot(v, R), dot(v, U), dot(v, F)]; };
  return { project: (q: V3) => { const v = cam(q); return { x: c.w / 2 + c.f * v[0] / v[2], y: c.h / 2 - c.f * v[1] / v[2], z: v[2] }; }, cam };
}
export interface Faults { scale: number; jitter: number; drop: number; swaps: number; tail: number; lost: number } // scale = landmark error compared with LANDMARK_SD_M; tail > 0 = now and then far worse than usual
export const CLEAN: Faults = { scale: 0, jitter: 0, drop: 0, swaps: 0, tail: 0, lost: 0 }, REAL: Faults = { scale: 1, jitter: 0.005, drop: 0.03, swaps: 2.5, tail: 0.15, lost: 1.5 };
/** What the pose model would report: a fixed error per joint, an error that drifts with the pose, shaking that lasts a few frames, worse when hidden or blurred, swapped sides, lost joints and lost pictures. */
export function film(s: Swing, c: Camera, seed: number, o: { fps?: number; faults?: Faults; from?: number; to?: number; every?: (t: number) => number; jitterMs?: number } = {}) {
  const F = o.faults ?? REAL, fps = o.fps ?? 240, r = random(seed ^ 0xf11), L = lens(c, s.g.hand), idx = INDEX(s.g.hand), frames: PoseFrame[] = [], phase = r.u() / fps, from = o.from ?? 0, to = o.to ?? s.end, kind = r.range(0.6, 1.4) * F.scale;
  const heavy = () => r.n() * (r.u() < F.tail ? 1.8 : 1), E = Object.fromEntries(JOINTS.map(j => { const sd = LANDMARK_SD_M[partOf(j)] * kind; return [j, { fixed: [0.75 * sd * heavy(), 0.75 * sd * heavy()], waves: [0, 1].map(() => [0, 1, 2].map(() => [0.38 * sd * r.n(), r.range(1.5, 5), r.range(0, 6.3)])), shake: [0, 0], world: [0.03 * F.scale * r.n(), 0.03 * F.scale * r.n(), 0.05 * F.scale * r.n()] }]; }));
  const bursts = (count: number, lo: number, hi: number) => Array.from({ length: Math.round(count * r.u() * 2) }, () => { const a = r.range(from, to); return { a, b: a + r.range(lo, hi), j: Math.floor(r.u() * JOINTS.length), low: r.u() < 0.5 }; }), swaps = bursts(F.swaps, 0.008, 0.07), lost = bursts(F.lost, 0.02, 0.12), depth = F.scale ? r.range(0.65, 1.05) : 1;
  let i = 0, before = -1; const step = o.every ?? (() => 1), times: number[] = [];
  for (let n = 0; from + phase + n / fps < to; n++) {
    const t = from + phase + n / fps + (o.jitterMs ?? 0) * 1e-3 * (r.u() - 0.5); times.push(t); if (before >= 0 && n - before < step(t)) continue; before = n; i++;
    const B = s.at(t), B2 = s.at(t + 0.001), hip = L.cam(mid(B.leadHip, B.trailHip)), image: PosePoint[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 })), world: PosePoint[] = image.map(p => ({ ...p, z: 0 })), dtPrev = step(t) / fps, rho = Math.exp(-dtPrev / 0.008);
    const progress = Math.min(1, Math.max(0, (t - s.start) / (s.end - s.start)));
    for (const j of JOINTS) {
      const q = L.project(B[j]), q2 = L.project(B2[j]), e = E[j], ppm = c.f / q.z, far = c.view === 'down_the_line' && j.startsWith('lead') ? 1.8 : c.view === 'face_on' && j === 'trailShoulder' && Math.abs(t - s.top) < 0.15 ? 1.5 : 1, blur = Math.hypot(q2.x - q.x, q2.y - q.y) * 2; // streak in a 2 ms exposure
      const jit = F.jitter * (partOf(j) === 'hip' ? 1.3 : 1) * far * ppm; e.shake = e.shake.map(v => rho * v + Math.sqrt(1 - rho * rho) * jit * heavy());
      const off = [0, 1].map(k => (e.fixed[k] + e.waves[k].reduce((a, [A, w, p]) => a + A * Math.sin(w * progress * 2 * Math.PI / 2 + p), 0)) * far * ppm + e.shake[k] + (F.scale ? 0.12 * blur * r.n() : 0)), hidden = lost.some(b => JOINTS[b.j] === j && t > b.a && t < b.b);
      image[idx[j]] = { x: q.x + off[0], y: q.y + off[1], visibility: hidden ? 0.1 : far > 1.5 ? 0.6 : 0.95 };
      const w = L.cam(B[j]); world[idx[j]] = { x: w[0] - hip[0] + e.world[0], y: -(w[1] - hip[1]) + e.world[1], z: depth * (w[2] - hip[2]) + e.world[2], visibility: 0.9 };
    }
    for (const b of swaps) if (t > b.a && t < b.b) for (const pair of b.low ? [[23, 24], [25, 26], [27, 28], [29, 30], [31, 32]] : [[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22]]) for (const A of [image, world]) [A[pair[0]], A[pair[1]]] = [A[pair[1]], A[pair[0]]];
    frames.push(F.drop && r.u() < F.drop ? { t, image: null, world: null } : { t, image, world });
  }
  return { frames, times, lens: L };
}
/** Every answer straight from the 3D joints. x is toward the target for either hand. */
export function truth(s: Swing, hand = s.g.hand) {
  const m = hand === 'right' ? 1 : -1, at = (t: number) => { const b = s.at(t); return Object.fromEntries(Object.entries(b).map(([k, p]) => [k, [m * p[0], p[1], p[2]]])) as unknown as Body; }, deg = 1 / D;
  const M = (t: number) => { const b = at(t), hips = mid(b.leadHip, b.trailHip), neck = mid(b.leadShoulder, b.trailShoulder), head = mid(b.leadEar, b.trailEar), sp = sub(neck, hips), line = (l: V3, r: V3) => { const d = sub(l, r); return { turn: Math.atan2(d[2], d[0]) * deg, tilt: Math.asin(d[1] / len(d)) * deg }; }, angle = (a: V3, o: V3, c: V3) => Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(a, o)), unit(sub(c, o)))))) * deg;
    return { b, hips, neck, head, side: Math.atan2(-sp[0], sp[1]) * deg, bend: Math.atan2(sp[2], sp[1]) * deg, shoulders: line(b.leadShoulder, b.trailShoulder), pelvis: line(b.leadHip, b.trailHip), leadArm: 180 - angle(b.leadShoulder, b.leadElbow, b.leadWrist), trailKnee: 180 - angle(b.trailHip, b.trailKnee, b.trailAnkle), leadKnee: 180 - angle(b.leadHip, b.leadKnee, b.leadAnkle), hipBend: Math.atan2(sp[2], sp[1]) * deg + Math.atan2(b.trailKnee[2] - b.trailHip[2], b.trailHip[1] - b.trailKnee[1]) * deg }; };
  const cross0 = (f: (t: number) => number, a: number, b: number) => { let lo = a, was = f(a); for (let t = a + 0.004; t <= b; t += 0.004) { const v = f(t); if (was * v <= 0 && was !== v) return lo + 0.004 * was / (was - v); was = v; lo = t; } return null; }, arm = (t: number) => { const b = s.at(t); return b.leadWrist[1] - b.leadShoulder[1]; };
  const hands = (t: number) => { const b = s.at(t); return HAND_JOINTS.reduce((p, j) => add(p, b[j], 1 / HAND_JOINTS.length), [0, 0, 0] as V3); }, speed = (t: number) => len(sub(hands(t + 5e-4), hands(t - 5e-4))) / 1e-3;
  let peak = 0; for (let t = s.top; t < s.hit + 0.05; t += 0.002) peak = Math.max(peak, speed(t)); let finish = s.hit + 0.1; while (speed(finish) > 0.08 * peak && finish < s.end + 1) finish += 0.001;
  let turnBack = s.hit - 0.1; const rising = (t: number) => hands(t + 5e-4)[1] - hands(t - 5e-4)[1]; while (turnBack > s.start + 0.2 && rising(turnBack) < 0) turnBack -= 0.001; // spec: the hands' last change from up to down
  return { at: M, top: turnBack, hands, speed, armBack: cross0(arm, s.start + 0.05, s.top), armDown: cross0(arm, s.top, s.hit), armThrough: cross0(arm, s.hit, s.end), finish };
}
export const HAND_JOINTS: Joint[] = ['leadWrist', 'trailWrist', 'leadIndex', 'trailIndex', 'leadPinky', 'trailPinky', 'leadThumb', 'trailThumb'];
export const scaleAt = (c: Camera, ballZ = 0.72) => { const z = c.view === 'face_on' ? c.distance - ballZ : c.distance + 0.1; return { metresPerPixel: z / c.f, cameraDistanceM: z }; }; // scale at the ball, as the ball size gives it
