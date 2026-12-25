// Exact place of the clubhead in one picture: draw a round patch smeared along its travel over the background, and move it until the
// drawing matches. Uses the whole streak, so it is not pulled about by a patchy background as a plain centre of brightness would be.
export interface Pane { now: Float32Array; back: Float32Array; noise: Float32Array; x0: number; y0: number; w: number; h: number }
export interface Patch { x: number; y: number; /** half the width across the travel */ r: number; /** half the length along the travel, standing still */ half: number; /** smear along the travel */ long: number }
export interface Fit extends Patch { sd: number; /** brightness step of the head against what is behind it, in noise units */ clear: number; /** share of the change under the patch that the drawing explains */ share: number; cost: number }
/** Background and its restlessness from the same window in other frames. */
export function pane(now: Float32Array, B: Float32Array[], x0: number, y0: number, w: number, h: number): Pane {
  const n = B.length, back = new Float32Array(w * h), noise = new Float32Array(w * h), v = new Float32Array(n), a = n >> 2, b = n - 1 - a;
  for (let k = 0; k < back.length; k++) { for (let i = 0; i < n; i++) v[i] = B[i][k]; v.sort(); back[k] = n & 1 ? v[n >> 1] : (v[n >> 1] + v[(n >> 1) - 1]) / 2; noise[k] = 1.5 + 0.6 * (v[b] - v[a]); }
  return { now, back, noise, x0, y0, w, h };
}
const clamp = (v: number) => v < 0 ? 0 : v > 1 ? 1 : v;
export interface Match { /** how much better than no head at all: more negative is better */ cost: number; clear: number; share: number; left: number }
const FIRM = 0.15; // best of 0.015, 0.05 and 0.15 on the fitting shots
const NOTHING: Match = { cost: Infinity, clear: 0, share: 0, left: 1 };
/** How well the best-coloured patch at this place explains the picture. The colour may change steadily across the head: a sunlit crown beside a dark face.
 *  ux, uy: direction of travel. inner: side of the travel the hands are on, +1 or -1 (0 unknown). */
