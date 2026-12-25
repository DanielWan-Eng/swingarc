// Turns a bench shot into what the camera code expects: the same camera and points, written in the camera code's own axes.
import type { Camera, CameraInput } from '../engine/calibrate/camera';
import type { Vec3 } from '../engine/flight/fly';
import { makeShot, randomShot } from './bench';
import { rng } from './bench/noise';
export const RAD = Math.PI / 180, KIND: Record<string, string> = { driver: 'driver', wood: '3-wood', iron: '7-iron', wedge: 'pitching-wedge' };
export function scene(seed: number, fixed: Parameters<typeof randomShot>[1] = {}) {
  const o = randomShot(seed, { ...fixed, camera: { view: 'face_on', shakeDeg: 0, ...fixed.camera } }), s = makeShot({ ...o, beforeS: 0.06 }), T = s.truth, yaw = T.camera.yawDeg * RAD, g = rng(seed * 31 + 7);
  const toCam = (p: Vec3): Vec3 => [-Math.sin(yaw) * p[0] + Math.cos(yaw) * p[2], p[1], Math.cos(yaw) * p[0] + Math.sin(yaw) * p[2]]; // right of the picture, up, away
  const cam: Camera = { f: T.focalPx, cx: T.cx, cy: T.cy, k1: T.k1, k2: T.k2, pitch: T.camera.pitchDeg * RAD, roll: T.camera.rollDeg * RAD, C: toCam(T.camera.p) }, d = toCam([1, 0, 0]), toTarget: 1 | -1 = d[0] > 0 ? 1 : -1, offSquareDeg = Math.asin(d[2]) / RAD, kind = KIND[o.club!];
  /** What the app would know: ball seen with 1% doubt in its width, nothing else. */
  const input = (sizeSd = 0.01): CameraInput => ({ width: s.width, height: s.height, ball: { u: T.rest.u, v: T.rest.v, diameterPx: T.rest.d * (1 + sizeSd * g.n()), sdPx: sizeSd * T.rest.d }, teeM: Math.max(0, T.ballHeightM - 0.0213) });
  const head = (noisePx: number) => T.frames.filter(f => f.head.at < T.contactS).map(f => ({ t: f.trueT, u: f.head.u + noisePx * g.n(), v: f.head.v + noisePx * g.n() }));
  const ball = (noisePx: number) => T.frames.filter(f => f.ball.at > T.impactS + 0.001 && f.ball.inFrame).map(f => ({ t: f.trueT, u: f.ball.u + noisePx * g.n(), v: f.ball.v + noisePx * g.n() }));
  return { o, s, T, cam, toCam, toTarget, offSquareDeg, kind, input, head, ball, g };
}
