// Computer-made shots with known answers. Test code only.
import { fly } from '../engine/flight/fly';
export function rng(seed: number) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  return { u, n };
}
export interface Shot { ballMph: number; launchDeg: number; startDeg: number; spinRpm: number }
export interface Cam { f: number; D: number; cx: number; cy: number; u0: number; v0: number; w: number; h: number; dir: 1 | -1; readoutS?: number }
export const CAM: Cam = { f: 1397, D: 4, cx: 960, cy: 540, u0: 1000, v0: 860, w: 1920, h: 1080, dir: 1 };
/** Pixel position of the ball t seconds after impact, using the full flight model (gravity, drag, lift). */
export function project(shot: Shot, cam: Cam) {
  const path = fly({ ...shot, dt: 0.0005 })!.path;
  const X0 = (cam.u0 - cam.cx) * cam.D / cam.f, Y0 = -(cam.v0 - cam.cy) * cam.D / cam.f;
  return (t: number) => {
    const i = Math.min(path.length - 2, Math.max(0, Math.floor(t / 0.0005))), k = t / 0.0005 - i;
    const p = [0, 1, 2].map(j => path[i].p[j] + k * (path[i + 1].p[j] - path[i].p[j]));
    const z = cam.D + p[2];
    return { u: cam.cx + cam.f * (X0 + cam.dir * p[0]) / z, v: cam.cy - cam.f * (Y0 + p[1]) / z, d: cam.f * 0.04267 / z };
  };
}
/** Frames at fps, first frame lands `phase` of a frame after impact. Rolling shutter if cam.readoutS is set. */
export function shoot(shot: Shot, cam: Cam, o: { fps: number; phase: number; noisePx: number; seed: number }) {
  const at = project(shot, cam), r = rng(o.seed), pts: { t: number; u: number; v: number }[] = [], t0 = 1.2345;
  for (let i = 0; i < 40; i++) {
    const tf = (i + o.phase) / o.fps;
    let q = at(tf);
    for (let k = 0; k < 4 && cam.readoutS; k++) q = at(tf + (q.v / cam.h) * cam.readoutS);
    if (q.u < 8 || q.u > cam.w - 8 || q.v < 8) break;
    pts.push({ t: t0 + tf, u: q.u + o.noisePx * r.n(), v: q.v + o.noisePx * r.n() });
  }
  return { pts, t0 };
}
