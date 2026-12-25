// Puts every small picture on one footing: hand shake taken out, lamp flicker evened out, so pictures far apart in time can be compared.
export interface Shift { x: number; y: number; turn: number } // where the scene of the middle frame sits in this frame: turn about the picture centre, then move
export interface Glow { nx: number; ny: number; g: Float32Array } // brightness of this frame against the middle one, on a coarse grid
type Bytes = Uint8Array;
const NONE: Shift = { x: 0, y: 0, turn: 0 };
/** Averages k x k blocks. */
export function shrink(a: ArrayLike<number>, W: number, H: number, k: number): { p: Bytes; w: number; h: number } {
  if (k === 1 && a instanceof Uint8Array) return { p: a as Bytes, w: W, h: H }; // already small: no second copy in memory
  const w = Math.floor(W / k), h = Math.floor(H / k), p = new Uint8Array(w * h), n = k * k;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < k; j++) { const q = (y * k + j) * W + x * k; for (let i = 0; i < k; i++) s += a[q + i]; } p[y * w + x] = Math.min(255, Math.max(0, s / n + 0.5)); }
  return { p, w, h };
}
const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1];
const look = (a: Bytes, W: number, H: number, x: number, y: number) => { x = x < 0 ? 0 : x > W - 1.001 ? W - 1.001 : x; y = y < 0 ? 0 : y > H - 1.001 ? H - 1.001 : y; const X = x | 0, Y = y | 0, u = x - X, v = y - Y, k = Y * W + X; return (1 - v) * ((1 - u) * a[k] + u * a[k + 1]) + v * ((1 - u) * a[k + W] + u * a[k + W + 1]); };
/** Hand shake of every frame against the middle one. People and clubs move on their own, so points that disagree are ignored. */
export function findShake(F: Bytes[], W: number, H: number): Shift[] {
  const ref = F.length >> 1, box = (a: Bytes, x: number, y: number) => (look(a, W, H, x - 0.5, y - 0.5) + look(a, W, H, x + 0.5, y - 0.5) + look(a, W, H, x - 0.5, y + 0.5) + look(a, W, H, x + 0.5, y + 0.5)) / 4, cx = (W - 1) / 2, cy = (H - 1) / 2, R = W / 2;
  const all: { x: number; y: number; v: number; gx: number; gy: number; s: number }[] = [], step = Math.max(2, Math.round(Math.sqrt(W * H / 9000)));
  for (let y = 6; y < H - 6; y += step) for (let x = 6; x < W - 6; x += step) { const gx = (box(F[ref], x + 1, y) - box(F[ref], x - 1, y)) / 2, gy = (box(F[ref], x, y + 1) - box(F[ref], x, y - 1)) / 2; all.push({ x, y, v: box(F[ref], x, y), gx, gy, s: gx * gx + gy * gy }); }
  const P = all.sort((a, b) => b.s - a.s).slice(0, 1600).filter(p => p.s > 1); if (P.length < 80) return F.map(() => NONE); // nothing in view to hold on to
  const solve = (a: Bytes, d0: Shift): Shift => {
    const d = { ...d0 };
    for (let it = 0; it < 8; it++) {
      const v = P.map(p => { const X = p.x - cx, Y = p.y - cy; return box(a, p.x + d.x - d.turn * Y, p.y + d.y + d.turn * X); }), g = mid(v.map((q, i) => (q + 8) / (P[i].v + 8))), r = v.map((q, i) => (q + 8) / g - 8 - P[i].v), s = Math.max(1, 1.48 * mid(r.map(Math.abs)));
      const A = [0, 0, 0, 0, 0, 0], b = [0, 0, 0];
      P.forEach((p, i) => { const z = r[i] / (4.7 * s); if (z * z >= 1) return; const w = (1 - z * z) ** 2, t = (-p.gx * (p.y - cy) + p.gy * (p.x - cx)) / R; A[0] += w * p.gx * p.gx; A[1] += w * p.gx * p.gy; A[2] += w * p.gx * t; A[3] += w * p.gy * p.gy; A[4] += w * p.gy * t; A[5] += w * t * t; b[0] -= w * p.gx * r[i]; b[1] -= w * p.gy * r[i]; b[2] -= w * t * r[i]; });
      const [a0, a1, a2, a3, a4, a5] = A, D = a0 * (a3 * a5 - a4 * a4) - a1 * (a1 * a5 - a4 * a2) + a2 * (a1 * a4 - a3 * a2); if (!(D > 1e-9 * a0 * a3 * a5)) return d0;
      const X = (b[0] * (a3 * a5 - a4 * a4) - a1 * (b[1] * a5 - a4 * b[2]) + a2 * (b[1] * a4 - a3 * b[2])) / D, Y = (a0 * (b[1] * a5 - b[2] * a4) - b[0] * (a1 * a5 - a4 * a2) + a2 * (a1 * b[2] - b[1] * a2)) / D, T = (a0 * (a3 * b[2] - a4 * b[1]) - a1 * (a1 * b[2] - b[1] * a2) + b[0] * (a1 * a4 - a3 * a2)) / D / R;
      const c = (q: number, m: number) => Math.max(-m, Math.min(m, q)); d.x += c(X, 2); d.y += c(Y, 2); d.turn += c(T, 0.02); if (Math.hypot(X, Y, T * R) < 0.004) break;
    }
    return d;
  };
  const S = F.map(() => NONE); for (let i = ref + 1; i < F.length; i++) S[i] = solve(F[i], S[i - 1]); for (let i = ref - 1; i >= 0; i--) S[i] = solve(F[i], S[i + 1]);
  return Math.max(...S.map(s => Math.hypot(s.x, s.y) + Math.abs(s.turn) * R)) < 0.12 ? S.map(() => NONE) : S; // on a tripod: leave the pictures alone
}
/** Where a point of the steadied picture sits in the frame as filmed. k: how many times finer this picture is than the one the shake was found on. */
export const toFilm = (s: Shift, W: number, H: number, x: number, y: number, k = 1) => { const X = x - (W - 1) / 2, Y = y - (H - 1) / 2; return { x: x + s.x * k - s.turn * Y, y: y + s.y * k + s.turn * X }; };
export function findGlow(a: Bytes, ref: Bytes, W: number, H: number, s: Shift): Glow {
  const nx = 10, ny = Math.max(3, Math.round(10 * H / W)), g = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const r: number[] = []; for (let y = Math.floor(j * H / ny) + 1; y < (j + 1) * H / ny; y += 4) for (let x = Math.floor(i * W / nx) + 1; x < (i + 1) * W / nx; x += 4) { const q = toFilm(s, W, H, x, y); r.push((look(a, W, H, q.x, q.y) + 4) / (ref[y * W + x] + 4)); } g[j * nx + i] = Math.min(1.6, Math.max(0.6, mid(r))); }
  const m = g.slice(); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const r: number[] = []; for (let v = Math.max(0, j - 1); v <= Math.min(ny - 1, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(nx - 1, i + 1); u++) r.push(g[v * nx + u]); m[j * nx + i] = mid(r); } // a tile full of golfer follows its neighbours
  return { nx, ny, g: m };
}
/** One window of a frame, steadied and evened out. x0, y0, w, h in this picture's own pixels. */
export function clean(a: Bytes, W: number, H: number, s: Shift, G: Glow, k: number, x0: number, y0: number, w: number, h: number, out = new Float32Array(w * h)): Float32Array {
  const still = s === NONE || (!s.x && !s.y && !s.turn), { nx, ny, g } = G, cx = (W - 1) / 2, cy = (H - 1) / 2, row = new Float32Array(nx);
  for (let y = 0, o = 0; y < h; y++) {
    const Y = y + y0, v = Math.min(ny - 1.001, Math.max(0, (Y + 0.5) * ny / H - 0.5)), j = v | 0, fv = v - j; for (let i = 0; i < nx; i++) row[i] = (1 - fv) * g[j * nx + i] + fv * g[(j + 1) * nx + i];
    for (let x = 0; x < w; x++, o++) { const X = x + x0, u = Math.min(nx - 1.001, Math.max(0, (X + 0.5) * nx / W - 0.5)), i = u | 0, e = row[i] + (u - i) * (row[i + 1] - row[i]); let p: number; if (still) p = X < 0 || Y < 0 || X >= W || Y >= H ? a[Math.min(H - 1, Math.max(0, Y)) * W + Math.min(W - 1, Math.max(0, X))] : a[Y * W + X]; else p = look(a, W, H, X + s.x * k - s.turn * (Y - cy), Y + s.y * k + s.turn * (X - cx)); out[o] = (p + 4) / e - 4; }
  }
  return out;
}
