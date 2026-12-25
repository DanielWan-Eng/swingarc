// Takes hand shake out of a short run of pictures. A phone held by hand drifts about a quarter of a pixel per frame, which is
// enough to spoil "is the ball still there" and the launch angle. Only the background is followed: things that move on their own are ignored.
export interface Moved { x: number; y: number }
/** moved: how far the scene sits from where it was in frame `ref`, in pixels. Frames come back as if the camera had stayed where it was in frame `ref`. */
export function steady(F: Float32Array[], W: number, H: number, ref: number): { frames: Float32Array[]; moved: Moved[] } {
  // Slopes of the reference picture on a coarse set of points. Every picture is averaged over 3 x 3 pixels first, so noise does not look like texture.
  const soft = (a: Float32Array) => { const h = new Float32Array(a.length), o = new Float32Array(a.length); for (let k = 1; k < a.length - 1; k++) h[k] = (a[k - 1] + a[k] + a[k + 1]) / 3; for (let k = W; k < a.length - W; k++) o[k] = (h[k - W] + h[k] + h[k + W]) / 3; return o; };
  const step = Math.max(2, Math.round(Math.sqrt(W * H / 6000))), P: { x: number; y: number }[] = [];
  for (let y = 12; y < H - 12; y += step) for (let x = 12; x < W - 12; x += step) P.push({ x, y });
  if (P.length < 60) return { frames: F, moved: F.map(() => ({ x: 0, y: 0 })) };
  const A = soft(F[ref]), T = P.map(p => { const k = p.y * W + p.x; return { v: A[k], gx: (A[k + 2] - A[k - 2]) / 4, gy: (A[k + 2 * W] - A[k - 2 * W]) / 4 }; });
  const at = (a: Float32Array, x: number, y: number) => { const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, k = Y * W + X; return (1 - fy) * ((1 - fx) * a[k] + fx * a[k + 1]) + fy * ((1 - fx) * a[k + W] + fx * a[k + W + 1]); };
  const from = (raw: Float32Array, d0: Moved): Moved => {
    const a = soft(raw); let d = { ...d0 };
    for (let it = 0; it < 12; it++) {
      const r = P.map((p, k) => at(a, p.x + d.x, p.y + d.y) - T[k].v), mid = [...r].sort((x, y) => x - y)[r.length >> 1], s = Math.max(0.7, 1.48 * r.map(v => Math.abs(v - mid)).sort((x, y) => x - y)[r.length >> 1]); let xx = 0, xy = 0, yy = 0, bx = 0, by = 0, n = 0;
      for (let k = 0; k < r.length; k++) { const z = (r[k] - mid) / s / 4.7; if (z * z >= 1) continue; const w = (1 - z * z) ** 2, { gx, gy } = T[k]; n += w; xx += w * gx * gx; xy += w * gx * gy; yy += w * gy * gy; bx -= w * gx * (r[k] - mid); by -= w * gy * (r[k] - mid); }
      if ((xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy) < n * s * s / 8) return d0; // no real texture in some direction, only noise: nothing to hold on to
      const q = xx * yy - xy * xy, X = (bx * yy - by * xy) / q, Y = (by * xx - bx * xy) / q; d = { x: Math.max(-8, Math.min(8, d.x + X)), y: Math.max(-8, Math.min(8, d.y + Y)) }; if (Math.hypot(X, Y) < 0.005) break;
    }
    return d;
  };
  const moved: Moved[] = F.map(() => ({ x: 0, y: 0 })); // each frame starts from its neighbour's answer
  for (let k = ref + 1; k < F.length; k++) moved[k] = from(F[k], moved[k - 1]); for (let k = ref - 1; k >= 0; k--) moved[k] = from(F[k], moved[k + 1]);
  const most = Math.max(...moved.map(m => Math.hypot(m.x, m.y))); if (most < 0.12) return { frames: F, moved: F.map(() => ({ x: 0, y: 0 })) }; // tripod: do not touch the pictures
  return { moved, frames: F.map((a, n) => { const { x: dx, y: dy } = moved[n]; if (Math.hypot(dx, dy) < 0.02) return a; const X = Math.floor(dx), Y = Math.floor(dy), fx = dx - X, fy = dy - Y, o = new Float32Array(a.length), c = (v: number, m: number) => v < 0 ? 0 : v > m ? m : v;
    for (let y = 0; y < H; y++) { const p = c(y + Y, H - 1) * W, q = c(y + Y + 1, H - 1) * W; for (let x = 0; x < W; x++) { const l = c(x + X, W - 1), r = c(x + X + 1, W - 1); o[y * W + x] = (1 - fy) * ((1 - fx) * a[p + l] + fx * a[p + r]) + fy * ((1 - fx) * a[q + l] + fx * a[q + r]); } } return o; }) };
}
