// Reproducible failures of the behind-the-golfer part (engine/dtl). Every test states what should be true, and fails while the fault is there.
// The pretend flights and camera come from dtlSim (its own drag, lift and lens error). Shake, wind, bounce and broken inputs are added here.
import { expect, test } from 'vitest';
import type { Vec3 } from '../engine/flight/fly';
import { analyseBehind } from '../engine/dtl/behind';
import { BehindBallFinder } from '../engine/dtl/ballFinder';
import { fitBehindFlight, type SeenBall } from '../engine/dtl/flightFit';
import { film } from './dtlFinder.test';
import { flightOf, look, RAD, scene, type Scene, type TrueShot } from './dtlSim.test';
import { benchView } from './dtlBench';
import { makeShot, type ShotOptions } from './bench/shot';
import { rng } from './synth';
interface Change { shakeDeg?: number; shot?: Partial<TrueShot>; bounce?: boolean; lastS?: number }
/** A ball that comes down inside the clip hops on: 45% of its fall comes back and 65% of its pace is kept. */
function hop(at: (t: number) => Vec3, T: number): (t: number) => Vec3 {
  let down = 0; for (let t = 0.01; t < T; t += 0.001) if (at(t)[1] < 0) { down = t; break; }
  if (!down) return at; const P = at(down), Q = at(down - 0.002), V = P.map((x, j) => (x - Q[j]) / 0.002), up = -0.45 * V[1], air = Math.max(0.004, 2 * up / 9.81);
  return t => { if (t < down) return at(t); const h = t - down, n = Math.floor(h / air), a = h - n * air; return [P[0] + 0.65 * V[0] * h, Math.max(0, up * a - 4.905 * a * a) * 0.9 ** n, P[2] + 0.65 * V[2] * h]; };
}
/** The builder's own scene with one thing changed. The phone is well known: horizon, target, lens height, tape. */
function changed(seed: number, o: Change): Scene {
  const s = scene(seed, { club: '7-iron', known: { height: true, tape: true }, lastS: 0.8 }), g = rng(seed * 37 + 11), T = o.lastS ?? 0.8, shot = { ...s.shot, ...o.shot }, free = flightOf(shot, T + 0.05), at = o.bounce ? hop(free, T) : free, sh = (o.shakeDeg ?? 0) * RAD, seen: SeenBall[] = [];
  const wob = [0, 1, 2].map(() => [[0.4, 0.75], [1.1, 0.55], [2.7, 0.3], [8.5, 0.05]].map(([f, a]) => [f * (0.7 + 0.6 * g.u()) * 2 * Math.PI, a * Math.SQRT2, 6.3 * g.u()])), w = (k: number, t: number) => wob[k].reduce((q, [f, a, p]) => q + a * (Math.sin(f * t + p) - Math.sin(p)), 0); // same wobbles as the bench, zero at the hit
  for (let i = Math.ceil(s.t0 * 240) + 3; i / 240 < s.t0 + T; i++) {
    const h = i / 240 - s.t0, m = look({ ...s.lens, yaw: s.lens.yaw + sh * w(0, h), pitch: s.lens.pitch + sh * w(1, h), roll: s.lens.roll + 0.5 * sh * w(2, h) }, at(h)); if (m.d < 1.1 || m.u < 4 || m.v < 4 || m.u > s.lens.W - 4 || m.v > s.lens.H - 4) break;
    const sd = 0.35; seen.push({ t: i / 240, u: m.u + sd * g.n(), v: m.v + sd * g.n(), sdPx: sd, ...(m.d > 4 && { diameterPx: m.d + 0.3 * g.n(), diameterSdPx: 0.3 }) });
  }
  delete s.setup.sweep; s.setup.readout = { seconds: 0, axis: 'y', dir: 1 }; return { ...s, shot, at, seen };
}
type Key = 'ballSpeed' | 'launchAngle' | 'spinAxis';
/** Share of stated ranges that hold the truth over 40 shots. */
function held(o: Change, key: Key, from = 81000) {
  let n = 0, ok = 0; const miss: number[] = [];
  for (let i = from; i < from + 40; i++) { const s = changed(i, o), m = fitBehindFlight(s.setup, s.seen, { spinRpm: s.clubSpin })?.[key], t = { ballSpeed: s.shot.mps, launchAngle: s.shot.launch, spinAxis: s.shot.axis }[key]; if (!m || m.value === null) continue; n++; ok += +(t >= m.low! && t <= m.high!); miss.push(Math.abs(m.value - t)); }
  miss.sort((a, b) => a - b); console.log(key, JSON.stringify(o), 'held', ok, 'of', n, 'typical miss', miss[n >> 1]?.toFixed(2), 'worst', miss.at(-1)?.toFixed(2)); return n ? ok / n : 1;
}
test('control: with a still phone, no side wind and no bounce the same shots pass', () => { expect(held({}, 'ballSpeed')).toBeGreaterThan(0.85); expect(held({}, 'launchAngle')).toBeGreaterThan(0.85); expect(held({ shot: { wr: 0 } }, 'spinAxis')).toBeGreaterThan(0.85); }, 90000);
test('handheld phone, 0.1 degrees of wobble: ball speed range must hold the truth', () => { expect(held({ shakeDeg: 0.1 }, 'ballSpeed')).toBeGreaterThan(0.85); }, 90000);
test('handheld phone, 0.1 degrees of wobble: launch angle range must hold the truth', () => { expect(held({ shakeDeg: 0.1 }, 'launchAngle')).toBeGreaterThan(0.85); }, 90000);
test('side wind of 4.8 m/s, inside the stated "under about 5 m/s": spin axis range must hold the truth', () => { expect(held({ shot: { wr: 4.8 } }, 'spinAxis')).toBeGreaterThan(0.85); }, 90000);
test('topped shot that hops along the ground: ball speed range must hold the truth, or be empty', () => { expect(held({ shot: { mps: 20, launch: 0.5 }, bounce: true }, 'ballSpeed')).toBeGreaterThan(0.85); }, 90000);
test('topped shot in drawn pictures, from finder to answer: no wrong speed', () => {
  let wrong = 0, n = 0;
  for (const seed of [81000, 81001, 81002, 81003]) {
    const s = changed(seed, { shot: { mps: 20, launch: 0.5 }, bounce: true, lastS: 0.7 }), f = new BehindBallFinder(s.setup, { impactS: s.t0 + 0.002, spinRpm: s.clubSpin }); for (const p of film(s, { back: 'sky', region: f.region, lastS: 0.6 })) { f.push(p.t, p.gray); if (f.done) break; }
    const m = analyseBehind({ setup: s.setup, balls: f.finish(), heads: [] }).metrics.ballSpeed; console.log('topped, drawn', seed, m.value, m.low, m.high, 'truth', 20); if (m.value !== null) { n++; wrong += +(m.low! > 20 || m.high! < 20); }
  }
  expect(wrong, `${wrong} of ${n} shown speeds miss the truth`).toBe(0);
}, 120000);
const all = () => { const c = benchView(905, 'down_the_line'); return { setup: c.setup, balls: c.balls, heads: c.heads, shafts: c.shafts, topS: c.topS, hand: c.shot.o.hand, club: c.club }; };
test('one ball spot that is not a number must not crash the whole answer', () => { const i = all(); expect(() => analyseBehind({ ...i, balls: i.balls.map((p, k) => k === 10 ? { ...p, u: NaN } : p) })).not.toThrow(); });
test('one ball spot with a spread of 0 must not empty every ball figure', () => { const i = all(); expect(analyseBehind({ ...i, balls: i.balls.map((p, k) => k === 10 ? { ...p, sdPx: 0 } : p) }).metrics.ballSpeed.value).not.toBeNull(); });
test('one clubhead spot that is not a number must not empty the club path', () => { const i = all(), k = i.heads.length - 9; expect(analyseBehind({ ...i, heads: i.heads.map((p, j) => j === k ? { ...p, u: NaN } : p) }).metrics.clubPathDeg.value).not.toBeNull(); });
test('an empty list of horizon taps means none, it must not crash', () => { const i = all(); expect(() => analyseBehind({ ...i, setup: { ...i.setup, horizon: [] } })).not.toThrow(); });
/** Drawn bench clip from behind, through the finder and the fit. off: error of the rough hit time, seconds. */
function drawn(seed: number, club: 'driver' | 'iron' | 'wedge', shutterS: number, off: number, more: ShotOptions = {}) {
  const s = makeShot({ seed, club, shutterS, beforeS: 0.08, afterS: 0.14, ...more, camera: { view: 'down_the_line', distanceM: 3.6, heightM: 1.1, lateralM: -0.45, ballAt: [0.62, 0.8], ...more.camera }, look: { scene: 'grass', light: 'cloud', ...more.look } }), T = s.truth, far = (z: number) => { const p = s.project([1e6, T.camera.p[1], z], T.impactS); return { u: p.u + 0.5, v: p.v + 0.5, sdPx: 4 }; };
  const setup = { width: s.width, height: s.height, focalPx: T.focalPx, rest: { u: T.rest.u + 0.5, v: T.rest.v + 0.5, diameterPx: T.rest.d, diameterSdPx: 0.01 * T.rest.d }, readout: { seconds: 0, axis: 'y' as const, dir: 1 as const }, horizon: [far(-2e5), far(2e5)], target: { u: s.project([180, 1, 0], T.impactS).u + 0.5, sdPx: 4 }, lensHeightM: { m: more.camera?.heightM ?? 1.1, sd: 0.03 }, distanceM: { m: Math.hypot(...T.camera.p), sd: 0.03 }, ...(club === 'driver' && { teeM: 0.04 }) };
  const f = new BehindBallFinder(setup, { impactS: T.impactS + off, spinRpm: { driver: 2545, iron: 7124, wedge: 9316 }[club] }); for (let i = 0; i < s.frameCount && !f.done; i++) f.push(s.times[i], s.grey(i, { crop: f.region }));
  const balls = f.finish(), miss = balls.map(p => { const b = T.frames.find(x => x.t === p.t)!.ball; return Math.hypot(b.u - p.u, b.v - p.v); }).sort((a, b) => a - b), r = analyseBehind({ setup, balls, heads: [] });
  console.log('drawn', seed, club, 'found', balls.length, 'median miss px', miss[miss.length >> 1]?.toFixed(1), 'hit error ms', r.hitS === null ? null : ((r.hitS - T.impactS) * 1e3).toFixed(2), 'sd ms', r.hitSd === null ? null : (r.hitSd * 1e3).toFixed(2), 'launch', r.metrics.launchAngle.value); return { balls, miss, r, T };
}
test('slow shutter, 1/250 s at 240 fps as in dim light: the ball is still found', () => { const n = (['iron', 'driver'] as const).map((c, i) => drawn(531 + i, c, 1 / 250, 0.003, { clubMph: [80, 104][i], launchDeg: [19, 11][i] }).balls.length); expect(Math.min(...n)).toBeGreaterThan(9); }, 120000);
test('rough hit 5 ms early, well inside the promised 12 ms: the ball is still found', () => { expect(drawn(521, 'iron', 1 / 1000, -0.005, { clubMph: 80, launchDeg: 19, startDeg: -1, beforeS: 0.11, afterS: 0.2 }).balls.length).toBeGreaterThan(9); }, 120000);
/** A random golfer, shot and camera from the seed, drawn at a shutter time. Rough hit times are all inside the promised 12 ms. */
function random(seed: number, shutter: number, offMs: number) { const g = rng(seed * 17 + 1), club = (['driver', 'iron', 'wedge'] as const)[seed % 3], heightM = 0.9 + 0.4 * g.u(); return drawn(seed, club, 1 / shutter, offMs / 1000, { clubMph: { driver: 104, iron: 80, wedge: 70 }[club] * (0.8 + 0.3 * g.u()), launchDeg: { driver: 11, iron: 18, wedge: 27 }[club] + 2 * g.n(), startDeg: 2 * g.n(), axisDeg: 5 * g.n(), afterS: 0.11, camera: { portrait: g.u() < 0.5, heightM, distanceM: 3 + 1.2 * g.u() } }); }
test.each([[850, 1000, -11], [805, 500, -11], [834, 1000, 9]])('shot %i, 1/%i s shutter, rough hit %i ms off: a moving club or body is never handed on as the ball', (seed, shutter, off) => { const d = random(seed, shutter, off), v = d.r.metrics.ballSpeed; console.log('speed shown', v.value, v.label, v.low, v.high, 'truth', d.T.ballMph * 0.44704, 'launch truth', d.T.launchDeg); if (d.balls.length) expect(d.miss[d.miss.length >> 1]).toBeLessThan(10); }, 120000);