export function match(P: Pane, q: Patch, ux: number, uy: number, inner: number, hop = 1): Match {
  const { now, back, noise, w, h } = P, L = Math.max(1, q.long), R = q.r, E = q.half - q.r, cx = q.x - P.x0, cy = q.y - P.y0, far = R + 1, reach = q.half + L / 2 + 1;
  const bx = Math.abs(ux) * reach + Math.abs(uy) * far, by = Math.abs(uy) * reach + Math.abs(ux) * far, xa = Math.max(0, Math.floor(cx - bx)), xb = Math.min(w - 1, Math.ceil(cx + bx)), ya = Math.max(0, Math.floor(cy - by)), yb = Math.min(h - 1, Math.ceil(cy + by));
  let a00 = 0, a01 = 0, a02 = 0, a11 = 0, a12 = 0, a22 = 0, b0 = 0, b1 = 0, b2 = 0, n = 0, seen = 0; const G = grow((xb - xa + 1) * (yb - ya + 1) * 6);
  for (let y = ya; y <= yb; y += hop) for (let x = xa; x <= xb; x += hop) {
    const X = x - cx, Y = y - cy, u = X * ux + Y * uy, U = Math.abs(u), v = Y * ux - X * uy, V = Math.abs(v); if (V > R + 0.5) continue;
    const c = Math.sqrt(Math.max(0, (R + 0.3) ** 2 - V * V)) + E, over = Math.min(U + c, L / 2) - Math.max(U - c, -L / 2); if (over <= 0) continue; const a = Math.min(1, over / L) * clamp(R + 1 - V);
    const k = y * w + x, s = inner && v * inner > 0.6 * R ? 2.5 * noise[k] : noise[k], b = back[k], d = now[k] - b, g = d + a * b, W = 1 / (s * s), p = a * u / (q.half + L / 2), r = a * v / R; // the shaft joins on the inner side: believe it less there
    a00 += W * a * a; a01 += W * a * p; a02 += W * a * r; a11 += W * p * p; a12 += W * p * r; a22 += W * r * r; b0 += W * a * g; b1 += W * p * g; b2 += W * r * g; G[n++] = a; G[n++] = p; G[n++] = r; G[n++] = g; G[n++] = d; G[n++] = s; seen += a;
  }
  if (n < 48 || a00 <= 0) return NOTHING; a11 += FIRM * a00; a22 += FIRM * a00; // steady change of colour, but not for free
  const D = a00 * (a11 * a22 - a12 * a12) - a01 * (a01 * a22 - a12 * a02) + a02 * (a01 * a12 - a11 * a02), h0 = (b0 * (a11 * a22 - a12 * a12) - a01 * (b1 * a22 - a12 * b2) + a02 * (b1 * a12 - a11 * b2)) / D, h1 = (a00 * (b1 * a22 - b2 * a12) - b0 * (a01 * a22 - a12 * a02) + a02 * (a01 * b2 - b1 * a02)) / D, h2 = (a00 * (a11 * b2 - a12 * b1) - a01 * (a01 * b2 - b1 * a02) + b0 * (a01 * a12 - a11 * a02)) / D;
  let cost = 0, none = 0, left = 0, dd = 0, clear = 0;
  for (let i = 0; i < n; i += 6) { const a = G[i], s = G[i + 5], e = (G[i + 3] - a * h0 - G[i + 1] * h1 - G[i + 2] * h2) / s, e2 = e * e, d2 = (G[i + 4] / s) ** 2, q1 = e2 / (1 + e2 / 25); cost += q1 - d2 / (1 + d2 / 25); left += q1 * a; if (a > 0.15) { dd += d2; none += e2; clear += Math.abs(G[i + 4]) / s * a; } }
  return { cost: cost * hop * hop, clear: clear / (seen || 1), share: dd ? 1 - none / dd : 0, left: left / (seen || 1) };
}
let G0 = new Float64Array(6e4); const grow = (n: number) => G0.length >= n ? G0 : (G0 = new Float64Array(2 * n));
/** loose: how far off the guess may be, along and across the travel. keep: which of size, length and smear are already known. */
export function fitHead(P: Pane, q0: Patch, ux: number, uy: number, inner: number, loose: { along: number; across: number }, keep: { size: boolean; smear: boolean }): Fit | null {
  let best = q0, low = Infinity; const hop = q0.r > 5 ? 2 : 1, tryIt = (q: Patch, h: number) => { const c = match(P, q, ux, uy, inner, h).cost; if (c < low) { low = c; best = q; return true; } return false; };
  const na = Math.min(7, Math.ceil(loose.along / Math.max(1, 0.45 * q0.half + 0.1 * q0.long))), nc = Math.min(4, Math.ceil(loose.across / Math.max(1, 0.5 * q0.r)));
  for (const kr of keep.size ? [1] : [0.7, 1.1]) for (const ke of keep.size ? [q0.half / q0.r] : [1, 1.7]) for (const kl of keep.smear ? [1] : [0.4, 1.6]) for (let a = -na; a <= na; a++) for (let c = -nc; c <= nc; c++) { const A = na ? a / na * loose.along : 0, C = nc ? c / nc * loose.across : 0, r = q0.r * kr; tryIt({ x: q0.x + A * ux - C * uy, y: q0.y + A * uy + C * ux, r, half: r * ke, long: q0.long * kl }, hop); }
  low = match(P, best, ux, uy, inner, 1).cost; let s = Math.max(1, 0.25 * q0.r);
  for (let it = 0; it < 26 && s > 0.06; it++) {
    const b = best, go: Patch[] = [[s, 0], [-s, 0], [0, s], [0, -s]].map(([a, c]) => ({ ...b, x: b.x + a * ux - c * uy, y: b.y + a * uy + c * ux }));
    if (!keep.size) go.push({ ...b, r: b.r + s / 2, half: Math.max(b.half, b.r + s / 2) }, { ...b, r: b.r - s / 2 }, { ...b, half: b.half + s }, { ...b, half: b.half - s }, ...[s, -s].map(a => ({ ...b, half: b.half + s / 2, x: b.x + a / 2 * ux, y: b.y + a / 2 * uy }))); if (!keep.smear) go.push({ ...b, long: b.long + s }, { ...b, long: Math.max(1, b.long - s) });
    let moved = false; for (const g of go) if (keep.size || (g.r < 2 * q0.r && g.r > Math.max(1.2, 0.4 * q0.r) && g.half >= g.r && g.half < 2.6 * g.r && g.long < 2.5 * q0.long + q0.r)) moved = tryIt(g, 1) || moved; if (!moved) s /= 2;
  }
  const m = match(P, best, ux, uy, inner, 1); if (m.cost === Infinity) return null;
  // Error from how sharply the match worsens when the patch is moved.
  const e = 1.5, rise = (dx: number, dy: number) => { const c = [1, -1].map(k => match(P, { ...best, x: best.x + k * dx, y: best.y + k * dy }, ux, uy, inner).cost); return Math.max(1e-6, (c[0] + c[1]) / 2 - m.cost); }, own = Math.max(1, m.left);
  const sd = Math.hypot(...[rise(e * ux, e * uy), rise(-e * uy, e * ux)].map(r => e * Math.sqrt(6 * own / r))) / Math.SQRT2; // 6: neighbouring pixels share their noise
  return { ...best, sd, clear: m.clear, share: m.share, cost: m.cost };
}
