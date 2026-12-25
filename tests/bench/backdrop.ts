// What stands still: ground, mat, net, trees and sky, looked up along the ray through each pixel.
import { readoutDelay } from '../../engine/metrics/readout';
import type { Vec3 } from '../../engine/flight/fly';
import { unbend, type Eye, type Lens } from './camera';
import { look, makeTile, type Tile } from './noise';
import type { Exposure, Light, Region } from './raster';
export type Scene = 'plain' | 'grass' | 'range' | 'net';
let tiles: { grass: Tile; soft: Tile; mat: Tile } | null = null;
const T = () => tiles ??= { grass: makeTile(11, 1024, 1.6), soft: makeTile(12, 256, 0.6), mat: makeTile(13, 512, 1.05) }, TEXEL = 0.002;
export interface Backdrop { scene: Scene; groundY: number; light: Light; shift: number; netD: number; grassK: number }
/** Fills the window with linear light. Unmoving cameras can reuse the result. */
export function drawBackdrop(buf: Float32Array[], g: Region, L: Lens, x: Exposure, eye: (t: number) => Eye, b: Backdrop, still: boolean) {
  const C = buf.length, col = [0, 0, 0], { grass, soft, mat } = T(), bright = b.light.sun * Math.max(0, b.light.dir[1]) + b.light.sky, mid = x.t0 + x.E / 2, s = g.scale;
  if (b.scene === 'plain') { for (const c of buf) c.fill(0.12); return; }
  const set = (r: number, gg: number, bl: number, k: number) => { col[0] = r * k; col[1] = gg * k; col[2] = bl * k; };
  let e = eye(mid), [r0, r1, r2] = e.r, [d0, d1, d2] = e.d, [w0, w1, w2] = e.w; const straight = !L.k1 && !L.k2, side = x.readout?.axis === 'x', eyes = still || !x.readout ? null : Array.from({ length: side ? g.w : g.h }, (_, l) => { const f = (l + (side ? g.x + g.fx : g.y + g.fy) + 0.5) / s - 0.5; return eye(mid + readoutDelay(f, f, { ...x.readout!, width: L.W, height: L.H })); });
  const e0 = eye(0), hx = e0.w[0], hz = e0.w[2], hn = Math.hypot(hx, hz), nx = hx / hn, nz = hz / hn; // the net hangs across the view
  for (let y = 0; y < g.h; y++) for (let i = 0; i < g.w; i++) {
    if (eyes && e !== eyes[side ? i : y]) { e = eyes[side ? i : y]; [r0, r1, r2] = e.r; [d0, d1, d2] = e.d; [w0, w1, w2] = e.w; }
    let p = (i + g.x + g.fx + 0.5) / s - 0.5, q = (y + g.y + g.fy + 0.5) / s - 0.5; if (straight) { p = (p - L.cx) / L.f; q = (q - L.cy) / L.f; } else [p, q] = unbend(L, p, q);
    const dx = r0 * p + d0 * q + w0, dy = r1 * p + d1 * q + w1, dz = r2 * p + d2 * q + w2, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    let dist = dy < -1e-4 ? (b.groundY - e.C[1]) / dy : Infinity, wall = false;
    if (b.scene === 'net') { const k = (b.netD - (e.C[0] * nx + e.C[2] * nz)) / (dx * nx + dz * nz); if (k > 0 && k < dist) { dist = k; wall = true; } }
    const X = e.C[0] + dx * dist, Z = e.C[2] + dz * dist, foot = dist * len / L.f / s / TEXEL;
    if (wall) { // dark cloth behind a square net
      const h = X * -nz + Z * nx, Y = e.C[1] + dy * dist, w = dist / L.f / s, line = (v: number) => { const a = Math.abs(v / 0.045 - Math.round(v / 0.045)) * 0.045; return Math.max(0, Math.min(1, (0.0012 + w / 2 - a) / w)) * Math.min(1, 0.0024 / w); };
      const c = 0.05 * (1 + 0.35 * look(soft, h * 60 + b.shift, Y * 25, 1)) * b.light.sky, n = Math.max(line(h + 0.004 * Math.sin(Y * 9)), line(Y + 0.004 * Math.sin(h * 7))); set(c * 0.9 + 0.25 * n, c + 0.25 * n, c * 1.1 + 0.25 * n, 1);
    } else if (dist < 400) {
      const onMat = b.scene !== 'grass' && Math.abs(X) < 0.75 && Math.abs(Z) < 0.78;
      if (onMat) { const n = 1 + 0.22 * look(mat, X / TEXEL, Z / TEXEL, foot * 0.8), edge = Math.abs(X) > 0.72 || Math.abs(Z) > 0.75 ? 0.4 : 1; set(0.045, 0.13, 0.055, bright * Math.max(0.1, n) * edge); }
      else if (b.scene === 'net') { const n = 1 + 0.12 * look(mat, X / TEXEL, Z / TEXEL, foot); set(0.2, 0.2, 0.21, bright * n); }
      else { // grass: fine blades, soft patches, drier spots
        const n = 1 + b.grassK * look(grass, X / TEXEL + b.shift, Z * 0.45 / TEXEL, foot * 0.7) + 0.13 * look(soft, X * 40, Z * 40 + b.shift, foot / 12), dry = 0.5 + 0.5 * Math.tanh(look(soft, X * 9 + b.shift, Z * 9, 1)); set(0.105 + 0.07 * dry, 0.2 + 0.03 * dry, 0.05 + 0.02 * dry, bright * Math.max(0.06, n));
      }
    } else { // tree line, then sky
      const az = Math.atan2(dz, dx), el = dy / Math.sqrt(dx * dx + dz * dz), top = 0.075 + 0.022 * look(soft, az * 90 + b.shift, 7, 1) + 0.006 * look(soft, az * 700, 90, 1), a = Math.max(0, Math.min(1, (el - top) * L.f * s + 0.5)), n = Math.max(0.15, 1 + 0.45 * look(grass, az * 500, el * 500, 1)), k = b.light.sky * 1.7 * (1 + 0.1 * look(soft, az * 40, el * 90 + b.shift, 1));
      col[0] = (1 - a) * 0.035 * n * bright + a * k * (0.62 - 0.2 * Math.min(1, el * 1.5)); col[1] = (1 - a) * 0.06 * n * bright + a * k * (0.72 - 0.12 * Math.min(1, el * 1.5)); col[2] = (1 - a) * 0.03 * n * bright + a * k * 0.9;
    }
    const o = y * g.w + i; if (C === 1) buf[0][o] = 0.3 * col[0] + 0.59 * col[1] + 0.11 * col[2]; else for (let c = 0; c < 3; c++) buf[c][o] = col[c];
  }
}
export const horizonVec = (azDeg: number, upDeg: number): Vec3 => { const a = azDeg * Math.PI / 180, u = upDeg * Math.PI / 180; return [Math.cos(u) * Math.cos(a), Math.sin(u), Math.cos(u) * Math.sin(a)]; };
