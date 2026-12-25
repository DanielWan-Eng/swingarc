// Least squares with known spreads: every residual is already divided by its own 1 sd, so the answer's spread comes out honest.
// Things we do not know exactly (lens, tilt, wind) go in as extra unknowns with a residual for what we do know about them.
export interface Solved { q: number[]; cov: number[][]; r: number[]; cost: number }
/** Inverse of a symmetric matrix that is positive after scaling. Returns null when some unknown is not pinned down at all. */
export function invert(H: number[][]): number[][] | null {
  const n = H.length, s = H.map((r, i) => 1 / Math.sqrt(r[i])), A = H.map((r, i) => [...r.map((x, j) => x * s[i] * s[j]), ...r.map((_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    if (!(Math.abs(A[p][i]) > 1e-13)) return null; [A[i], A[p]] = [A[p], A[i]];
    const d = A[i][i]; for (let c = 0; c < 2 * n; c++) A[i][c] /= d;
    for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; if (f) for (let c = i; c < 2 * n; c++) A[r][c] -= f * A[i][c]; }
  }
  return A.map((r, i) => r.slice(n).map((x, j) => x * s[i] * s[j]));
}
/** `step` is a small change of each unknown, used to feel the slope. */
export function leastSquares(res: (q: number[]) => number[], q0: number[], step: number[], o: { rounds?: number } = {}): Solved {
  const n = q0.length, sum = (r: number[]) => { let s = 0; for (const x of r) s += x * x; return isFinite(s) ? s : Infinity; };
  let q = [...q0], r = res(q), cost = sum(r), lam = 1e-3, H: number[][] = [];
  for (let it = 0; it < (o.rounds ?? 40); it++) {
    const J = step.map((h, j) => { const a = [...q], b = [...q]; a[j] += h; b[j] -= h; const ra = res(a), rb = res(b); return ra.map((x, k) => (x - rb[k]) / (2 * h)); });
    H = J.map((a, i) => J.map((b, j) => { if (j < i) return 0; let s = 0; for (let k = 0; k < a.length; k++) s += a[k] * b[k]; return s; })); for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) H[i][j] = H[j][i];
    const g = J.map(a => { let s = 0; for (let k = 0; k < a.length; k++) s -= a[k] * r[k]; return s; });
    let gain = -1;
    for (let tr = 0; tr < 9 && gain < 0; tr++) {
      const inv = invert(H.map((row, a) => row.map((x, b) => a === b ? x * (1 + lam) + 1e-30 : x)));
      if (inv) { const qn = q.map((x, a) => { let s = x; for (let b = 0; b < n; b++) s += inv[a][b] * g[b]; return s; }), rn = res(qn), c = sum(rn); if (c <= cost) { gain = cost - c; q = qn; r = rn; cost = c; lam = Math.max(1e-9, lam / 10); continue; } }
      lam *= 10;
    }
    if (gain < 1e-7 * (1 + cost)) break;
  }
  return { q, cov: invert(H) ?? H.map(row => row.map(() => Infinity)), r, cost };
}
/** Spread of any figure worked out from the unknowns, with all their links to each other counted. */
export function spreadOf(f: (q: number[]) => number, s: Solved, step: number[]): number {
  const g = step.map((h, j) => { const a = [...s.q], b = [...s.q]; a[j] += h; b[j] -= h; return (f(a) - f(b)) / (2 * h); });
  return Math.sqrt(Math.max(0, g.reduce((t, x, i) => t + x * g.reduce((u, y, j) => u + y * s.cov[i][j], 0), 0)));
}
export const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 : NaN; };
