// Carry with a true range: doubt in ball speed, launch, spin, air, wind and the flight model itself, all pushed through the flight model.
import type { Club } from '../quality/clubs';
import { fly, type Flight } from '../flight/fly';
import { airDensity, believable, checkWeather, OPEN_SD, type Weather } from './air';
import { estimateSpin } from './impact';
/** 1 sd, share of carry. Real shots with known speed, launch and spin (54 shots, three sources) miss by 0.3, 1.6 and 3.7% rms. */
export const MODEL_SD = 0.022;
/** 1 sd of spin between ball models, share: a robot test of 41 balls with driver spanned about 600 rpm (golf.com, 2023), roughly 4 sd. */
const BALL_SD = 0.05;
export interface CarryInput {
  club: Club; ballMph: number; ballSd: number; launchDeg: number; launchSd: number; attackDeg?: number | null; attackSd?: number; ownSpinRpm?: number; /** a better spin, for example from the flight */ spin?: { rpm: number; sdLog: number; assumptions?: string[] };
  weather?: Weather; /** m/s, + from behind */ windTail?: number; /** m/s, + pushes right */ windRight?: number; startDeg?: number; axisDeg?: number;
  /** outdoors: whatever weather is not entered counts as unknown. Otherwise the answer is for still air at 25 °C, sea level, like a launch monitor's normalized number */ outdoors?: boolean;
}
export interface CarryAnswer { valueYd: number; lowYd: number; highYd: number; flight: Flight; spin: { rpm: number; low: number; high: number }; assumptions: string[] }
/** Why these measured numbers cannot give a carry, or null when they can. carryWithSpin throws this text, so ask first. */
export function carryProblem(i: Pick<CarryInput, 'ballMph' | 'ballSd' | 'launchDeg' | 'launchSd'>): string | null {
  return !(i.ballMph > 0 && i.ballMph < 300) ? 'needs a believable ball speed' : !(Math.abs(i.launchDeg) < 90) ? 'needs a believable launch angle' : !(i.ballSd >= 0 && i.launchSd >= 0 && isFinite(i.ballSd + i.launchSd)) ? 'needs to know how good the ball speed and launch angle are' : null;
}
function setUp(raw: CarryInput) { // spin for the launch as read, plus how it moves if the true launch is a little different
  const bad = carryProblem(raw), slips: string[] = []; if (bad) throw new Error(`Carry ${bad}`);
  const i = { ...raw, weather: checkWeather(raw.weather ?? {}, slips), windTail: believable(raw.windTail, -30, 30, 'wind in m/s', slips), windRight: believable(raw.windRight, -30, 30, 'side wind in m/s', slips) };
  const e = estimateSpin(i), given = i.spin && i.spin.rpm > 0 && i.spin.sdLog >= 0 ? i.spin : undefined, air = airDensity(i.weather, i.outdoors);
  const windSd = (x?: number) => i.outdoors ? x === undefined ? OPEN_SD.wind : 1 : 0; // an entered wind is still only good to about 1 m/s
  const low = i.launchDeg <= 0 ? ['the ball started downwards, so it has no carry'] : i.launchDeg < 1.96 * i.launchSd ? ['so low that the ball may have started downwards, with no carry'] : [];
  return { i, given, from: e.from, rpm: given?.rpm ?? e.rpm, sdLog: given?.sdLog ?? e.sdLog, tilt: given ? 0 : e.perLaunchDeg, notes: [...low, ...slips, ...(given ? given.assumptions ?? ['spin from the curve of the flight'] : e.assumptions)], air, tailSd: windSd(i.windTail) };
}
/** The same spread of luck every time, so two answers differ only by what went in. */
function luck() { let a = 12345; const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return { u, n: () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()) }; }
/** Time step for the tries, s: within 0.3 yd of a very fine step, for launches from 0.5 to 40 deg. The answer itself uses the fine one. */
const TRY_DT = 0.05;
const MIN_RPM = 200, MAX_RPM = 16000, at = (x: number[], q: number) => x[Math.min(x.length - 1, Math.floor(q * x.length))], oddOne = (u: number) => u < 0.05 ? 3 : 1; // one in twenty is a mishit, see impact.ts
export function carryWithSpin(raw: CarryInput, tries = 600): CarryAnswer {
  const S = setUp(raw), i = S.i, shot = { startDeg: i.startDeg, axisDeg: i.axisDeg, windRight: i.windRight }, flight = fly({ ...shot, ballMph: i.ballMph, launchDeg: i.launchDeg, spinRpm: S.rpm, windTail: i.windTail, rho: S.air.rho });
  if (!flight) throw new Error('Flight model rejected these launch values');
  const { u, n } = luck(), carry: number[] = [], rpm: number[] = [];
  for (let k = 0; k < tries; k++) { // a launch below level is tried as it is: that ball has no carry
    const dl = i.launchSd * n(), odd = oddOne(u()), spin = Math.max(MIN_RPM, Math.min(MAX_RPM, S.rpm * Math.exp(S.tilt * dl + odd * S.sdLog * n())));
    const f = fly({ ...shot, ballMph: Math.max(5, i.ballMph + i.ballSd * n()), launchDeg: i.launchDeg + dl, spinRpm: spin, windTail: (i.windTail ?? 0) + S.tailSd * n(), rho: S.air.rho + S.air.sd * n(), dt: TRY_DT }), m = 1 + MODEL_SD * n();
    rpm.push(spin); if (f) carry.push(f.carryYd * m);
  }
  carry.sort((x, y) => x - y); rpm.sort((x, y) => x - y);
  return { valueYd: flight.carryYd, lowYd: Math.min(flight.carryYd, at(carry, 0.025)), highYd: Math.max(flight.carryYd, at(carry, 0.975)), flight, spin: { rpm: S.rpm, low: Math.min(S.rpm, at(rpm, 0.025)), high: Math.max(S.rpm, at(rpm, 0.975)) },
    assumptions: [...S.notes, ...(i.windTail === undefined ? ['no wind'] : []), ...S.air.assumed] };
}
export interface Help { enter: string; narrowsYd: number; note?: string }
/** Straight lines between worked-out points, evenly spaced from a to b, carried on past the ends. */
const lines = (a: number, b: number, n: number, f: (x: number) => number) => { const y = Array.from({ length: n }, (_, k) => f(a + (b - a) * k / (n - 1))); return (x: number) => { const p = (x - a) / (b - a) * (n - 1), k = Math.max(0, Math.min(n - 2, Math.floor(p))); return y[k] + (p - k) * (y[k + 1] - y[k]); }; };
/** The same for two things at once: one line for each of n values of x. */
const sheet = (from: number, step: number, n: number, row: (x: number) => (y: number) => number) => { const R = Array.from({ length: n }, (_, k) => row(from + step * k)); return (x: number, y: number) => { const p = (x - from) / step, k = Math.max(0, Math.min(n - 2, Math.floor(p))), v = R[k](y); return v + (p - k) * (R[k + 1](y) - v); }; };
/** Yards each thing a golfer could type in takes off the plus or minus, largest first. Each is counted alone, with the rest left unknown.
 *  Same tries as carryWithSpin, mishits included, but the flights are read off a small table so it stays quick. */
