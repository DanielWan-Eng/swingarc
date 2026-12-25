// Attacks on engine/calibrate. Each test in the first part says what should be true and failed when it was written (2026-12-25). Seeds here were never used by the builder.
import { describe, expect, test } from 'vitest';
import { measureRestingBall } from '../engine/calibrate/circle';
import { measureShot3D } from '../engine/calibrate/speed3d';
import { MPH } from '../engine/flight/fly';
import { makeShot, randomShot } from './bench';
import { scene } from './cameraScene';
type Q = ReturnType<typeof scene>;
const HOLD = 1.96, share = (a: boolean[]) => a.filter(x => x).length / a.length;
const shot = (q: Q, camera = {}, ball = q.ball(0.3)) => measureShot3D({ camera: { ...q.input(), ...camera }, ball, club: q.head(2), clubName: q.kind, spinRpm: q.T.spinRpm, toTarget: q.toTarget, readout: q.o.readout, impactS: q.T.contactS });
/** The resting ball as the app would see it: ten still frames, three with the ball gone, a start 0.5 px and up to 7% off. */
function ballOf(k: number, look = {}) {
  const s = makeShot({ ...randomShot(k, { fps: 240, look, camera: { view: 'face_on', shakeDeg: 0 } }), beforeS: 0.055, afterS: 0.12 }), T = s.truth.rest, L = Math.ceil(0.9 * T.d + 16), c = { x: Math.max(0, Math.round(T.u) - L), y: Math.max(0, Math.round(T.v) - L), w: 2 * L, h: 2 * L }, n = s.times.length, get = (i: number) => s.grey(i, { crop: c });
  return { d: T.d, c: measureRestingBall(Array.from({ length: 10 }, (_, i) => get(i)), c.w, c.h, { x: T.u - c.x + 0.4, y: T.v - c.y - 0.3, r: T.d / 2 * (0.93 + 0.14 * ((k * 37 % 10) / 10)) }, [n - 1, n - 2, n - 3].map(get)) };
}
describe('a wrong number with a small stated range', () => {
  test('orange ball about 10 px wide: right within the stated range, or refused', { timeout: 60000 }, () => {
    const R = [40006, 40009, 40020, 40026, 40037].map(k => ({ k, ...ballOf(k, { ballCol: [0.85, 0.3, 0.05] }) })); console.log(R.map(r => `${r.k}: ${r.c && (2 * r.c.r).toFixed(2)} for ${r.d.toFixed(2)}, 1 sd ${r.c?.sdDiameterPx.toFixed(2)}`).join(' | '));
    for (const { d, c } of R) if (c) expect(Math.abs(2 * c.r - d) / c.sdDiameterPx).toBeLessThan(3);
  });
  test('yellow ball: right within the stated range, or refused', { timeout: 60000 }, () => {
    const { d, c } = ballOf(40006, { ballCol: [0.8, 0.8, 0.1] }); console.log('yellow', c && 2 * c.r, 'for', d, 'sd', c?.sdDiameterPx); if (c) expect(Math.abs(2 * c.r - d) / c.sdDiameterPx).toBeLessThan(3);
  });
  test('ball times written in 1/600 s steps, only 5 looks: ball speed not 79% too high', () => {
    const q = scene(20030), F = new Map(q.T.frames.map(f => [f.trueT, f.t])); q.input(); q.head(2); const ball = q.ball(0.3).map(p => ({ ...p, t: F.get(p.t)! })), b = shot(q, {}, ball).ball; console.log('rounded times', b && b.speedMps / MPH, 'range', b && HOLD * b.speedSd / MPH, 'for', q.T.ballMph, 'scatter px', b?.rmsPx);
    if (b) expect(Math.abs(b.speedMps / MPH - q.T.ballMph)).toBeLessThan(3 * b.speedSd / MPH);
  });
});
describe('range too narrow', () => {
  test('0.5x lens and nobody said so: ball speed range holds the truth, and it says the lens was assumed', { timeout: 60000 }, () => {
    const ok: boolean[] = [], e: number[] = []; for (let k = 20000; k < 20040; k++) { const q = scene(k, { camera: { hfovDeg: 104 } }), m = shot(q); if (!m.ball) continue; const g = m.ball.speedMps / MPH; e.push(100 * Math.abs(g / q.T.ballMph - 1)); ok.push(Math.abs(g - q.T.ballMph) < HOLD * m.ball.speedSd / MPH); expect(m.est!.notes.join()).toMatch(/lens/); }
    console.log('0.5x lens unsaid: held', share(ok), 'worst %', Math.max(...e)); expect(share(ok)).toBeGreaterThanOrEqual(0.9);
  });
  test('0.5x lens, and the list of lenses to pick from includes it: ball speed range holds the truth', { timeout: 60000 }, () => {
    const ok: boolean[] = [], e: number[] = []; for (let k = 20000; k < 20040; k++) { const q = scene(k, { camera: { hfovDeg: 104 } }), m = shot(q, { lens: ['main', 'ultrawide', 'tele2x'] }); if (!m.ball) continue; const g = m.ball.speedMps / MPH; e.push(100 * Math.abs(g / q.T.ballMph - 1)); ok.push(Math.abs(g - q.T.ballMph) < HOLD * m.ball.speedSd / MPH); }
    console.log('lens list: held', share(ok), 'worst %', Math.max(...e)); expect(share(ok)).toBeGreaterThanOrEqual(0.9);
  });
  test('phone leaning 4 degrees, level not given: launch range holds the truth', { timeout: 60000 }, () => { // the bench never leans more than 2.7 degrees, so the builder's tests cannot see this
    const ok: boolean[] = []; for (let k = 60000; k < 60030; k++) { const q = scene(k, { camera: { rollDeg: 4 } }), b = shot(q).ball; if (b) ok.push(Math.abs(b.launchDeg - q.T.launchDeg) < HOLD * b.launchSdDeg); }
    console.log('leaning 4 deg: launch held', share(ok)); expect(share(ok)).toBeGreaterThanOrEqual(0.9);
  });
});
describe('crash', () => {
  const q = scene(20001), ball = q.ball(0.3);
  test('one ball point that is not a number', () => { expect(() => shot(q, {}, ball.map((p, i) => i === 2 ? { ...p, u: NaN } : p))).not.toThrow(); });
  test('ball width of 0', () => { const i = q.input(); expect(() => shot(q, { ball: { ...i.ball, diameterPx: 0 } }, ball)).not.toThrow(); });
});
test('too slow: sizing one 39 px ball from 40 frames takes under 2 s on a desktop', { timeout: 60000 }, () => { // measureLaunch does this three times per clip, and a phone is slower
  const s = makeShot({ ...randomShot(30001, { fps: 240, camera: { view: 'face_on', distanceM: 1.5, longPx: 1920, shakeDeg: 0 } }), beforeS: 0.17, afterS: 0.05 }), T = s.truth.rest, L = Math.ceil(0.9 * T.d + 16), c = { x: Math.max(0, Math.round(T.u) - L), y: Math.max(0, Math.round(T.v) - L), w: 2 * L, h: 2 * L }, m = s.times.length, get = (i: number) => s.grey(i, { crop: c }), F = Array.from({ length: 40 }, (_, i) => get(i)), B = [m - 1, m - 2, m - 3].map(get), once = () => { const t = performance.now(); measureRestingBall(F, c.w, c.h, { x: T.u - c.x, y: T.v - c.y, r: T.d / 2 }, B); return performance.now() - t; }, ms = Math.min(once(), once(), once()); // the best of three, because other jobs on the machine only ever add time
  console.log('sizing took', ms.toFixed(0), 'ms'); expect(ms).toBeLessThan(2000);
});
// Added with the fixes. None of these seeds were looked at while fixing.
test('balls of four colours, new seeds: the range holds the true width at least 9 times in 10, and few are refused', { timeout: 60000 }, () => {
  const R = ([[0.85, 0.3, 0.05], [0.8, 0.8, 0.1], [0.85, 0.35, 0.5], undefined] as const).flatMap((ballCol, j) => Array.from({ length: 5 }, (_, k) => ballOf(110000 + 100 * j + k, ballCol ? { ballCol } : {}))), A = R.filter(r => r.c), pc = A.map(r => 100 * Math.abs(2 * r.c!.r / r.d - 1)).sort((a, b) => a - b), held = share(A.map(r => Math.abs(2 * r.c!.r - r.d) < HOLD * r.c!.sdDiameterPx));
  console.log(`coloured balls: ${A.length} of ${R.length} answered, held ${held.toFixed(3)}, off by typical ${pc[pc.length >> 1].toFixed(1)}%, 95% ${pc[Math.floor(0.95 * pc.length)].toFixed(1)}%, worst ${pc[pc.length - 1].toFixed(1)}%`); expect(A.length / R.length).toBeGreaterThan(0.9); expect(held).toBeGreaterThanOrEqual(0.9); expect(pc[pc.length >> 1]).toBeLessThan(4);
});
test('saying which lens was used narrows the range, and lists of lenses do not lead it far off', { timeout: 60000 }, () => {
  const W: number[] = [], N: number[] = [], e: number[] = []; for (let k = 120000; k < 120025; k++) { const q = scene(k), ball = q.ball(0.3); if (ball.length < 4) continue; const rest = q.input().ball, a = shot(q, { ball: rest }, ball).ball!, b = shot(q, { ball: rest, lens: 'main' }, ball).ball!, c = shot(q, { ball: rest, lens: ['main', 'ultrawide', 'tele2x'] }, ball).ball!; expect(a.speedMps).toBeCloseTo(b.speedMps, 9); W.push(a.speedSd / a.speedMps); N.push(b.speedSd / b.speedMps); e.push(100 * Math.abs(c.speedMps / MPH / q.T.ballMph - 1)); }
  const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]; console.log('range, lens unsaid', (196 * mid(W)).toFixed(1), '% said', (196 * mid(N)).toFixed(1), '% | list, worst', Math.max(...e).toFixed(1), '%'); expect(mid(N)).toBeLessThan(0.6 * mid(W)); expect(Math.max(...e)).toBeLessThan(20);
});
test('no usable ball width gives nothing at all, not a guess', () => { const q = scene(20001), i = q.input(); for (const diameterPx of [0, NaN, -3]) expect(shot(q, { ball: { ...i.ball, diameterPx } })).toEqual({ est: null, ball: null, club: null }); });
