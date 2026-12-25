import { expect, test } from 'vitest';
import { analyseBehind } from '../engine/dtl/behind';
import { BehindBallFinder } from '../engine/dtl/ballFinder';
import { fitBehindFlight } from '../engine/dtl/flightFit';
import { scene } from './dtlSim.test';
import { benchView } from './dtlBench';
import { makeShot } from './bench/shot';
const mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
test('flight from behind, shots with their own drag, lift and wind: close, and the ranges hold the truth', () => {
  const miss = { v: [] as number[], la: [] as number[], st: [] as number[] }; let held = 0, all = 0;
  for (let i = 70000; i < 70025; i++) { const s = scene(i, { known: { height: true, tape: true } }), r = fitBehindFlight(s.setup, s.seen, { spinRpm: s.clubSpin }); expect(r).not.toBeNull(); if (!r) continue;
    for (const [k, m, t] of [['v', r.ballSpeed, s.shot.mps], ['la', r.launchAngle, s.shot.launch], ['st', r.startDirection, s.shot.start]] as const) if (m.value !== null) { all++; if (t >= m.low! && t <= m.high!) held++; miss[k].push(Math.abs(m.value - t) / (k === 'v' ? t : 1)); } }
  expect(all).toBeGreaterThan(65); expect(held / all).toBeGreaterThan(0.9); expect(mid(miss.v)).toBeLessThan(0.012); expect(mid(miss.la)).toBeLessThan(0.3); expect(mid(miss.st)).toBeLessThan(0.25);
}, 60000);
test('everything at once: every figure has a value and range, or an empty value and a reason', () => {
  const c = benchView(905, 'down_the_line'), T = c.shot.truth, r = analyseBehind({ setup: c.setup, balls: c.balls, heads: c.heads, shafts: c.shafts, topS: c.topS, hand: c.shot.o.hand, club: c.club });
  for (const m of Object.values(r.metrics)) if (m.value === null) { expect(m.reason).toBeTruthy(); expect(m.low).toBeNull(); } else { expect(m.low!).toBeLessThan(m.value); expect(m.high!).toBeGreaterThan(m.value); }
  expect(Math.abs(r.hitS! - T.impactS)).toBeLessThan(0.0005); expect(r.metrics.clubPathDeg.value).not.toBeNull(); expect(r.metrics.startDirection.value).not.toBeNull(); expect(r.metrics.spin.value).toBeNull(); expect(r.metrics.faceAngle.value).toBeNull();
});
test('no target, level or ball: nothing is shown as if it were known', () => {
  const c = benchView(905, 'down_the_line'), setup = { ...c.setup, target: undefined, horizon: undefined, lensHeightM: undefined }, r = analyseBehind({ setup, balls: c.balls, heads: c.heads, shafts: c.shafts, topS: c.topS, hand: c.shot.o.hand, club: c.club }), none = analyseBehind({ setup, balls: [], heads: [], shafts: [] });
  expect(r.metrics.startDirection.value).toBeNull(); expect(r.metrics.startDirection.reason).toMatch(/target/); expect(r.metrics.clubPathDeg.value).toBeNull(); expect(r.metrics.launchAngle.value).toBeNull(); expect(Object.values(none.metrics).every(m => m.value === null && !!m.reason)).toBe(true);
});
test('drawn pictures: a white ball that melts into a pale sky does not bend the answer', () => {
  const s = makeShot({ seed: 61, club: 'iron', clubMph: 80, launchDeg: 25, startDeg: 1.5, beforeS: 0.06, afterS: 0.2, camera: { view: 'down_the_line', distanceM: 3.4, heightM: 1, lateralM: -0.45, ballAt: [0.62, 0.8] }, look: { scene: 'grass', light: 'cloud' } }), T = s.truth, far = (z: number) => { const p = s.project([1e6, T.camera.p[1], z], T.impactS); return { u: p.u + 0.5, v: p.v + 0.5, sdPx: 4 }; };
  const setup = { width: s.width, height: s.height, focalPx: T.focalPx, rest: { u: T.rest.u + 0.5, v: T.rest.v + 0.5, diameterPx: T.rest.d, diameterSdPx: 0.01 * T.rest.d }, readout: { seconds: 0, axis: 'y' as const, dir: 1 as const }, horizon: [far(-2e5), far(2e5)], target: { u: s.project([180, 1, 0], T.impactS).u + 0.5, sdPx: 4 } };
  const f = new BehindBallFinder(setup, { impactS: T.impactS + 0.003, spinRpm: 7000 }); for (let i = 0; i < s.frameCount && !f.done; i++) f.push(s.times[i], s.grey(i, { crop: f.region })); const seen = f.finish().map(p => ({ ...p, u: p.u + 0.5, v: p.v + 0.5 })), r = fitBehindFlight(setup, seen, { spinRpm: 7000 })!;
  const small = seen.filter(p => p.diameterPx && Math.abs(p.diameterPx - T.frames.find(x => x.t === p.t)!.ball.d) > 0.9).length; expect(small).toBeLessThan(3); // widths that lost a side to the sky must not be handed on
  expect(seen.length).toBeGreaterThan(25); for (const [m, t] of [[r.ballSpeed, T.ballMph * 0.44704], [r.launchAngle, 25], [r.startDirection, 1.5]] as const) { expect(m.value).not.toBeNull(); expect(t).toBeGreaterThan(m.low!); expect(t).toBeLessThan(m.high!); } expect(Math.abs(r.launchAngle.value! - 25)).toBeLessThan(0.6);
}, 90000);
