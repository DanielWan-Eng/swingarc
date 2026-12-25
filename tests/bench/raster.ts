// Draws moving solids with true motion blur and rolling shutter. Works line by line along the sweep: every line opens at its own
// moment, stays open for the exposure, and adds up many instants of the scene in linear light.
import { readoutDelay, type Readout } from '../../engine/metrics/readout';
import type { Vec3 } from '../../engine/flight/fly';
import { add, cross, dot, mul, outline, pixel, toEye, unit, type Eye, type Lens } from './camera';
export interface Mat { col: [number, number, number]; spec?: number; shadow?: number; hard?: number; flat?: boolean; marks?: boolean } // col: how much light it returns, 0 to 1. Shadows are drawn on a mask of ones, darkest wins
export type Solid = { c: Vec3; ax: Vec3[]; m: Mat } | { a: Vec3; b: Vec3; ra: number; rb: number; m: Mat };
export interface Light { sun: number; sky: number; dir: Vec3 } // dir points at the sun
/** A window on the picture, in pixels of the (possibly shrunk) output. scale 1 = full size. x and y are whole; fx and fy are the part of a pixel left over when a shrunk window starts between two. */
export interface Region { x: number; y: number; w: number; h: number; scale: number; fx: number; fy: number }
export interface Exposure { t0: number; E: number; readout?: Readout } // t0: when the first line opens
export interface SpinMark { axis: Vec3; rate: number; t0: number; poles: Vec3[]; width: number } // stripes painted on the ball
/** Lamps on mains power brighten and dim twice per cycle: 120 times a second in the Americas, 100 in most other places. */
export interface Flicker { amp: number; hz: number; phase: number }
/** Lamp strength at time t, or its average over an exposure E centred on t. 1 is the steady level. */
export const glow = (k: Flicker, t: number, E = 0) => { const a = Math.PI * k.hz * E; return 1 + k.amp * (a ? Math.sin(a) / a : 1) * Math.sin(2 * Math.PI * k.hz * t + k.phase); };
const P = 8, VIEW = 15, OVAL = 0, BAR = 1; // P numbers place a solid at one moment (6: depth, 7: shade strength); VIEW numbers say which way it is seen
export function drawSolids(buf: Float32Array[], g: Region, L: Lens, x: Exposure, eye: (t: number) => Eye, solids: (t: number) => Solid[], light: Light, o: { tableS?: number; maxN?: number; mark?: SpinMark; flicker?: Flicker | null } = {}) {
  const s = g.scale, sideways = x.readout?.axis === 'x', nl = sideways ? g.w : g.h, na = sideways ? g.h : g.w, sl = sideways ? 1 : g.w, sa = sideways ? g.w : 1, l0 = sideways ? g.x + g.fx : g.y + g.fy, a00 = sideways ? g.y + g.fy : g.x + g.fx;
  const delay = (l: number) => { const f = (l + l0 + 0.5) / s - 0.5; return x.readout ? readoutDelay(f, f, { ...x.readout, width: L.W, height: L.H }) : 0; };
  const d0 = Math.min(delay(0), delay(nl - 1)), d1 = Math.max(delay(0), delay(nl - 1)), whole = x.E + (x.readout?.seconds ?? 0), dt = whole / Math.max(1, Math.ceil(whole / (o.tableS ?? 2.5e-4))), skip = Math.floor(d0 / dt) * dt, from = x.t0 + skip, M = Math.max(2, Math.ceil((d1 + x.E - skip) / dt) + 1); // the moments worked out are the same ones for every window on this frame
  const first = solids(from), K = first.length; if (!K) return;
  const mats = first.map(q => q.m), kind = first.map(q => 'c' in q ? OVAL : BAR), shows = mats.map(m => m.shadow === undefined), T = new Float64Array(M * K * P), Q = new Float64Array(M * K * VIEW), lo = new Float64Array(K).fill(Infinity), hi = new Float64Array(K).fill(-Infinity); const pace = new Float64Array(M); let prev: number[] = [];
  for (let m = 0; m < M; m++) {
    const t = from + m * dt, e = eye(t), S = solids(t);
    for (let k = 0; k < K; k++) {
      const q = S[k], j = (m * K + k) * P; let px: number[], r = 0;
      if ('c' in q) {
        const v = outline(L, e, q.c, q.ax), a = ((sideways ? v.v : v.u) + 0.5) * s - 0.5 - a00, l = ((sideways ? v.u : v.v) + 0.5) * s - 0.5 - l0, aa = (sideways ? v.vv : v.uu) * s * s + 1e-4, ll = (sideways ? v.uu : v.vv) * s * s + 1e-4, al = v.uv * s * s, sd = Math.sqrt(ll), cond = Math.sqrt(Math.max(1e-6, aa - al * al / ll));
        T[j] = a; T[j + 1] = l; T[j + 2] = 1 / cond; T[j + 3] = -al / ll / cond; T[j + 4] = 1 / sd; r = sd; px = [a, l, a, l]; if (v.z < 0.05) T[j + 4] = 1e9; T[j + 6] = v.z; if (mats[k].shadow === undefined) facing(L, e, toEye(e, q.c), sideways, light, Q, (m * K + k) * VIEW);
      } else {
        const A = toEye(e, q.a), B = toEye(e, q.b), u = pixel(L, A), v = pixel(L, B), f = L.f * s; r = Math.max(q.ra * f / A[2], q.rb * f / B[2]);
        T[j] = ((sideways ? u.v : u.u) + 0.5) * s - 0.5 - a00; T[j + 1] = ((sideways ? u.u : u.v) + 0.5) * s - 0.5 - l0; T[j + 2] = ((sideways ? v.v : v.u) + 0.5) * s - 0.5 - a00; T[j + 3] = ((sideways ? v.u : v.v) + 0.5) * s - 0.5 - l0; T[j + 4] = q.ra * f / A[2]; T[j + 5] = q.rb * f / B[2]; px = [T[j], T[j + 1], T[j + 2], T[j + 3]]; T[j + 6] = (A[2] + B[2]) / 2; if (mats[k].shadow === undefined) facing(L, e, mul(add(A, B), 0.5), sideways, light, Q, (m * K + k) * VIEW);
      }
      if (q.m.shadow) { T[j + 7] = q.m.shadow; shows[k] = true; } // shade fades as the thing rises
      lo[k] = Math.min(lo[k], px[1] - r - 1, px[3] - r - 1); hi[k] = Math.max(hi[k], px[1] + r + 1, px[3] + r + 1);
      if (m && !mats[k].shadow) pace[m - 1] = Math.max(pace[m - 1], Math.hypot(px[0] - prev[4 * k], px[1] - prev[4 * k + 1]) / dt, Math.hypot(px[2] - prev[4 * k + 2], px[3] - prev[4 * k + 3]) / dt);
      prev.splice(4 * k, 4, ...px);
    }
  }
  const C = buf.length, work = buf.map(() => new Float32Array(na)), acc = buf.map(() => new Float32Array(na)), V = new Float64Array(P), depth = new Float64Array(K);
  const lit = (m: Mat, j: number, a: number, l: number, w: number) => m.flat ? 1 : light.sky * (0.3 + 0.7 * (0.5 + 0.5 * (a * Q[j + 1] + l * Q[j + 4] + w * Q[j + 7]))) + light.sun * Math.max(0, a * Q[j + 9] + l * Q[j + 10] + w * Q[j + 11]);
  const glint = (m: Mat, j: number, a: number, l: number, w: number) => { if (!m.spec) return 0; let h = Math.max(0, a * Q[j + 12] + l * Q[j + 13] + w * Q[j + 14]); h *= h; h *= h; h *= h; h *= h; h *= h; return m.spec * h * (light.sun * 2 + light.sky * 0.4); };
  for (let l = 0; l < nl; l++) {
    const act: number[] = []; for (let k = 0; k < K; k++) if (l >= lo[k] && l <= hi[k] && shows[k]) act.push(k); // shade too faint to matter is skipped, not painted black
    if (!act.length) continue;
    const base = l * sl, open = delay(l) - skip, usual = o.flicker ? glow(o.flicker, from + open + x.E / 2, x.E) : 1; let min = na, max = -1, fastest = 0; for (let m = Math.max(0, Math.floor(open / dt)); m < M - 1 && m * dt < open + x.E; m++) fastest = Math.max(fastest, pace[m]);
    const N = Math.max(1, Math.min(o.maxN ?? 500, Math.ceil(fastest * x.E / 0.7))); // instants 0.7 px apart, counted for this line alone, so a window comes out as it does in the whole picture
    for (let n = 0; n < N; n++) {
      const tt = open + (n + 0.5) / N * x.E, f = Math.min(M - 1.000001, Math.max(0, tt / dt)), mi = Math.floor(f), w1 = f - mi, near = w1 > 0.5 ? mi + 1 : mi; let x0 = na, x1 = -1;
      if (act.length > 1) for (let i = 0; i < act.length; i++) { const k = act[i], j = (mi * K + k) * P + 6, z = depth[k] = T[j] * (1 - w1) + T[j + K * P] * w1; let h = i; while (h && depth[act[h - 1]] < z) { act[h] = act[h - 1]; h--; } act[h] = k; } // far to near, afresh each instant: club and ball can swap places while they touch
      const need = (a: number, b: number) => { // copy the untouched background in, once per instant
        a = Math.max(0, a); b = Math.min(na - 1, b); if (a > b) return false; if (x1 < 0) { x0 = a; x1 = a - 1; }
        for (let c = 0; c < C; c++) { const W = work[c], B = buf[c]; for (let i = a; i < x0; i++) W[i] = B[base + i * sa]; for (let i = x1 + 1; i <= b; i++) W[i] = B[base + i * sa]; } x0 = Math.min(x0, a); x1 = Math.max(x1, b); return true;
      };
      for (const k of act) {
        const j = (mi * K + k) * P, v0 = (near * K + k) * VIEW, m = mats[k], [R, G, Bl] = m.col, hard = m.hard ?? 1; for (let i = 0; i < P; i++) V[i] = T[j + i] * (1 - w1) + T[j + K * P + i] * w1; const dark = V[7]; if (m.shadow !== undefined && !dark) continue;
        if (kind[k] === OVAL) {
          const dl = l - V[1], q2 = dl * V[4], p = V[2], q = V[3], S2 = V[4], pad = 1 + 0.75 * Math.max(S2, p); if (Math.abs(q2) > pad) continue;
          const c0 = V[0] - q * dl / p, half = Math.sqrt(Math.max(0, pad * pad - q2 * q2)) / p, a = Math.max(0, Math.ceil(c0 - half)), b = Math.min(na - 1, Math.floor(c0 + half)); if (!need(a, b)) continue;
          for (let i = a; i <= b; i++) {
            const q1 = (i - V[0]) * p + dl * q, rho = Math.sqrt(q1 * q1 + q2 * q2);
            if (dark) { const c = 1 - dark * Math.max(0, Math.min(1, hard * (1 - rho * rho))); if (c < work[0][i]) work[0][i] = c; continue; }
            let cov = 1; if (rho > 1 - 1.5 * (S2 + p)) { const gx = q1 * p / rho, gy = (q1 * q + q2 * S2) / rho; const gr = Math.sqrt(gx * gx + gy * gy); cov = 0.5 + (1 - rho) / gr - gr / 24; /* the last part keeps the area exact on a tight curve */ if (cov <= 0) continue; if (cov > 1 || rho === 0) cov = 1; }
            const sc = rho > 1 ? 1 / rho : 1, na1 = q1 * sc, nl1 = q2 * sc, nw = Math.sqrt(Math.max(0, 1 - na1 * na1 - nl1 * nl1)); let v = lit(m, v0, na1, nl1, nw); const z = glint(m, v0, na1, nl1, nw);
            if (m.marks && o.mark) v *= paint(o.mark, from + tt, na1, nl1, nw, Q, v0);
            if (C === 1) work[0][i] += cov * (R * v + z - work[0][i]); else { work[0][i] += cov * (R * v + z - work[0][i]); work[1][i] += cov * (G * v + z - work[1][i]); work[2][i] += cov * (Bl * v + z - work[2][i]); }
          }
        } else {
          const da = V[2] - V[0], dl = V[3] - V[1], len2 = da * da + dl * dl + 1e-9, r1 = Math.max(V[4], V[5]) + 1; let u0 = 0, u1 = 1;
          if (Math.abs(dl) > 1e-6) { const p = (l - r1 - V[1]) / dl, q = (l + r1 - V[1]) / dl; u0 = Math.max(0, Math.min(p, q)); u1 = Math.min(1, Math.max(p, q)); if (u0 > u1) continue; } else if (Math.abs(l - V[1]) > r1) continue;
          const e0 = V[0] + u0 * da, e1 = V[0] + u1 * da, a = Math.max(0, Math.ceil(Math.min(e0, e1) - r1)), b = Math.min(na - 1, Math.floor(Math.max(e0, e1) + r1)); if (!need(a, b)) continue;
          for (let i = a; i <= b; i++) {
            const ya = i - V[0], yl = l - V[1], u = Math.min(1, Math.max(0, (ya * da + yl * dl) / len2)), ea = ya - u * da, el = yl - u * dl, r = V[4] + u * (V[5] - V[4]), d = Math.sqrt(ea * ea + el * el), cov = Math.min(r, d + 0.5) - Math.max(-r, d - 0.5); if (cov <= 0) continue;
            if (dark) { const c = 1 - dark * Math.min(1, cov) * Math.min(1, hard * (1 - d / (r + 1))); if (c < work[0][i]) work[0][i] = c; continue; }
            const q = Math.min(1, d / Math.max(r, 0.5)) / (d || 1), n1 = ea * q, n2 = el * q, nw = Math.sqrt(Math.max(0, 1 - n1 * n1 - n2 * n2)), v = lit(m, v0, n1, n2, nw), z = glint(m, v0, n1, n2, nw);
            if (C === 1) work[0][i] += cov * (R * v + z - work[0][i]); else { work[0][i] += cov * (R * v + z - work[0][i]); work[1][i] += cov * (G * v + z - work[1][i]); work[2][i] += cov * (Bl * v + z - work[2][i]); }
          }
        }
      }
      const g = o.flicker ? glow(o.flicker, from + tt) / usual : 1; // an instant under a bright lamp counts for more; the line's own brightness is put on at the end
      if (x1 < x0) continue; min = Math.min(min, x0); max = Math.max(max, x1);
      for (let c = 0; c < C; c++) { const A = acc[c], W = work[c], B = buf[c]; for (let i = x0; i <= x1; i++) A[i] += g * (W[i] - B[base + i * sa]); }
    }
    for (let c = 0; c < C; c++) { const A = acc[c], B = buf[c]; for (let i = min; i <= max; i++) { B[base + i * sa] += A[i] / N; A[i] = 0; } }
  }
}
/** Which side of a solid at q (camera axes) we see. Its outline is judged against the line of sight to it, not the way the camera points, so a ball crossing the picture
 *  shows more of one side. Writes the world directions of a step along the line, a step across the lines, and toward the camera, then the sun and the glint direction in those three. */
