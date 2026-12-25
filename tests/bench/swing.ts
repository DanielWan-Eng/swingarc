// A 3D golfer: a real two-link swing (arms and club) worked out from forces, in a tilted plane, then timed to the wanted club speed.
// Worked out right-handed; a left-hander is the mirror image. Origin: centre of the resting ball.
import type { Vec3 } from '../../engine/flight/fly';
import { MPH } from '../../engine/flight/fly';
import { add, cross, mul, RAD, turn, unit } from './camera';
export type ClubKind = 'driver' | 'wood' | 'iron' | 'wedge';
/** Head half-sizes in metres: heel to toe, face to back, height. L: hands to middle of the head. */
export const CLUB = {
  driver: { L: 1.05, half: [0.060, 0.055, 0.031], plane: 50, loft: 12, smash: 1.47, launch: 11, spin: 2600, attack: 0, mph: 105 },
  wood: { L: 0.99, half: [0.050, 0.042, 0.021], plane: 53, loft: 16, smash: 1.45, launch: 10, spin: 3600, attack: -2.5, mph: 98 },
  iron: { L: 0.87, half: [0.040, 0.013, 0.026], plane: 58, loft: 30, smash: 1.33, launch: 17, spin: 7000, attack: -4, mph: 85 },
  wedge: { L: 0.82, half: [0.039, 0.014, 0.029], plane: 61, loft: 44, smash: 1.18, launch: 28, spin: 9200, attack: -4.5, mph: 74 },
} as const;
export const CONTACT_S = 0.00045, BALL_R = 0.021335;
export interface SwingInput { club: ClubKind; clubMph: number; attackDeg: number; pathDeg: number; faceDeg: number; planeDeg: number; leanDeg: number; lagM: number; droopM: number; swayM: number; armM: number; topArmDeg: number; cockDeg: number; tempo: number; closeDegS: number; strike: [number, number]; keepSpeed: number }
export interface Pose { hub: Vec3; hands: Vec3; grip: Vec3; head: Vec3; hosel: Vec3; bend: Vec3; toe: Vec3; face: Vec3; crown: Vec3; arm: number; club: number }
const ease = (u: number) => { const x = Math.min(1, Math.max(0, u)); return x * x * x * (x * (6 * x - 15) + 10); }, DT = 4e-4;
/** Swing down from the top. The shoulders pull hard early and ease off late; the wrist stays cocked until `release`, then swings out with a small push. */
function down(i: SwingInput, La: number, Lc: number, end: number, release: number, push: number) {
  const m = 0.4, lc = 0.72 * Lc, I2 = 0.27 * (Lc / 1.05) ** 2, a11 = 2.3 + m * La * La, b = m * La * lc, cock = i.cockDeg * RAD, S: number[][] = [];
  let a = -i.topArmDeg * RAD, c = a - cock, wa = 0, wc = 0, free = false;
  const acc = (a: number, c: number, wa: number, wc: number, T: number, tw: number) => { const C = b * Math.cos(c - a), s = b * Math.sin(c - a), p = T - tw + s * wc * wc, q = tw - s * wa * wa, D = a11 * I2 - C * C; return [(p * I2 - q * C) / D, (a11 * q - C * p) / D]; };
  for (let n = 0; n < 6000; n++) {
    if (c >= end) { const p = S[S.length - 1], f = (end - p[1]) / (c - p[1]); S.push([a, c, wa, wc].map((x, j) => p[j] + f * (x - p[j]))); return { S, last: f * DT }; } // stop exactly at the ball
    S.push([a, c, wa, wc]);
    const T = 230 * Math.min(1, 0.35 + n * DT / 0.06) * (1 - 0.45 * ease((a + 1.6) / 1.2)), tw = 230 * push; free ||= a >= release;
    if (!free) { const w = T / (a11 + 2 * b * Math.cos(cock) + I2); a += DT * wa + DT * DT / 2 * w; c = a - cock; wa += DT * w; wc = wa; continue; }
    const k1 = acc(a, c, wa, wc, T, tw), k2 = acc(a + DT / 2 * wa, c + DT / 2 * wc, wa + DT / 2 * k1[0], wc + DT / 2 * k1[1], T, tw); // midpoint rule
    a += DT * (wa + DT / 2 * k1[0]); c += DT * (wc + DT / 2 * k1[1]); wa += DT * k2[0]; wc += DT * k2[1];
  }
  return { S, last: DT };
}
function build(i: SwingInput) {
  const K = CLUB[i.club], La = i.armM, Lc = K.L, be = i.planeDeg * RAD, sb = Math.sin(be), cb = Math.cos(be);
  const de = Math.asin(Math.sin(i.attackDeg * RAD) / sb), psi = i.pathDeg * RAD + Math.atan(Math.tan(de) * cb); // tilt of the arc at the ball, and where the whole plane points
  const h: Vec3 = [Math.cos(psi), 0, Math.sin(psi)], g: Vec3 = [Math.sin(psi), 0, -Math.cos(psi)], s = add(mul(g, cb), [0, 1, 0], sb), nrm = cross(h, s);
  const inPlane = (a: number, L: number): Vec3 => add(mul(h, L * Math.sin(a)), s, -L * Math.cos(a));
  // The club angle at the ball depends on how far the hands lead; find the release that gives the wanted lead and the wanted arc tilt.
  let end = de, push = 0.1, S: number[][] = [], fi: number[] = [], last = DT;
  for (let round = 0; round < 4; round++) {
    const top = -i.topArmDeg * RAD; for (; push < 0.4; push += 0.03) { const { S } = down(i, La, Lc, end, top, push), f = S[S.length - 1]; if (f[0] - f[1] < i.leanDeg * RAD) break; } let lo = top, hi = 0; for (let n = 0; n < 18; n++) { const m = (lo + hi) / 2; ({ S, last } = down(i, La, Lc, end, m, push)); fi = S[S.length - 1]; if (fi[0] - fi[1] < i.leanDeg * RAD) lo = m; else hi = m; }
    const vh = La * fi[2] * Math.cos(fi[0]) + Lc * fi[3] * Math.cos(fi[1]), vs = La * fi[2] * Math.sin(fi[0]) + Lc * fi[3] * Math.sin(fi[1]); end += de - Math.atan2(vs, vh);
  }
  const N = S.length - 1, raw = (N - 1) * DT + last, [ai, ci, wai, wci] = fi, pause = 0.12 * raw, back = raw * i.tempo - pause, start = -raw - pause - back, /* the pause at the top counts as backswing: the top is when the club starts down */ a0 = ci - 0.02, over = CONTACT_S;
  const mid = (t: number): number[] => { const k = Math.min(N - 1, Math.floor(t / DT)), d = k === N - 1 ? last : DT, u = Math.min(1, (t - k * DT) / d), p = S[k], q = S[k + 1], g = (i: number) => { const h1 = u * u * (3 - 2 * u); return p[i] * (1 - h1) + q[i] * h1 + d * (u * (1 - u) ** 2 * p[i + 2] + u * u * (u - 1) * q[i + 2]); }; return [g(0), g(1), p[2] + u * (q[2] - p[2]), p[3] + u * (q[3] - p[3])]; };
  let k = 1; // clock scale: how much faster the real swing runs than the raw one
  const ta = 2.55 / wai, tc = 3.6 / (i.keepSpeed * wci);
  const angles = (t: number): number[] => { // raw clock, contact at 0: arm, club, their rates
    if (t <= start) return [a0, a0, 0, 0];
    if (t < -raw - pause) { const u = ease((t - start) / back); return [a0 + (S[0][0] - a0) * u, a0 + (S[0][1] - a0) * u, 0, 0]; }
    if (t < -raw) return S[0]; if (t <= 0) return mid(t + raw);
    const c0 = over * k, lost = (1 - i.keepSpeed) * wci, w = Math.min(t, c0), v = Math.max(0, t - c0), ec = Math.exp(-v / tc), ea = Math.exp(-t / ta); // the ball takes its share of clubhead speed during contact
    return [ai + wai * ta * (1 - ea), ci + wci * w - lost * w * w / (2 * c0) + i.keepSpeed * wci * tc * (1 - ec), wai * ea, (wci - lost * w / c0) * ec];
  };
  const face0: Vec3 = [Math.cos(i.faceDeg * RAD), 0, Math.sin(i.faceDeg * RAD)], toe0: Vec3 = [-face0[2], 0, face0[0]], up0: Vec3 = [0, 1, 0];
  let hub0: Vec3 = [0, 0, 0];
  const pose = (time: number): Pose => {
    const t = time * k, [a, c, , wc] = angles(t), top = -raw - pause / 2, u = Math.min(1, Math.max(0, (t + raw) / raw)), after = Math.max(0, t);
    const bend = (-i.lagM * 16 * u * u * (1 - u) ** 2 + 0.35 * i.lagM * u ** 4) * Math.exp(-after / 0.05), droop = i.droopM * (t <= 0 ? (wc / wci) ** 2 : Math.exp(-after / 0.05));
    const e: Vec3 = add(mul(h, Math.cos(c)), s, Math.sin(c)), B = add(mul(e, bend), nrm, -droop); // sideways in the plane, and toe down out of it
    const hub = add(add(hub0, [1, 0, 0], i.swayM * ease((t - top) / (2.2 * raw))), [0, 1, 0], i.swayM * 0.5 * (ease((t + 0.35 * raw) / (1.1 * raw)) - ease((t - top) / (0.6 * raw)))), hands = add(hub, inPlane(a, La)), head = add(add(hands, inPlane(c, Lc)), B);
    const q = i.closeDegS / k / 90, roll = 90 * RAD * (t >= 0 ? 1 - Math.exp(-q * t) : t > top ? -(1 - Math.exp(q * t)) : -(1 - Math.exp(q * top)) * ease((t - start) / back)); // the face opens going back and closes through the ball
    const R = (v: Vec3) => { const x = turn(v, nrm, c - ci); return turn(x, unit(inPlane(c, 1)), -roll); }, toe = R(toe0), face = R(face0), crown = R(up0);
    const hosel = add(add(head, toe, -0.8 * K.half[0]), crown, 0.7 * K.half[2]), along = unit(add(hosel, hands, -1));
    return { hub, hands, grip: add(hands, along, -0.11), head, hosel, bend: B, toe, face, crown, arm: a, club: c };
  };
  // Put the face on the ball at contact, then set the clock so the clubhead has the wanted speed there (twice: bend and sway add a little).
  const meet = add(add(mul(face0, -(BALL_R + K.half[1])), toe0, i.strike[0]), up0, i.strike[1]);
  const speed = () => { const e = 2e-5, a = pose(-2 * e).head, b = pose(-e).head, c = pose(-1e-12).head; return [0, 1, 2].map(j => (3 * c[j] - 4 * b[j] + a[j]) / (2 * e)) as Vec3; };
  hub0 = add(meet, pose(0).head, -1); for (let n = 0; n < 4; n++) k *= i.clubMph * MPH / Math.hypot(...speed());
  const v = speed(), hv = (() => { const a = pose(-1e-5).hands, b = pose(0).hands; return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 1e-5; })(), sp = Math.hypot(...v);
  return { pose, vel: v, clubMph: sp / MPH, handMph: hv / MPH, attackDeg: Math.asin(v[1] / sp) / RAD, pathDeg: Math.atan2(v[2], v[0]) / RAD, downswingS: raw / k, startS: start / k, topS: -raw / k, topFromS: (-raw - pause) / k };
}
/** Body sway and shaft bend nudge the path a little, so ask again with that taken off. The truth is always read from the finished motion. */
export function makeSwing(i: SwingInput) {
  let s = build(i), a = i.attackDeg, p = i.pathDeg; for (let n = 0; n < 3; n++) { a += i.attackDeg - s.attackDeg; p += i.pathDeg - s.pathDeg; s = build({ ...i, attackDeg: a, pathDeg: p }); } return s;
}
export type Swing = ReturnType<typeof makeSwing>;
