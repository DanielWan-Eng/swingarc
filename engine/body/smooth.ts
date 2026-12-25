// Smoothing that looks both ways in time, so it never lags, and that picks its own width: wide while the golfer is still, narrow at impact.
export interface Sample { t: number; x: number; y: number; s: number; f?: number } // s = shake of this sample, pixels, one sd; f = when its picture started, if this spot was read later than that
export interface Fit { x: number; y: number; vx: number; vy: number; ax: number; ay: number; sd: number; vsd: number; gap: number; hit: boolean } // gap = time between the samples on either side; hit = there is a sample at this very moment
const WIDTHS = [0.008, 0.012, 0.017, 0.024, 0.034, 0.048, 0.068, 0.095, 0.13], AGREE = 1.3;
const median = (a: number[]) => { const b = Float64Array.from(a).sort(), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };
/** Shake of each sample, read from how far it sits off the straight line between its neighbours. Real movement is nearly straight over that time. */
export function shake(p: { t: number; x: number; y: number }[]): number[] {
  const e = p.map((q, i) => { if (!i || i === p.length - 1) return NaN; const a = p[i - 1], b = p[i + 1], u = (q.t - a.t) / (b.t - a.t), k = Math.sqrt(1 + u * u + (1 - u) ** 2); return Math.hypot(q.x - a.x - u * (b.x - a.x), q.y - a.y - u * (b.y - a.y)) / k; }), ok = e.filter(isFinite), all = median(ok) / 1.177;
  if (!ok.length) return p.map(() => 0); // 1.177 = middle value of a two-axis error with sd 1
  const every = 6, local = Array.from({ length: Math.ceil(p.length / every) }, (_, k) => { const near = e.slice(Math.max(0, k * every - 8), k * every + 14).filter(isFinite); return Math.max(0.5 * all, near.length >= 5 ? median(near) / 1.177 : all); }); return e.map((_, i) => local[Math.floor(i / every)]);
}
/** Weighted curve (position, speed, acceleration) through samples lo to hi around t. One pass, no memory use: this runs for every joint in every picture. */
function curve(p: Sample[], lo: number, hi: number, t: number, h: number) {
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, q0 = 0, q1 = 0, q2 = 0, q3 = 0, q4 = 0, x0 = 0, x1 = 0, x2 = 0, y0 = 0, y1 = 0, y2 = 0; const bx = p[lo].x, by = p[lo].y;
  for (let i = lo; i < hi; i++) { const o = p[i], d = (o.t - t) / h, r = d < 0 ? -d : d; if (r >= 1) continue; const u = 1 - r * r * r, w = u * u * u, d2 = d * d, X = w * (o.x - bx), Y = w * (o.y - by), z = w * w * o.s * o.s; s0 += w; s1 += w * d; s2 += w * d2; s3 += w * d2 * d; s4 += w * d2 * d2; q0 += z; q1 += z * d; q2 += z * d2; q3 += z * d2 * d; q4 += z * d2 * d2; x0 += X; x1 += X * d; x2 += X * d2; y0 += Y; y1 += Y * d; y2 += Y * d2; }
  const a = s2 * s4 - s3 * s3, b = s2 * s3 - s1 * s4, c = s1 * s3 - s2 * s2, e = s0 * s4 - s2 * s2, f = s1 * s2 - s0 * s3, g = s0 * s2 - s1 * s1, det = s0 * a + s1 * b + s2 * c; if (!(det > 1e-9 * s0 * s0 * s0)) return null;
  const spread = (l: number, m: number, n: number) => Math.sqrt(Math.max(0, l * l * q0 + 2 * l * m * q1 + (m * m + 2 * l * n) * q2 + 2 * m * n * q3 + n * n * q4)) / det;
  return { x: bx + (a * x0 + b * x1 + c * x2) / det, y: by + (a * y0 + b * y1 + c * y2) / det, vx: (b * x0 + e * x1 + f * x2) / det / h, vy: (b * y0 + e * y1 + f * y2) / det / h, ax: 2 * (c * x0 + f * x1 + g * x2) / det / h / h, ay: 2 * (c * y0 + f * y1 + g * y2) / det / h / h, sd: spread(a, b, c), vsd: spread(b, e, f) / h };
}
/** Best value at time t: widens the window for as long as the answer stays the same within its own error, then stops. */
export function smoothAt(p: Sample[], t: number): Fit | null {
  if (p.length < 4 || t < p[0].t - 1e-6 || t > p[p.length - 1].t + 1e-6) return null;
  let a = 0, b = p.length; while (a < b) { const m = (a + b) >> 1; if (p[m].t < t) a = m + 1; else b = m; } // first sample at or after t
  const L = p[Math.max(0, Math.min(a, p.length - 1) - (a > 0 && p[Math.min(a, p.length - 1)].t !== t ? 1 : 0))], R = p[Math.min(a, p.length - 1)], gap = Math.max(0, R.t - L.t); let best: ReturnType<typeof curve> = null, x0 = -Infinity, x1 = Infinity, y0 = -Infinity, y1 = Infinity;
  for (const width of WIDTHS) {
    const h = Math.max(width, 0.75 * gap); let lo = a, hi = a; while (lo > 0 && p[lo - 1].t > t - h) lo--; while (hi < p.length && p[hi].t < t + h) hi++; if (hi - lo < 5) continue;
    const c = curve(p, lo, hi, t, h); if (!c) continue; const r = AGREE * c.sd + 1e-9; x0 = Math.max(x0, c.x - r); x1 = Math.min(x1, c.x + r); y0 = Math.max(y0, c.y - r); y1 = Math.min(y1, c.y + r); if (best && (x0 > x1 || y0 > y1)) break; best = c;
  }
  if (!best) { // sparse samples: a curve through the nearest four
    const lo = Math.max(0, Math.min(p.length - 4, a - 2)), q = p.slice(lo, lo + 4), h = 1.4 * Math.max(...q.map(s => Math.abs(s.t - t)), 1e-3); best = curve(q, 0, 4, t, h); if (!best) return null;
  }
  return { ...best, gap, hit: Math.min(Math.abs(L.t - t), Math.abs(R.t - t)) < 2e-5 };
}
/** Speed at time t from a cubic through the samples between a and b. smoothAt is made for position: it flattens a speed peak by 4 to 10%, this does not. Keep b at or before impact, where the speed breaks. */
export function speedAt(p: Sample[], t: number, a: number, b: number): { vx: number; vy: number; sd: number } | null {
  const P = p.filter(q => q.t >= a - 1e-6 && q.t <= b + 1e-6), n = 4, h = (b - a) / 2; if (P.length < n + 2) return null;
  const A: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n + 3 }, (_, j) => +(j === n + 2 && i === 1))), pow = (u: number) => [1, u, u * u, u * u * u]; // columns: sums, x, y, and the one needed for the error of the speed
  for (const q of P) { const u = pow((q.t - t) / h), d = [...u, q.x - P[0].x, q.y - P[0].y]; for (let i = 0; i < n; i++) for (let j = 0; j < n + 2; j++) A[i][j] += u[i] * d[j]; }
  for (let i = 0; i < n; i++) { let m = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r; [A[i], A[m]] = [A[m], A[i]]; const k = A[i][i]; if (Math.abs(k) < 1e-9) return null; A[i] = A[i].map(v => v / k); for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; A[r] = A[r].map((v, c) => v - f * A[i][c]); } }
  let e = 0; for (const q of P) { const u = pow((q.t - t) / h), at = (c: number) => u.reduce((s, z, i) => s + z * A[i][c], 0); e += (q.x - P[0].x - at(n)) ** 2 + (q.y - P[0].y - at(n + 1)) ** 2; }
  return { vx: A[1][n] / h, vy: A[1][n + 1] / h, sd: 1.8 * Math.sqrt(Math.max(e / 2 / (P.length - n), P.reduce((s, q) => s + q.s * q.s, 0) / P.length) * A[1][n + 2]) / h }; // 1.8: neighbouring pictures shake together, so they count for less than their number
}
