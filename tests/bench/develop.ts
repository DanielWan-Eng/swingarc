// What the phone does after the light lands: lens softness, sensor noise, tone curve, sharpening halo, video squeezing.
import { bells, hash } from './noise';
import type { Region } from './raster';
export interface Develop { blurPx: number; noise: number; frozen: number; tone: 'gamma' | 'linear'; exposure: number; sharpen: number; compress: number; seed: number }
export const MARGIN = 20; // extra pixels needed round a window so that its edge comes out the same as in the whole picture
function smear(a: Float32Array, w: number, h: number, sd: number) {
  if (sd <= 0.05) return a; const r = Math.ceil(3 * sd), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sd * sd))), sum = k.reduce((x, y) => x + y, 0), t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const row = new Float32Array(w + 2 * r); // one row with its ends repeated
  for (let y = 0; y < h; y++) { const q = y * w; for (let x = 0; x < w; x++) row[x + r] = a[q + x]; for (let i = 0; i < r; i++) { row[i] = a[q]; row[w + r + i] = a[q + w - 1]; } const m0 = k[r]; for (let x = 0; x < w; x++) t[q + x] = m0 * row[x + r]; for (let i = 1; i <= r; i++) { const m = k[r + i]; for (let x = 0; x < w; x++) t[q + x] += m * (row[x + r - i] + row[x + r + i]); } }
  const at = (y: number) => Math.min(h - 1, Math.max(0, y)) * w; for (let y = 0; y < h; y++) { const q = y * w, m0 = k[r]; for (let x = 0; x < w; x++) o[q + x] = m0 * t[q + x]; for (let i = 1; i <= r; i++) { const m = k[r + i], u = at(y - i), v = at(y + i); for (let x = 0; x < w; x++) o[q + x] += m * (t[u + x] + t[v + x]); } }
  return o;
}
const DCT = Float32Array.from({ length: 64 }, (_, i) => Math.cos((2 * (i % 8) + 1) * (i >> 3) * Math.PI / 16) * (i < 8 ? Math.SQRT1_2 : 1) / 2);
/** One 8-long wave transform (or its inverse), reading and writing with a stride. Folding the row in half first saves half the sums. */
function waves(a: Float32Array, i: number, st: number, o: Float32Array, j: number, sj: number) {
  const a0 = a[i], a1 = a[i + st], a2 = a[i + 2 * st], a3 = a[i + 3 * st], a4 = a[i + 4 * st], a5 = a[i + 5 * st], a6 = a[i + 6 * st], a7 = a[i + 7 * st], p = a0 + a7, q = a1 + a6, r = a2 + a5, s = a3 + a4, e = a0 - a7, f = a1 - a6, g = a2 - a5, h = a3 - a4;
  for (let u = 0; u < 8; u += 2) { const k = u * 8, m = k + 8; o[j + u * sj] = DCT[k] * p + DCT[k + 1] * q + DCT[k + 2] * r + DCT[k + 3] * s; o[j + (u + 1) * sj] = DCT[m] * e + DCT[m + 1] * f + DCT[m + 2] * g + DCT[m + 3] * h; }
}
function unwaves(a: Float32Array, i: number, st: number, o: Float32Array, j: number, sj: number) {
  const a0 = a[i], a1 = a[i + st], a2 = a[i + 2 * st], a3 = a[i + 3 * st], a4 = a[i + 4 * st], a5 = a[i + 5 * st], a6 = a[i + 6 * st], a7 = a[i + 7 * st];
  for (let x = 0; x < 4; x++) { const ev = DCT[x] * a0 + DCT[16 + x] * a2 + DCT[32 + x] * a4 + DCT[48 + x] * a6, od = DCT[8 + x] * a1 + DCT[24 + x] * a3 + DCT[40 + x] * a5 + DCT[56 + x] * a7; o[j + x * sj] = ev + od; o[j + (7 - x) * sj] = ev - od; }
}
/** Rounds each 8 by 8 block's waves to steps of q, coarser for fine detail, as video compression does. */
function squeeze(a: Float32Array, g: Region, q: number) {
  const { w, h } = g, b = new Float32Array(64), t = new Float32Array(64), sx = ((8 - g.x % 8) % 8 + 8) % 8, sy = ((8 - g.y % 8) % 8 + 8) % 8, step = Float32Array.from({ length: 64 }, (_, i) => i ? q * (1 + 0.18 * ((i >> 3) + i % 8)) : q * 0.5);
  for (let y = sy; y + 8 <= h; y += 8) for (let x = sx; x + 8 <= w; x += 8) {
    const o = y * w + x; for (let j = 0; j < 8; j++) waves(a, o + j * w, 1, t, j * 8, 1); for (let u = 0; u < 8; u++) waves(t, u, 8, b, u, 8);
    for (let i = 0; i < 64; i++) { const v = b[i], n = Math.floor(Math.abs(v) / step[i] + (i ? 0.38 : 0.5)) * step[i]; b[i] = v < 0 ? -n : n; }
    for (let u = 0; u < 8; u++) unwaves(b, u, 8, t, u, 8); for (let j = 0; j < 8; j++) unwaves(t, j * 8, 1, a, o + j * w, 1);
  }
}
let curve: Float32Array | null = null; const STEPS = 4096, TOP = 1.5;
/** Phone tone curve: ordinary gamma that eases into white instead of clipping hard. */
const tone = () => curve ??= Float32Array.from({ length: STEPS + 2 }, (_, i) => { const l = i / STEPS * TOP, s = l < 0.7 ? l : 0.7 + 0.3 * (1 - Math.exp(-(l - 0.7) / 0.3)); return 255 * (s < 0.0031 ? 12.92 * s : 1.055 * s ** (1 / 2.4) - 0.055); });
/** Turns linear light planes into 0 to 255 planes. frame -1 gives a noise-free picture. */
export function develop(buf: Float32Array[], g: Region, frame: number, o: Develop): Float32Array[] {
  const { w, h } = g, B = bells(), c1 = tone(), keep = Math.sqrt(1 - o.frozen ** 2);
  const row = new Float32Array(w), grain = (y: number, id: number, into: Float32Array) => { const n1 = hash(y + g.y, frame + 7, id), n2 = hash(y + g.y, -5, id); for (let x = 0; x < w; x++) into[x] = keep * B[(n1 + x + g.x) & 65535] + o.frozen * B[(n2 + x + g.x) & 65535]; }, own = buf.map(() => new Float32Array(w)), WT = [0.299, 0.587, 0.114];
  // In colour, each channel has its own noise, shifted so that together they give exactly the brightness noise of the grey picture.
  const noises = !o.noise || frame < 0 ? null : buf.map(() => new Float32Array(w * h)); if (noises) for (let y = 0; y < h; y++) { grain(y, o.seed * 3, row); if (buf.length === 1) { noises[0].set(row, y * w); continue; } own.forEach((a, c) => grain(y, o.seed * 3 + c + 0x40000000, a)); for (let x = 0; x < w; x++) { const m = row[x] - WT[0] * own[0][x] - WT[1] * own[1][x] - WT[2] * own[2][x]; for (let c = 0; c < 3; c++) noises[c][y * w + x] = own[c][x] + m; } }
  const out = buf.map((src, ch) => {
    const a = smear(src, w, h, o.blurPx * g.scale), d = new Float32Array(a.length), slope = o.tone === 'linear' ? 255 : 271, amp = o.noise / slope / Math.sqrt(0.23) * Math.max(0.2, g.scale); // shrinking averages noise away
    const N = noises?.[ch]; for (let j = 0; j < a.length; j++) { let v = a[j] * o.exposure; if (N) v += amp * Math.sqrt(Math.max(0, v) + 0.02) * N[j]; if (o.tone === 'linear') { d[j] = 255 * v; continue; } const q = Math.min(STEPS, Math.max(0, v / TOP * STEPS)), i = Math.floor(q); d[j] = c1[i] + (q - i) * (c1[i + 1] - c1[i]); }
    return d;
  });
  if (!o.sharpen && !o.compress) return out;
  if (out.length === 1) { finish(out[0], g, o); return out; }
  // Colour is stored at half the detail of brightness, as every phone video does.
  const [R, G, Bl] = out, Y = R.map((r, i) => 0.299 * r + 0.587 * G[i] + 0.114 * Bl[i]), half = (a: Float32Array) => { const c = a.map((v, i) => v - Y[i]), sx = Math.abs(g.x % 2), sy = Math.abs(g.y % 2); for (let y = sy; y + 1 < h; y += 2) for (let x = sx; x + 1 < w; x += 2) { const i = y * w + x, m = (c[i] + c[i + 1] + c[i + w] + c[i + w + 1]) / 4; c[i] = c[i + 1] = c[i + w] = c[i + w + 1] = m; } return c; };
  const r = half(R), b = half(Bl); finish(Y, g, o); return [Y.map((y, i) => y + r[i]), Y.map((y, i) => y - (0.299 * r[i] + 0.114 * b[i]) / 0.587), Y.map((y, i) => y + b[i])];
}
function finish(Y: Float32Array, g: Region, o: Develop) {
  if (o.sharpen) { const s = smear(Y, g.w, g.h, 1.3 * Math.max(0.5, g.scale)); for (let i = 0; i < Y.length; i++) Y[i] = Math.min(255, Math.max(0, Y[i] + o.sharpen * (Y[i] - s[i]))); }
  if (o.compress) squeeze(Y, g, o.compress);
}
