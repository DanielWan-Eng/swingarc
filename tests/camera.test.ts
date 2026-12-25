// The camera model against the bench, whose lens and pose code was written separately.
import { describe, expect, test } from 'vitest';
import { estimateCamera, levelPixel, onPlane, project, ray, swingPlane, unlevelPixel, ballDepth, type CameraInput } from '../engine/calibrate/camera';
import { scene } from './cameraScene';
const seeds = (a: number, n: number) => Array.from({ length: n }, (_, k) => a + k);
describe('pixels to sight lines and back', () => {
  test('same pixel as the bench for every pose, tilt, roll and lens bend', () => {
    for (const k of seeds(2000, 12)) { const q = scene(k); for (const f of q.T.frames) for (const p of [f.head, f.hands, f.ball]) { const m = project(q.cam, q.toCam(p.p)); if (!m || Math.abs(m.u - q.T.cx) > 1500) continue; expect(Math.hypot(m.u - p.u, m.v - p.v)).toBeLessThan(0.02); } }
  });
  test('the sight line through a pixel passes through the point that made it', () => {
    for (const k of seeds(2000, 12)) { const q = scene(k); for (const f of q.T.frames.filter(f => f.head.inFrame)) { const P = q.toCam(f.head.p), d = ray(q.cam, f.head.u, f.head.v), w = P.map((x, i) => x - q.cam.C[i]), m = w[0] * d[0] + w[1] * d[1] + w[2] * d[2]; expect(Math.hypot(...w.map((x, i) => x - m * d[i]))).toBeLessThan(2e-5); } }
  });
  test('ball depth from its width: within 0.1% wherever it sits in the picture', () => {
    for (const k of seeds(2000, 20)) { const { T, cam } = scene(k); expect(Math.abs(ballDepth(cam, T.rest.u, T.rest.v, T.rest.d) / T.rest.depth - 1)).toBeLessThan(0.001); }
  });
  test('level pixels undo tilt and roll, and go back again', () => {
    const { cam } = scene(2001), p = levelPixel(cam, 300, 900), b = unlevelPixel(cam, p.u, p.v)!; expect(Math.hypot(b.u - 300, b.v - 900)).toBeLessThan(1e-6);
    expect(Math.hypot(p.u - 300, p.v - 900)).toBeGreaterThan(5);
  });
  test('a plane seen edge-on gives no answer', () => { const { cam } = scene(2001); expect(onPlane(cam, { ...swingPlane({ slopeDeg: 0 }), n: [0, 0.05, 0] }, 500, 500)).toBeNull(); });
});
describe('camera worked out from what is known', () => {
  const run = (extra: (q: ReturnType<typeof scene>) => Partial<CameraInput>, from = 3000, n = 60) => seeds(from, n).map(k => { const q = scene(k), e = estimateCamera({ ...q.input(), ...extra(q) }), D = Math.hypot(...q.cam.C), h = q.cam.C[1] + q.T.ballHeightM; return { q, e, z: { focal: Math.log(e.cam.f / q.cam.f) / e.sd.focalFrac, distance: (e.distanceM - D) / e.sd.distanceM, height: (e.heightM - h) / e.sd.heightM, pitch: (e.cam.pitch - q.cam.pitch) / Math.PI * 180 / e.sd.pitchDeg, roll: (e.cam.roll - q.cam.roll) / Math.PI * 180 / e.sd.rollDeg, scale: Math.log(e.metresPerPixel / q.T.metresPerPixel) / e.sd.scaleFrac }, dist: Math.abs(e.distanceM / D - 1) }; });
  test('stated doubts hold the truth at least 90% of the time, for each figure', () => {
    const R = run(() => ({})), held = Object.fromEntries(Object.keys(R[0].z).map(k => [k, R.filter(r => Math.abs(r.z[k as 'focal']) < 1.96).length / R.length])); console.log('nothing extra', held); for (const v of Object.values(held)) expect(v).toBeGreaterThanOrEqual(0.9);
  });
  test('a measured distance pins the focal length to about 1.5%', () => {
    const R = run(q => ({ distanceM: Math.hypot(...q.cam.C) + 0.03 * q.g.n(), distanceSdM: 0.03 })), e = R.map(r => Math.abs(r.e.cam.f / r.q.cam.f - 1)).sort((a, b) => a - b); console.log('distance given: focal error typical', e[30].toFixed(4), '95%', e[57].toFixed(4)); expect(e[57]).toBeLessThan(0.035); expect(R.filter(r => Math.abs(r.z.focal) < 1.96).length / R.length).toBeGreaterThanOrEqual(0.9);
  });
  test('upright lines in the picture give the roll to a few tenths of a degree', () => {
    const R = run(q => ({ verticals: [-1.2, 0.3, 1.4].map(x => { const a = project(q.cam, [x, 0.1, 1.5])!, b = project(q.cam, [x, 1.1, 1.5])!; return { u1: a.u, v1: a.v, u2: b.u, v2: b.v, sdDeg: 0.3 }; }) })), e = R.map(r => Math.abs(r.e.cam.roll - r.q.cam.roll) * 180 / Math.PI).sort((a, b) => a - b); console.log('roll error typical', e[30].toFixed(2), 'worst', e[59].toFixed(2)); expect(e[57]).toBeLessThan(0.4);
  });
  test('a stick of known length on the ground beside a badly seen ball: scale error at least halved, doubt still honest', () => {
    const size = 0.04, go = (stick: boolean) => seeds(3000, 60).map(k => { const q = scene(k), a = q.offSquareDeg * Math.PI / 180, y = -q.T.ballHeightM, z = 0.02 * q.g.n(), end = (m: number) => { const p = project(q.cam, [q.toTarget * m * Math.cos(a), y, m * Math.sin(a) + z])!; return { u: p.u + 1.5 * q.g.n(), v: p.v + 1.5 * q.g.n() }; }, e = estimateCamera({ ...q.input(size), ...(stick && { stick: { a: end(-0.6), b: end(0.6), lengthM: 1.2 } }) }); return [Math.log(e.metresPerPixel / q.T.metresPerPixel), e.sd.scaleFrac]; });
    const rms = (r: number[][]) => Math.sqrt(r.reduce((s, x) => s + x[0] ** 2, 0) / r.length), a = go(false), b = go(true); console.log('scale error without and with a stick', rms(a).toFixed(4), rms(b).toFixed(4)); expect(rms(b)).toBeLessThan(rms(a) / 2); expect(b.filter(x => Math.abs(x[0]) < 1.96 * x[1]).length / 60).toBeGreaterThanOrEqual(0.9);
  });
  test('lengths that contradict each other are called out', () => { const q = scene(3001), e = estimateCamera({ ...q.input(), distanceM: 2.2 * Math.hypot(...q.cam.C) }); expect(e.notes.length).toBeGreaterThan(0); });
  test('a wrong lens is swapped for the right one when the distance is known', () => { const q = scene(3002), e = estimateCamera({ ...q.input(), lens: ['ultrawide', 'main', 'tele2x'], distanceM: Math.hypot(...q.cam.C) }); expect(e.lens).toBe('main'); });
});
