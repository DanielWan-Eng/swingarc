// Takes out hand shake: finds how far each whole picture has slid against one of them, and slides it back.
// Anything that moves by itself (club, ball, golfer) disagrees with the rest of the picture and is given little say.
export interface Shift { x: number; y: number }
export function steady(F: Float32Array[], W: number, H: number, ref: number): { frames: Float32Array[]; shifts: Shift[] } {
  const soft = (a: Float32Array) => { const o = a.slice(); for (let y = 1; y < H - 1; y++) for (let k = y * W + 1, e = y * W + W - 1; k < e; k++) o[k] = (4 * a[k] + 2 * (a[k - 1] + a[k + 1] + a[k - W] + a[k + W]) + a[k - W - 1] + a[k - W + 1] + a[k + W - 1] + a[k + W + 1]) / 16; return o; };
  const R = soft(F[ref]), edge = 8, px: number[] = [], gx: number[] = [], gy: number[] = [], stride = Math.max(1, Math.floor(Math.sqrt(W * H / 24000)));
  for (let y = edge; y < H - edge; y += stride) for (let x = edge; x < W - edge; x += stride) { const k = y * W + x, a = (R[k + 1] - R[k - 1]) / 2, b = (R[k + W] - R[k - W]) / 2; if (a * a + b * b > 4) { px.push(k); gx.push(a); gy.push(b); } }
  const mid = (a: Float32Array, f: (v: number) => number) => { const step = Math.max(1, Math.floor(a.length / 1500)), t = new Float32Array(Math.ceil(a.length / step)); for (let q = 0, k = 0; q < a.length; q += step) t[k++] = f(a[q]); t.sort(); return t[t.length >> 1]; };
  const sample = (a: Float32Array, x: number, y: number) => { x = Math.min(W - 1.001, Math.max(0, x)); y = Math.min(H - 1.001, Math.max(0, y)); const X = x | 0, Y = y | 0, u = x - X, v = y - Y, k = Y * W + X; return (1 - v) * ((1 - u) * a[k] + u * a[k + 1]) + v * ((1 - u) * a[k + W] + u * a[k + W + 1]); };
  let near: Shift = { x: 0, y: 0 }; const shifts: Shift[] = new Array(F.length), order = F.map((_, i) => i).sort((a, b) => Math.abs(a - ref) - Math.abs(b - ref) || a - b), known = new Map<number, Shift>();
  for (const i of order) {
    if (i === ref || px.length < 200) { shifts[i] = { x: 0, y: 0 }; known.set(i, shifts[i]); continue; }
    near = known.get(i > ref ? i - 1 : i + 1) ?? near; const A = soft(F[i]); let { x: dx, y: dy } = near; const d = new Float32Array(px.length);
    for (let it = 0; it < 15; it++) {
      for (let q = 0; q < px.length; q++) { const x = px[q] % W, y = (px[q] - x) / W; d[q] = sample(A, x + dx, y + dy) - R[px[q]]; }
      const m = mid(d, v => v), s = 1.48 * mid(d, v => Math.abs(v - m)) + 0.3; let a = 0, b = 0, c = 0, e = 0, f = 0; // m: the light itself may change a little
      for (let q = 0; q < px.length; q++) { const r = d[q] - m, u = r / (4 * s); if (Math.abs(u) >= 1) continue; const w = (1 - u * u) ** 2; a += w * gx[q] * gx[q]; b += w * gx[q] * gy[q]; c += w * gy[q] * gy[q]; e += w * gx[q] * r; f += w * gy[q] * r; }
      const D = a * c - b * b; if (!(D > 1e-6 * a * c)) break; const X = (c * e - b * f) / D, Y = (a * f - b * e) / D; dx -= X; dy -= Y; if (Math.hypot(X, Y) < 0.005) break;
    }
    const wild = !(Math.hypot(dx, dy) < 0.05 * W); shifts[i] = wild ? { x: 0, y: 0 } : { x: dx, y: dy }; known.set(i, shifts[i]);
  }
  const frames = F.map((a, i) => { const { x: dx, y: dy } = shifts[i]; if (Math.hypot(dx, dy) < 0.02) return a; const o = new Float32Array(W * H); for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k++) o[k] = sample(a, x + dx, y + dy); return o; });
  return { frames, shifts };
}
