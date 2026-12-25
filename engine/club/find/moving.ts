// What moves in each small picture, and which moving spots could be a clubhead: a compact patch, better still one at the end of a thin straight shaft.
export interface Spot { x: number; y: number; r: number; /** contrast of the patch against its surroundings, in noise units */ pop: number; /** strength of the best shaft leaving it, same units */ shaft: number; /** direction from the head to the hands */ dir: number; /** share of the surroundings that is empty: a head has only its shaft beside it, hands have arms and club */ free: number; /** marked by hand */ sure?: boolean }
/** Background = what the same pixel shows a little earlier and later. fast: tight in time, for a head that moves its own width in a frame or two. */
export function offsets(fps: number, fast: boolean): number[] {
  const even = (s: number) => Math.max(2, 2 * Math.round(s * fps / 2)), s = fast ? [0.0167, 0.025, 0.0333] : [0.1, 0.2, 0.4, 0.8]; // even steps, so lamps at 120 Hz look alike
  const a = s.map(even); for (let i = 1; i < a.length; i++) a[i] = Math.max(a[i], a[i - 1] + (fps < 180 ? 1 : 2)); return a;
}
/** Which other frames show the background of frame i. Close to the hit all are taken from the same side of it, because the ball is there before and gone after. */
export function others(i: number, n: number, fps: number, fast: boolean, last: number): number[] {
  const o = offsets(fps, fast), two = o.flatMap(k => [i - k, i + k]), side = i <= last ? -1 : 1, one = [...o, ...o.map((_, j) => o[o.length - 1] + (j + 1) * (o[1] - o[0]))].map(k => i + side * k);
  return (fast && two.some(j => (j <= last) !== (i <= last)) ? one : two).filter(j => j >= 0 && j < n);
}
/** Change against the background over the local noise; soft limit so that strong body edges do not drown a faint head. */
export function change(now: Uint8Array, B: Uint8Array[], out = new Float32Array(now.length)): Float32Array {
  const n = B.length; if (n === 6) { // the usual case, with a fixed sorting order for speed
    const [A, C, D, E, F, G] = B; for (let k = 0; k < now.length; k++) {
      let a = A[k], b = C[k], c = D[k], d = E[k], e = F[k], f = G[k], t = 0;
      if (b > c) { t = b; b = c; c = t; } if (a > c) { t = a; a = c; c = t; } if (a > b) { t = a; a = b; b = t; } if (e > f) { t = e; e = f; f = t; } if (d > f) { t = d; d = f; f = t; } if (d > e) { t = d; d = e; e = t; }
      if (a < d) a = d; if (c > f) c = f; // smallest and largest dropped: a, b, e, c are the middle four
      if (b > e) { t = b; b = e; e = t; } const lo = a < b ? a : b, hi = c > e ? c : e, m = (a + b + c + e - lo - hi) / 2, v = now[k] - m, q = (v < 0 ? -v : v) / (1.6 + 0.7 * (hi - lo)); out[k] = q / (1 + q / 8);
    } return out;
  }
  const v = new Int16Array(n), a = n >> 2, b = n - 1 - a, m = n >> 1;
  for (let k = 0; k < now.length; k++) {
    for (let i = 0; i < n; i++) { const q = B[i][k]; let j = i; while (j > 0 && v[j - 1] > q) { v[j] = v[j - 1]; j--; } v[j] = q; }
    const c = n & 1 ? v[m] : (v[m] + v[m - 1]) / 2, e = Math.abs(now[k] - c) / (1.6 + 0.7 * (v[b] - v[a])); out[k] = e / (1 + e / 8);
  }
  return out;
}
export function findSpots(z: Float32Array, W: number, H: number, ballD: number, most = 36): Spot[] {
  const I = new Float64Array((W + 1) * (H + 1)); for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { s += z[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + s; } }
  const sum = (x0: number, y0: number, x1: number, y1: number) => I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
  const best = new Float32Array(W * H), size = new Uint8Array(W * H), R = [...new Set([0.45, 0.8, 1.2].map(q => Math.max(1, Math.round(q * ballD))))];
  for (const r of R) { const hop = r > 3 ? 2 : 1, g = r + Math.max(1, Math.round(0.4 * r)), o = 2 * r + 1; for (let y = r; y < H - r; y += hop) for (let x = r, n = (2 * r + 1) ** 2; x < W - r; x += hop) {
    const m = sum(x - r, y - r, x + r + 1, y + r + 1) / n; if (m < 0.8) continue;
    const X0 = Math.max(0, x - o), Y0 = Math.max(0, y - o), X1 = Math.min(W, x + o + 1), Y1 = Math.min(H, y + o + 1), x0 = Math.max(0, x - g), y0 = Math.max(0, y - g), x1 = Math.min(W, x + g + 1), y1 = Math.min(H, y + g + 1);
    const ring = (sum(X0, Y0, X1, Y1) - sum(x0, y0, x1, y1)) / ((X1 - X0) * (Y1 - Y0) - (x1 - x0) * (y1 - y0)), q = (m - ring) * Math.min(1.3, (r / R[R.length - 1]) ** 0.3 * 1.3), k = y * W + x; if (q > best[k]) { best[k] = q; size[k] = r; }
  } }
  const P: [number, number][] = []; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const k = y * W + x, q = best[k]; if (q > 0.6 && q >= best[k - 1] && q > best[k + 1] && q >= best[k - W] && q > best[k + W] && q >= best[k - W - 1] && q > best[k + W + 1] && q >= best[k - W + 1] && q > best[k + W - 1]) P.push([q, k]); }
  P.sort((a, b) => b[0] - a[0]); const out: Spot[] = [];
  for (const [q, k] of P) {
    if (out.length >= most) break; const r = size[k], x0 = k % W, y0 = (k - x0) / W; if (out.some(p => Math.hypot(p.x - x0, p.y - y0) < 0.8 * Math.max(r, 1.5))) continue;
    let s = 0, sx = 0, sy = 0; for (let y = Math.max(0, y0 - r - 1); y <= Math.min(H - 1, y0 + r + 1); y++) for (let x = Math.max(0, x0 - r - 1); x <= Math.min(W - 1, x0 + r + 1); x++) { const w = z[y * W + x]; s += w; sx += w * x; sy += w * y; }
    if (Math.min(sx / s, sy / s, W - 1 - sx / s, H - 1 - sy / s) < 0.9 * r + 1) continue; // at the edge of the picture this is as likely the shaft being cut off
    out.push({ x: sx / s, y: sy / s, r, pop: q, free: freeRound(z, W, H, sx / s, sy / s, r, s), ...shaftFrom(z, W, H, sx / s, sy / s, r, ballD) });
  }
  return out;
}
function freeRound(z: Float32Array, W: number, H: number, x: number, y: number, r: number, inside: number) {
  const level = Math.max(0.9, 0.4 * inside / (2 * r + 3) ** 2); let free = 0;
  for (let m = 0; m < 16; m++) { const c = Math.cos(m * Math.PI / 8), s = Math.sin(m * Math.PI / 8); let t = 0; for (const q of [2.2, 2.8, 3.4]) { const X = Math.round(x + (q * r + 1) * c), Y = Math.round(y + (q * r + 1) * s); if (X > 0 && Y > 0 && X < W - 1 && Y < H - 1) t += (2 * z[Y * W + X] + z[Y * W + X - 1] + z[Y * W + X + 1] + z[(Y - 1) * W + X] + z[(Y + 1) * W + X]) / 18; } if (t < level) free++; }
  return free / 16;
}
/** A thin line leaving the patch: brighter than both of its sides for most of its length. */
export function shaftFrom(z: Float32Array, W: number, H: number, x: number, y: number, r: number, ballD: number, from = 0, span = 2 * Math.PI): { shaft: number; dir: number } {
  const n = 12, a0 = 1.6 * r + 1, a1 = a0 + Math.max(10, 5 * ballD), off = Math.max(2, 0.5 * ballD), M = Math.max(5, Math.round(72 * span / (2 * Math.PI))), v = new Float32Array(n); let shaft = 0, dir = from;
  const at = (X: number, Y: number) => { X = Math.round(X); Y = Math.round(Y); return X < 0 || Y < 0 || X >= W || Y >= H ? NaN : z[Y * W + X]; };
  for (let m = 0; m < M; m++) {
    const f = from + span * (m / M - (span < 6 ? 0.5 : 0)), c = Math.cos(f), s = Math.sin(f); let c1 = 0;
    for (let i = 0; i < n; i++) { const q = a0 + (a1 - a0) * i / (n - 1), X = x + q * c, Y = y + q * s, o = off * (0.8 + 0.4 * i / n), l = at(X - o * s, Y + o * c), t = at(X + o * s, Y - o * c), e = Math.max(at(X, Y), at(X - 0.7 * s, Y + 0.7 * c)) - Math.max(l, t); if (e === e) v[c1++] = e; }
    if (c1 < 6) continue; const u = v.subarray(0, c1).sort(), q = (u[c1 >> 1] + u[Math.floor(c1 * 0.3)]) / 2; if (q > shaft) { shaft = q; dir = f; }
  }
  return { shaft, dir };
}
