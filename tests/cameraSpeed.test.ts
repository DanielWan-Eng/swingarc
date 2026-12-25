// Club and ball speed measured at their own depth, on made-up shots with known truth. Clubhead points are the bench's exact ones plus 2 px of noise, ball points 0.3 px.
import { describe, expect, test } from 'vitest';
import { estimateCamera, focalFrom, project } from '../engine/calibrate/camera';
import { clubSpeed3D, measureShot3D } from '../engine/calibrate/speed3d';
import { BALL_DIAMETER_M, MPH } from '../engine/flight/fly';
import { fitBallLaunch } from '../engine/metrics/ballLaunch';
import { clubSpeedAtImpact } from '../engine/metrics/clubSpeed';
import { scoreShots, type ScoreRow } from './bench';
import { scene } from './cameraScene';
/** Seeds 9000 up are only ever reported, never fitted. The lens is said to be the main one; left out, the ranges would be far wider and prove little. */
function rows(from: number, n: number) {
  const out: ScoreRow[] = [], add = (metric: string, truth: number, value: number | undefined, sd: number | undefined, label: string, relative = true) => out.push({ metric, truth, got: value === undefined ? null : { value, sd }, relative, label });
  for (let k = from; k < from + n; k++) {
    const q = scene(k), { T, s, o } = q, i = q.input(), readout = o.readout!, head = q.head(2), ball = q.ball(0.3), f = focalFrom(69, s.width, s.height), mpp = BALL_DIAMETER_M / i.ball.diameterPx, fracSd = i.ball.sdPx / i.ball.diameterPx, spin = T.spinRpm;
    const c0 = clubSpeedAtImpact(head.map(p => ({ t: p.t, x: p.u, y: p.v })), T.contactS, mpp, { scaleSdFrac: fracSd, readout, width: s.width, height: s.height }), { ball: b, club: c } = measureShot3D({ camera: { ...i, lens: 'main' }, ball, club: head, clubName: q.kind, spinRpm: spin, toTarget: q.toTarget, readout, impactS: T.contactS });
    const b0 = fitBallLaunch({ points: ball, rest: { u: i.ball.u, v: i.ball.v, diameterPx: i.ball.diameterPx, diameterSdPx: i.ball.sdPx }, focalPx: f, cx: T.cx, cy: T.cy, height: s.height, width: s.width, spinRpm: spin, readout }), L = `seed ${k}`;
    add('club, one scale', T.clubMph, c0 ? c0.speedMps / MPH : undefined, c0 ? c0.sd / MPH : undefined, L); add('club, own depth', T.clubMph, c ? c.speedMps / MPH : undefined, c ? c.sd / MPH : undefined, L);
    if (ball.length < 4) continue; // left the picture too soon
    add('ball, one scale', T.ballMph, b0 ? b0.speedMps / MPH : undefined, b0 ? b0.speedSd / MPH : undefined, L); add('ball, own depth', T.ballMph, b ? b.speedMps / MPH : undefined, b ? b.speedSd / MPH : undefined, L);
    add('launch, one scale', T.launchDeg, b0?.launchDeg, b0?.launchSdDeg, L, false); add('launch, own depth', T.launchDeg, b?.launchDeg, b?.launchSdDeg, L, false);
  }
  return out;
}
describe('speed at the right depth', () => {
  test('80 held-out shots: better than one scale, and the range holds the truth', { timeout: 60000 }, () => {
    const S = Object.fromEntries(scoreShots(rows(9000, 80), 'camera, held out').map(s => [s.metric, s]));
    expect(S['club, own depth'].typical).toBeLessThan(S['club, one scale'].typical); // launch gets an honest range but no smaller error until the phone's level is read, see below
    for (const k of ['club, own depth', 'ball, own depth', 'launch, own depth']) { expect(S[k].held).toBeGreaterThanOrEqual(0.92); expect(S[k].missing).toBe(0); }
    expect(S['club, own depth'].typical).toBeLessThan(3); expect(S['ball, own depth'].typical).toBeLessThan(1.5); expect(S['launch, own depth'].typical).toBeLessThan(1.5);
  });
  test('says which unknown costs what, and the parts add up to the whole', () => {
    const q = scene(5003), i = q.input(), est = estimateCamera(i), c = clubSpeed3D({ est, points: q.head(2), impactS: q.T.contactS, club: q.kind, toTarget: q.toTarget, readout: q.o.readout, width: q.s.width, height: q.s.height })!;
    expect(Object.keys(c.parts)).toEqual(expect.arrayContaining(['ball size', 'focal length', 'tilt', 'roll', 'lens bend', 'not square', 'club plane', 'tracking'])); expect(c.parts['ball size']).toBeGreaterThan(0.005); expect(Math.hypot(...Object.values(c.parts)) / (c.sd / c.speedMps)).toBeGreaterThan(0.75); expect(Math.hypot(...Object.values(c.parts)) / (c.sd / c.speedMps)).toBeLessThan(1.3);
  });
  test('reading the phone level cuts the launch error to about a third', { timeout: 60000 }, () => {
    const go = (level: boolean) => { const e: number[] = []; for (let k = 9000; k < 9050; k++) { const q = scene(k), ball = q.ball(0.3), D = 180 / Math.PI; if (ball.length < 4) continue; const m = measureShot3D({ camera: { ...q.input(), ...(level && { pitchDeg: q.cam.pitch * D + 0.5 * q.g.n(), pitchSdDeg: 0.5, rollDeg: q.cam.roll * D + 0.5 * q.g.n(), rollSdDeg: 0.5 }) }, ball, club: [], clubName: q.kind, spinRpm: q.T.spinRpm, toTarget: q.toTarget, readout: q.o.readout }); e.push(Math.abs(m.ball!.launchDeg - q.T.launchDeg)); } return Math.sqrt(e.reduce((s, x) => s + x * x, 0) / e.length); };
    const a = go(false), b = go(true); console.log('launch error, rms: level guessed', a.toFixed(2), 'read', b.toFixed(2)); expect(b).toBeLessThan(0.5 * a); expect(b).toBeLessThan(0.7);
  });
  test('a stick on the ground does not get the turn of the phone the wrong way round', () => {
    for (let k = 9000; k < 9030; k++) { const q = scene(k), a = q.offSquareDeg * Math.PI / 180, end = (m: number) => project(q.cam, [q.toTarget * m * Math.cos(a), -q.T.ballHeightM, m * Math.sin(a)])!, ball = q.ball(0.3); if (ball.length < 6) continue; const m = measureShot3D({ camera: { ...q.input(), stick: { a: end(-0.6), b: end(0.6), lengthM: 1.2 } }, ball, club: [], clubName: q.kind, spinRpm: q.T.spinRpm, toTarget: q.toTarget, readout: q.o.readout }); expect(Math.abs(m.est!.offSquareDeg - q.offSquareDeg)).toBeLessThan(9); }
  });
  test('too few points gives nothing', () => { const q = scene(5003), est = estimateCamera(q.input()); expect(clubSpeed3D({ est, points: q.head(0).slice(-4), impactS: q.T.contactS, club: 'driver', toTarget: q.toTarget, width: q.s.width, height: q.s.height })).toBeNull(); });
});
