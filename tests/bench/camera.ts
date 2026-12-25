// The pretend phone: where it stands, how it shakes, and how its lens turns 3D points and solids into pixels.
import type { Vec3 } from '../../engine/flight/fly';
export const RAD = Math.PI / 180;
export const add = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
export const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
/** Turn v about the unit axis k by angle a (right-hand rule). */
export const turn = (v: Vec3, k: Vec3, a: number): Vec3 => { const c = Math.cos(a), s = Math.sin(a), x = cross(k, v), d = dot(k, v) * (1 - c); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
export interface Lens { W: number; H: number; f: number; cx: number; cy: number; k1: number; k2: number }
export interface Eye { C: Vec3; r: Vec3; d: Vec3; w: Vec3 } // place, then the picture's right, down and forward directions
/** yaw 0 looks at the target, 90 degrees looks to the right of it. Positive roll turns the scene clockwise on screen. */
export function eyeFrom(C: Vec3, yaw: number, pitch: number, roll: number): Eye {
  const cp = Math.cos(pitch), w: Vec3 = [cp * Math.cos(yaw), Math.sin(pitch), cp * Math.sin(yaw)], r0: Vec3 = [-Math.sin(yaw), 0, Math.cos(yaw)], d0 = cross(w, r0), c = Math.cos(roll), s = Math.sin(roll);
  return { C, r: add(mul(r0, c), d0, -s), d: add(mul(r0, s), d0, c), w };
}
export const toEye = (e: Eye, p: Vec3): Vec3 => { const q = add(p, e.C, -1); return [dot(e.r, q), dot(e.d, q), dot(e.w, q)]; };
/** Pixel of a point given in camera axes, with the lens bend (Brown: 1 + k1 r2 + k2 r4). */
export function pixel(L: Lens, q: Vec3) { const x = q[0] / q[2], y = q[1] / q[2], r2 = x * x + y * y, g = 1 + r2 * (L.k1 + L.k2 * r2); return { u: L.cx + L.f * g * x, v: L.cy + L.f * g * y }; }
/** Undo the lens: slope of the ray through a pixel. */
export function unbend(L: Lens, u: number, v: number): [number, number] {
  const X = (u - L.cx) / L.f, Y = (v - L.cy) / L.f; if (!L.k1 && !L.k2) return [X, Y];
  const R = Math.sqrt(X * X + Y * Y); let r = R; for (let n = 0; n < 8; n++) { const r2 = r * r, d = (r * (1 + r2 * (L.k1 + L.k2 * r2)) - R) / (1 + r2 * (3 * L.k1 + 5 * L.k2 * r2)); r -= d; if (d < 1e-9 && d > -1e-9) break; }
  const s = R ? r / R : 1; return [X * s, Y * s];
}
export interface Oval { u: number; v: number; uu: number; uv: number; vv: number; z: number } // outline: (p - c)' E^-1 (p - c) = 1
/** Exact outline of an ellipsoid (centre c, half-axis vectors ax) through a pinhole, then bent by the lens. */
export function outline(L: Lens, e: Eye, c: Vec3, ax: Vec3[]): Oval {
  const q = toEye(e, c), S = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
  for (const a of ax) { const x = dot(e.r, a), y = dot(e.d, a), z = dot(e.w, a); S[0] += x * x; S[1] += x * y; S[2] += x * z; S[3] += y * y; S[4] += y * z; S[5] += z * z; }
  const k = q[2] * q[2] - S[5], mx = (q[0] * q[2] - S[2]) / k, my = (q[1] * q[2] - S[4]) / k;
  const E0 = (S[0] - q[0] * q[0]) / k + mx * mx, E1 = (S[1] - q[0] * q[1]) / k + mx * my, E2 = (S[3] - q[1] * q[1]) / k + my * my;
  const r2 = mx * mx + my * my, g = 1 + r2 * (L.k1 + L.k2 * r2), h = 2 * (L.k1 + 2 * L.k2 * r2), a = L.f * (g + h * mx * mx), b = L.f * h * mx * my, d = L.f * (g + h * my * my);
  return { u: L.cx + L.f * g * mx, v: L.cy + L.f * g * my, uu: a * a * E0 + 2 * a * b * E1 + b * b * E2, uv: a * b * E0 + (a * d + b * b) * E1 + b * d * E2, vv: b * b * E0 + 2 * b * d * E1 + d * d * E2, z: q[2] };
}
