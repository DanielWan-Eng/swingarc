// Spin worked out from a glancing hit. Ordinary phone video cannot see spin, so this is an estimate with a wide, checked range.
// The club comes in at the attack angle, the face points up at the dynamic loft. The angle between them (spin loft) makes the
// ball roll up the face: spin = grip x ball speed x sin(spin loft). The ball leaves close to the face, short of it by a share k:
// launch = attack + (1 - k) x spin loft + strike height. We see launch and speed, sometimes attack, never loft or strike height,
// so those are unknowns with a usual size, and what is seen narrows them (Gaussian conditioning).
// Trends and middle values come from published TrackMan averages of many golfers; spreads from single golfers and shots (tests/data/spin-launch.json,
// trackman-shots.json "fit"). One golfer who spins it less than the averages widens the spread, he does not move the middle: that holds for every club.
import type { Club } from '../quality/clubs';
const RAD = Math.PI / 180;
/** Spreads are 1 sd, golfer-to-golfer and shot-to-shot together. strike: a usual change in strike height, in degrees of launch and share of spin. */
interface Kind { k: number; loftSd: number; attackSd: number; strikeDeg: number; strikeSpin: number; gripSd: number; ownSd: number; loft: number; attack: number; grip: number }
const KIND: Record<'driver' | 'wood' | 'iron', Kind> = { // loft, attack, grip: change per unit of ln(ball speed / usual)
  driver: { k: 0.149, loftSd: 2.465, attackSd: 2.563, strikeDeg: 1.226, strikeSpin: 0.066, gripSd: 0.274, ownSd: 0.13, loft: -11.81, attack: 4.44, grip: -0.777 },
  iron: { k: 0.25, loftSd: 3.091, attackSd: 1.681, strikeDeg: 1.061, strikeSpin: 0.021, gripSd: 0.264, ownSd: 0.08, loft: -10.84, attack: -6, grip: -0.123 },
  wood: { k: 0.2, loftSd: 2.8, attackSd: 2.1, strikeDeg: 1.14, strikeSpin: 0.044, gripSd: 0.27, ownSd: 0.11, loft: -11, attack: -4, grip: -0.4 }, // halfway between the two: no single shots were available to check it
};
const kindOf = (c: Club) => c === 'driver' ? 'driver' : /iron|wedge/.test(c) ? 'iron' : 'wood';
// PGA Tour 2023 ball mph, launch, spin; attack angle published for driver and 6-iron (older table: 9-iron -4.7, wedge -5.0), other irons on that line, woods assumed
const TOUR: Record<Club, [number, number, number, number]> = {
  driver: [171, 10.4, 2545, -0.9], '3-wood': [162, 9.3, 3663, -3], '5-wood': [156, 9.7, 4322, -3.2], hybrid: [149, 10.2, 4587, -3.3], '4-iron': [140, 10.8, 4782, -3], '5-iron': [135, 11.9, 5280, -3.35],
  '6-iron': [130, 14, 6204, -3.7], '7-iron': [123, 16.1, 7124, -4.05], '8-iron': [118, 17.8, 8078, -4.4], '9-iron': [112, 20, 8793, -4.75], 'pitching-wedge': [104, 23.7, 9316, -5.1],
};
function usual(club: Club, ballMph: number) {
  const K = KIND[kindOf(club)], [mph, launch, rpm, att] = TOUR[club], raw = Math.log(ballMph / mph), v = Math.max(-0.6, Math.min(0.2, raw)); // trends are held flat outside the speeds in the data
  let loft = (launch - att) / (1 - K.k), attack = att, grip = Math.log(rpm / mph / Math.sin(loft * RAD));
  if (club === 'driver') { loft = 12.84; attack = 0.01; grip = 4.226; } // straight-line fits to 12 published driver averages, tour to 15 handicap
  return { K, loft: loft + K.loft * v, attack: attack + K.attack * v, grip: grip + K.grip * v, beyond: Math.abs(raw - v) };
}
export interface SpinInput {
  club: Club; ballMph: number; launchDeg?: number | null; launchSd?: number; /** club direction at the hit, + is upward */ attackDeg?: number | null; attackSd?: number;
  /** the golfer's own launch monitor average with this club */ ownSpinRpm?: number;
}
export interface SpinEstimate {
  rpm: number; low: number; high: number; /** 1 sd of ln(spin) */ sdLog: number; /** how ln(spin) moves with an error in launch, per degree, and what is left over: used when carry is worked out */ perLaunchDeg: number;
  spinLoftDeg: number | null; from: 'estimated' | 'typed' | 'flight'; assumptions: string[];
}
/** One shot in twenty is a mishit with three times the usual spread, so 95% needs 2.2 sd, not 1.96. */
export const WIDE = 2.2;
export const spinRange = (rpm: number, sdLog: number) => ({ low: rpm * Math.exp(-WIDE * sdLog), high: rpm * Math.exp(WIDE * sdLog) });
/** A typed average more than this many times off the club's own estimate is a typing slip. Even the worst real mishit here is 2.5 times off. */
const SLIP = 3;
export function estimateSpin(i: SpinInput): SpinEstimate {
  const e = fromClub(i), K = KIND[kindOf(i.club)], own = i.ownSpinRpm; if (own === undefined || own === null) return e;
  if (!(own > e.rpm / SLIP && own < e.rpm * SLIP)) return { ...e, assumptions: [`the average spin entered (${own}) cannot be right for this club, so it was not used`, ...e.assumptions] };
  return { rpm: own, ...spinRange(own, K.ownSd), sdLog: K.ownSd, perLaunchDeg: 0, spinLoftDeg: null, from: 'typed', assumptions: ['your own average spin with this club, not measured on this shot'] };
}
function fromClub(i: SpinInput): SpinEstimate {
  const { K, loft, attack, grip, beyond } = usual(i.club, i.ballMph);
  const b = RAD / Math.tan(loft * RAD), extra = 0.5 * beyond, L = i.launchDeg ?? null, A = i.attackDeg ?? null, hasL = L !== null, hasA = A !== null && isFinite(A) && isFinite(i.attackSd ?? 0); // b: share of spin gained per degree of spin loft
  // unknowns: spin loft, attack, strike height, grip. Rows say how each seen thing depends on them
  const P = [K.loftSd ** 2, K.attackSd ** 2, 1, K.gripSd ** 2 + extra ** 2], rows = [...(hasL ? [{ h: [1 - K.k, 1, K.strikeDeg, 0], d: L! - attack - (1 - K.k) * loft, n: i.launchSd ?? 0 }] : []), ...(hasA ? [{ h: [0, 1, 0, 0], d: A! - attack, n: Math.hypot(0.3, i.attackSd ?? 0) }] : [])];
  const s = [b, 0, -K.strikeSpin, 1], dot = (x: number[], y: number[]) => x.reduce((t, a, j) => t + a * y[j] * P[j], 0), S = rows.map((r, x) => rows.map((q, y) => dot(r.h, q.h) + (x === y ? r.n ** 2 : 0))), c = rows.map(r => dot(r.h, s)), e = rows.map(r => dot(r.h, [1, 0, 0, 0]));
  const solve = (y: number[]) => { if (!y.length) return y; if (y.length === 1) return [y[0] / S[0][0]]; const D = S[0][0] * S[1][1] - S[0][1] ** 2; return [(S[1][1] * y[0] - S[0][1] * y[1]) / D, (S[0][0] * y[1] - S[0][1] * y[0]) / D]; };
  const g = solve(c), move = g.reduce((t, x, j) => t + x * rows[j].d, 0), sdLog = Math.sqrt(dot(s, s) - g.reduce((t, x, j) => t + x * c[j], 0)), rpm = i.ballMph * Math.sin(loft * RAD) * Math.exp(grip + move);
  return { rpm, ...spinRange(rpm, sdLog), sdLog, perLaunchDeg: hasL ? g[0] : 0, spinLoftDeg: loft + solve(e).reduce((t, x, j) => t + x * rows[j].d, 0), from: 'estimated',
    assumptions: ['spin is worked out from the club, ball speed and launch, not measured', ...(hasA ? [] : ['attack angle not seen: the usual one for this club and speed']), ...(kindOf(i.club) === 'wood' ? ['fairway woods and hybrids: checked only against tour averages'] : []), ...(extra > 0.02 ? ['slower or faster than the shots this was built on'] : [])] };
}
