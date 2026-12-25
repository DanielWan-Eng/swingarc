import { expect, test } from 'vitest';
import { BALL_DIAMETER_M } from '../engine/flight/fly';
import { ballSizePx, cameraAt, elevationOf, project } from '../engine/dtl/camera';
import { leastSquares } from '../engine/dtl/solve';
const RAD = Math.PI / 180, pic = { cx: 960, cy: 540, f: 1397 };
test('camera placed from the resting ball: that ball projects back to its own pixel, for any tilt', () => {
  for (const [yaw, pitch, roll] of [[0, 0, 0], [3, -6, 2], [-4, 5, -3]]) {
    const c = cameraAt({ ...pic, yaw: yaw * RAD, pitch: pitch * RAD, roll: roll * RAD, D: 3.5, u0: 1220, v0: 930 }), p = project(c, [0, 0, 0]);
    expect(p.u).toBeCloseTo(1220, 6); expect(p.v).toBeCloseTo(930, 6); expect(p.z).toBeCloseTo(3.5, 9);
  }
});
test('right is right, up is up, and a level far point sits on the horizon', () => {
  const c = cameraAt({ ...pic, yaw: 0, pitch: -5 * RAD, roll: 2 * RAD, D: 3.5, u0: 1220, v0: 900 }), a = project(c, [50, 0, 0]);
  expect(project(c, [50, 0, 3]).u).toBeGreaterThan(a.u); expect(project(c, [50, 3, 0]).v).toBeLessThan(a.v);
  const far = project(c, [1e7, c.pos[1], 2e6]); expect(Math.abs(elevationOf(c, far.u, far.v))).toBeLessThan(1e-9);
});
test('a ball away from the middle of the picture looks stretched outward, so its average width reads large', () => {
  const c = cameraAt({ ...pic, yaw: 0, pitch: 0, roll: 0, D: 3.5, u0: 960, v0: 940 }), plain = pic.f * BALL_DIAMETER_M / 3.5; // 16 degrees below the middle
  // outline of a real sphere: rays that just touch it
  const C = c.pos, n = Math.hypot(...C), r = BALL_DIAMETER_M / 2, to = C.map(x => -x / n), side = [0, 0, 1], up = [to[1] * side[2] - to[2] * side[1], to[2] * side[0] - to[0] * side[2], to[0] * side[1] - to[1] * side[0]], s = r / n, k = Math.sqrt(1 - s * s), P: { u: number; v: number }[] = [];
  for (let a = 0; a < 360; a += 1) { const q = [0, 1, 2].map(j => C[j] + n * k * (to[j] * k + s * (Math.cos(a * RAD) * side[j] + Math.sin(a * RAD) * up[j]))) as [number, number, number]; P.push(project(c, q)); }
  const mean = 2 * Math.sqrt(P.reduce((t, p, i) => { const q = P[(i + 1) % P.length]; return t + p.u * q.v - q.u * p.v; }, 0) / 2 / Math.PI * Math.sign(1)) || 2 * Math.sqrt(Math.abs(P.reduce((t, p, i) => { const q = P[(i + 1) % P.length]; return t + p.u * q.v - q.u * p.v; }, 0)) / 2 / Math.PI);
  expect(ballSizePx(c, [0, 0, 0])).toBeCloseTo(mean, 2); expect(mean / plain).toBeGreaterThan(1.015);
});
test('least squares: right answer and right spread on a straight line', () => {
  const x = [0, 1, 2, 3, 4], y = [1, 3, 5, 7, 9], f = leastSquares(q => x.map((v, i) => (q[0] + q[1] * v - y[i]) / 0.5), [0, 0], [1e-4, 1e-4]);
  expect(f.q[0]).toBeCloseTo(1, 6); expect(f.q[1]).toBeCloseTo(2, 6); expect(Math.sqrt(f.cov[1][1])).toBeCloseTo(0.5 / Math.sqrt(10), 6);
});
