// Where the phone is and which way it looks, worked out from the resting ball. Same directions as the flight model:
// x toward the target, y up, z right of the target, metres, zero at the middle of the resting ball. Angles in radians.
import { BALL_DIAMETER_M, type Vec3 } from '../flight/fly';
export interface View { f: number; cx: number; cy: number; yaw: number; pitch: number; roll: number; D: number; u0: number; v0: number } // yaw + looks right of the target line, pitch + looks up, roll + the scene looks turned clockwise
export interface Camera extends View { pos: Vec3; ahead: Vec3; right: Vec3; up: Vec3 }
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unroll = (c: View, u: number, v: number): [number, number] => { const k = Math.cos(c.roll), s = Math.sin(c.roll), x = u - c.cx, y = v - c.cy; return [(x * k + y * s) / c.f, (-x * s + y * k) / c.f]; };
export function cameraAt(v: View): Camera {
  const { cos, sin } = Math, ahead: Vec3 = [cos(v.pitch) * cos(v.yaw), sin(v.pitch), cos(v.pitch) * sin(v.yaw)], right: Vec3 = [-sin(v.yaw), 0, cos(v.yaw)], up: Vec3 = [-sin(v.pitch) * cos(v.yaw), cos(v.pitch), -sin(v.pitch) * sin(v.yaw)];
  const [a, b] = unroll(v, v.u0, v.v0); return { ...v, ahead, right, up, pos: [0, 1, 2].map(j => -v.D * (ahead[j] + a * right[j] - b * up[j])) as Vec3 };
}
/** Pixel of a point in space, and its depth z along the lens axis. */
export function project(c: Camera, p: Vec3): { u: number; v: number; z: number } {
  const d: Vec3 = [p[0] - c.pos[0], p[1] - c.pos[1], p[2] - c.pos[2]], z = dot(d, c.ahead), x = c.f * dot(d, c.right) / z, y = -c.f * dot(d, c.up) / z, k = Math.cos(c.roll), s = Math.sin(c.roll);
  return { u: c.cx + x * k - y * s, v: c.cy + x * s + y * k, z };
}
/** Direction in space (length 1) that a pixel looks along. */
export function rayOf(c: Camera, u: number, v: number): Vec3 {
  const [a, b] = unroll(c, u, v), d = [0, 1, 2].map(j => c.ahead[j] + a * c.right[j] - b * c.up[j]) as Vec3, n = Math.hypot(...d); return [d[0] / n, d[1] / n, d[2] / n];
}
export const elevationOf = (c: Camera, u: number, v: number) => Math.asin(rayOf(c, u, v)[1]);
/** Average width of the ball's outline. A sphere off to one side of the lens axis is drawn stretched outward by 1 / cos(angle). */
export function ballSizePx(c: Camera, p: Vec3): number {
  const d: Vec3 = [p[0] - c.pos[0], p[1] - c.pos[1], p[2] - c.pos[2]], z = dot(d, c.ahead); return c.f * BALL_DIAMETER_M / z * Math.sqrt(Math.hypot(...d) / z);
}
