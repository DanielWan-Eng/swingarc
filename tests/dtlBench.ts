// Turns a bench shot (exactly known truth, its own swing and camera code) into what the behind-the-golfer fits are given.
import type { Setup } from '../engine/dtl/setup';
import type { SeenBall } from '../engine/dtl/flightFit';
import type { SeenHead } from '../engine/dtl/clubFit';
import type { SeenShaft } from '../engine/dtl/shaftFit';
import type { Club } from '../engine/quality/clubs';
import { makeShot, type Shot, type ShotOptions } from './bench/shot';
import { rng } from './synth';
export type Kind = 'driver' | 'iron' | 'wedge';
const NAME: Record<Kind, Club> = { driver: 'driver', iron: '7-iron', wedge: 'pitching-wedge' }, AVG = { driver: [104, 0, 50], iron: [84, -4, 58], wedge: [74, -4.5, 61] } as const;
export interface BenchCase { shot: Shot; setup: Setup; balls: SeenBall[]; heads: SeenHead[]; shafts: SeenShaft[]; club: Club; impactS: number; topS: number }
/** One golfer and shot, from the seed. The same options give the same shot, so both views can be filmed. */
export function golfer(seed: number): ShotOptions & { club: Kind } {
  const g = rng(seed * 101 + 9), club = (['driver', 'iron', 'wedge'] as const)[seed % 3], A = AVG[club], mph = A[0] * (0.8 + 0.3 * g.u()), launch = { driver: 11, iron: 17, wedge: 27 }[club];
  return { seed, club, hand: g.u() < 0.2 ? 'left' : 'right', clubMph: mph, attackDeg: A[1] + 2.5 * g.n(), pathDeg: 4 * g.n(), planeDeg: A[2] + 3 * g.n(), launchDeg: Math.max(4, launch + 2.5 * g.n()), startDeg: 2.5 * g.n(), axisDeg: 8 * g.n(), spinRpm: { driver: 2600, iron: 7000, wedge: 9200 }[club] * Math.exp(0.2 * g.n()), beforeS: 0.4, afterS: 0.5,
    swing: { leanDeg: 3 + 4 * g.n(), lagM: 0.04 * (1 + 0.3 * g.n()), droopM: 0.025 * (1 + 0.4 * g.n()), swayM: 0.05 * (1 + 0.5 * g.n()), armM: 0.62 + 0.03 * g.n(), cockDeg: 95 + 8 * g.n() } };
}
export function benchView(seed: number, view: 'face_on' | 'down_the_line', px = 3, fps = 240): BenchCase {
  const o = golfer(seed), g = rng(seed * 733 + (view === 'face_on' ? 1 : 2)), side = o.hand === 'left' ? -1 : 1, behind = view === 'down_the_line', D = 3 + 1.5 * g.u(), portrait = g.u() < 0.5, h = 0.8 + 0.5 * g.u();
  const shot = makeShot({ ...o, fps, camera: { view, distanceM: D, heightM: h, portrait, hfovDeg: 69, offDeg: behind ? 0 : 3 * g.n(), lateralM: behind ? -side * (0.3 + 0.45 * g.u()) : 0, rollDeg: 0.8 * g.n(), ballAt: behind ? [portrait ? 0.5 + side * 0.2 : 0.5 + side * 0.12, 0.8] : undefined } }), T = shot.truth, W = shot.width, H = shot.height;
  const f0 = T.focalPx * (1 + 0.02 * g.n()), at = (s: { u: number; v: number }, sd: number) => ({ u: s.u + 0.5 + sd * g.n(), v: s.v + 0.5 + sd * g.n() }), far = (z: number) => at(shot.project([1e6, T.camera.p[1], z], T.impactS), 3), in2 = (s: { inFrame: boolean }) => s.inFrame;
  const setup: Setup = { width: W, height: H, focalPx: f0, rest: { ...at(T.rest, 0.1), diameterPx: T.rest.d * (1 + 0.008 * g.n()), diameterSdPx: 0.01 * T.rest.d }, readout: { seconds: 0, axis: 'y', dir: 1 }, lensHeightM: { m: h + 0.02 * g.n(), sd: 0.03 }, distanceM: { m: Math.hypot(...T.camera.p) + 0.02 * g.n(), sd: 0.03 },
    ...(behind ? { horizon: [{ ...far(-2e5), sdPx: 4 }, { ...far(2e5), sdPx: 4 }], target: { u: at(shot.project([180, 1, 0], T.impactS), 3).u, sdPx: 4 } } : { aimDeg: { deg: -90 * side, sd: 4 } }) };
  const balls: SeenBall[] = [], heads: SeenHead[] = [], shafts: SeenShaft[] = [];
  for (const fr of T.frames) {
    if (fr.t > T.impactS + 2.5 / fps && in2(fr.ball) && fr.ball.d > 1.2) { const sd = 0.35; balls.push({ t: fr.t, ...at(fr.ball, sd), sdPx: sd, steadyPx: 0, ...(fr.ball.d > 4.5 && { diameterPx: fr.ball.d + 0.3 * g.n(), diameterSdPx: 0.35 }) }); }
    if (in2(fr.head) && fr.t < T.impactS + 0.03) { const p = at(fr.head, px); heads.push({ t: fr.t, ...p, sdPx: 1.2 * px }); if (in2(fr.hands)) shafts.push({ t: fr.t, head: p, hands: at(fr.hands, 2 * px), headSdPx: 1.2 * px, handsSdPx: 2.4 * px }); }
  }
  const still = shot.at(T.takeawayS - 0.02), dry = (p: [number, number, number]) => at(shot.project(p, T.impactS), 1.5); // the clip is short, so the still address pose is added by hand
  for (let i = 1; i <= 8; i++) shafts.unshift({ t: T.takeawayS - 0.02 * i, head: dry(still.head), hands: dry(still.hands), headSdPx: 3, handsSdPx: 5 });
  return { shot, setup, balls, heads, shafts, club: NAME[o.club], impactS: T.impactS, topS: T.topS };
}