export function whatHelps(raw: CarryInput): { nowYd: number; items: Help[] } {
  const S = setUp(raw), i = S.i, base = { startDeg: i.startDeg, axisDeg: i.axisDeg, windRight: i.windRight, ballMph: i.ballMph, launchDeg: i.launchDeg, spinRpm: S.rpm, windTail: i.windTail ?? 0, rho: S.air.rho }, carry = (d: Partial<typeof base>) => fly({ ...base, ...d, dt: TRY_DT })?.carryYd ?? 0, mid = carry({});
  const L = Math.max(1e-3, i.launchSd), a = Math.log(MIN_RPM), b = Math.log(MAX_RPM), hit = sheet(-2, 1, 5, k => lines(a, b, 19, s => carry({ launchDeg: i.launchDeg + k * L, spinRpm: Math.exp(s) }))), mid0 = Math.log(S.rpm); // wind matters more to a ball that spins a lot, so it gets a sheet too
  const change = (key: 'ballMph' | 'rho', most: number, n: number) => lines(-most, most, n, x => carry({ [key]: base[key] + x }) - mid), ball = change('ballMph', Math.max(1e-3, Math.min(2 * i.ballSd, 0.9 * i.ballMph)), 3), blow = 3 * Math.max(1, S.tailSd), wind = sheet(mid0 - 1, 0.5, 5, s => { const spinRpm = Math.exp(s), still = carry({ spinRpm }); return lines(-blow, blow, 7, x => carry({ spinRpm, windTail: base.windTail + x }) - still); }), air = change('rho', 0.1, 3);
  const { u, n } = luck(), draws = Array.from({ length: 4000 }, () => ({ l: n(), odd: oddOne(u()), s: n(), b: n(), w: n(), r: n(), m: 1 + MODEL_SD * n() })), now = { spin: S.sdLog, tilt: S.tilt, tail: S.tailSd, air: S.air.sd };
  const wide = (o: Partial<typeof now>) => { const W = { ...now, ...o }, c = draws.map(d => { const s = Math.max(a, Math.min(b, Math.log(S.rpm) + W.tilt * d.l * i.launchSd + d.odd * W.spin * d.s)); return Math.max(0, hit(d.l, s) + ball(d.b * i.ballSd) + wind(Math.max(mid0 - 1, Math.min(mid0 + 1, s)), d.w * W.tail) + air(d.r * W.air)) * d.m; }).sort((x, y) => x - y); return (at(c, 0.975) - at(c, 0.025)) / 2; };
  const nowYd = wide({}), items: Help[] = [], w = i.weather, offer = (enter: string, o: Partial<typeof now>, note?: string) => items.push({ enter, narrowsYd: Math.max(0, nowYd - wide(o)), ...(note && { note }) }), spin = (o: Partial<CarryInput>) => { const e = estimateSpin({ ...i, ownSpinRpm: undefined, ...o }); return { spin: e.sdLog, tilt: e.perLaunchDeg }; }, airSd = (x: Weather) => ({ air: airDensity({ ...w, ...x }, i.outdoors).sd });
  if (!S.given && S.from !== 'typed') {
    offer('your average spin with this club, from a launch monitor', spin({ ownSpinRpm: S.rpm }));
    if (!isFinite(i.attackDeg ?? NaN)) offer('attack angle', spin({ attackDeg: 0, attackSd: 1 }));
    offer('ball type', { spin: Math.sqrt(Math.max(0, S.sdLog ** 2 - BALL_SD ** 2)) }, 'at most: assumes the spin of that ball is known');
    offer('club loft', {}, 'launch angle already shows most of what loft does, and no data here shows a further gain');
  }
  if (i.outdoors) {
    if (i.windTail === undefined) offer('wind', { tail: 1 });
    if (w.tempC === undefined) offer('temperature', airSd({ tempC: 25 }));
    if (w.altitudeM === undefined && w.pressureHpa === undefined) offer('altitude', airSd({ altitudeM: 0 }));
    if (w.humidity === undefined) offer('humidity', airSd({ humidity: 0.5 }));
  }
  return { nowYd, items: items.sort((x, y) => y.narrowsYd - x.narrowsYd) };
}