function facing(L: Lens, e: Eye, q: Vec3, sideways: boolean, light: Light, Q: Float64Array, j: number) {
  const c = unit(q), x = q[0] / q[2], y = q[1] / q[2], r2 = x * x + y * y, g = 1 + r2 * (L.k1 + L.k2 * r2), h = 2 * (L.k1 + 2 * L.k2 * r2), b = h * x * y, right: Vec3 = [g + h * y * y, -b, 0], down: Vec3 = [-b, g + h * x * x, 0]; // steps on the picture, with the lens bend undone
  const along = sideways ? down : right, over = sideways ? right : down, A = unit(add(along, c, -dot(along, c))), O = cross(c, A), B = dot(O, over) < 0 ? mul(O, -1) : O, W = mul(c, -1), world = (v: Vec3): Vec3 => add(add(mul(e.r, v[0]), e.d, v[1]), e.w, v[2]), D = [world(A), world(B), world(W)], s = D.map(v => dot(v, light.dir)), n = Math.hypot(s[0], s[1], s[2] + 1) || 1;
  for (let i = 0; i < 3; i++) { for (let k = 0; k < 3; k++) Q[j + 3 * i + k] = D[i][k]; Q[j + 9 + i] = s[i]; Q[j + 12 + i] = (s[i] + (i === 2 ? 1 : 0)) / n; }
}
/** Brightness left where a painted stripe sits, for a ball that turns about its axis from the moment it is hit. */
function paint(k: SpinMark, t: number, a: number, l: number, w: number, Q: Float64Array, j: number) {
  const x = a * Q[j] + l * Q[j + 3] + w * Q[j + 6], y = a * Q[j + 1] + l * Q[j + 4] + w * Q[j + 7], z = a * Q[j + 2] + l * Q[j + 5] + w * Q[j + 8], an = -Math.max(0, t - k.t0) * k.rate, c = Math.cos(an), s = Math.sin(an), [p, q, r] = k.axis, d = (p * x + q * y + r * z) * (1 - c);
  const X = x * c + (q * z - r * y) * s + p * d, Y = y * c + (r * x - p * z) * s + q * d, Z = z * c + (p * y - q * x) * s + r * d;
  for (const m of k.poles) if (Math.abs(X * m[0] + Y * m[1] + Z * m[2]) < k.width) return 0.08; return 1;
}
