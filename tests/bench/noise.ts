// Random numbers and tileable textures, all fixed by a seed.
export function rng(seed: number) {
  let a = seed >>> 0;
  const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()), range = (lo: number, hi: number) => lo + (hi - lo) * u(), pick = <T,>(a: readonly T[]) => a[Math.min(a.length - 1, Math.floor(u() * a.length))];
  return { u, n, range, pick };
}
export const hash = (a: number, b: number, c = 0) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; };
let bell: Float32Array | null = null;
/** 65,536 bell-curve numbers, looked up by place so that a crop gets the same noise as the whole picture. */
export function bells() { if (bell) return bell; const r = rng(99); return bell = Float32Array.from({ length: 65536 }, () => r.n()); }
export interface Tile { n: number; mips: Float32Array[] } // mean 0, spread 1 at full size; each mip is half the size
function mips(a: Float32Array, n: number): Tile {
  const m = [a]; for (let s = n; s > 1; s >>= 1) { const p = m[m.length - 1], h = s >> 1, q = new Float32Array(h * h); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) q[y * h + x] = (p[2 * y * s + 2 * x] + p[2 * y * s + 2 * x + 1] + p[(2 * y + 1) * s + 2 * x] + p[(2 * y + 1) * s + 2 * x + 1]) / 4; m.push(q); }
  return { n, mips: m };
}
/** Cloudy noise. `rough` 1 = as strong in fine detail as in coarse; 0.5 = soft. */
export function makeTile(seed: number, n: number, rough: number): Tile {
  const r = rng(seed); let out: Float32Array = new Float32Array(1), size = 1, amp = 1;
  while (size < n) { // double the size, then add noise at that size
    const p = size, m = 2 * p, up = new Float32Array(m * m), old = out; for (let y = 0; y < m; y++) { const j = y >> 1, j1 = (j + (y & 1 ? 1 : p - 1)) % p; for (let x = 0; x < m; x++) { const i = x >> 1, i1 = (i + (x & 1 ? 1 : p - 1)) % p; up[y * m + x] = 0.5625 * old[j * p + i] + 0.1875 * (old[j * p + i1] + old[j1 * p + i]) + 0.0625 * old[j1 * p + i1]; } }
    if (m >= 4) { for (let i = 0; i < up.length; i++) up[i] += amp * (r.u() + r.u() + r.u() - 1.5) * 2; amp *= rough; } out = up; size = m;
  }
  const m = out.reduce((a, b) => a + b, 0) / out.length, sd = Math.sqrt(out.reduce((a, b) => a + (b - m) ** 2, 0) / out.length); for (let i = 0; i < out.length; i++) out[i] = (out[i] - m) / sd;
  return mips(out, n);
}
/** Look up a tile at texel (x, y), softened to a footprint of `size` texels. */
export function look(t: Tile, x: number, y: number, size: number) {
  const lv = size <= 1 ? 0 : Math.min(t.mips.length - 1, Math.log2(size)), l0 = Math.floor(lv), w = lv - l0; let s = 0;
  for (let k = 0; k < 2; k++) {
    const wt = k ? w : 1 - w; if (wt < 0.01) continue; const l = Math.min(t.mips.length - 1, l0 + k), n = t.n >> l, m = t.mips[l], X = x / (1 << l) - 0.5, Y = y / (1 << l) - 0.5, i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, q = n - 1, i0 = i & q, i1 = (i + 1) & q, j0 = (j & q) * n, j1 = ((j + 1) & q) * n;
    s += wt * ((m[j0 + i0] * (1 - a) + m[j0 + i1] * a) * (1 - b) + (m[j1 + i0] * (1 - a) + m[j1 + i1] * a) * b);
  }
  return s;
}
