/** Finds the middle of the ball (or its blur streak) on the full-size frame, by subtracting the empty background. */
export function refineBall(frame: Float32Array, background: Float32Array, W: number, H: number, guess: { x: number; y: number }, diameterPx: number): { x: number; y: number; widthPx: number } | null {
  const R = Math.ceil(diameterPx * 1.9), x0 = Math.max(0, Math.round(guess.x) - R), x1 = Math.min(W - 1, Math.round(guess.x) + R), y0 = Math.max(0, Math.round(guess.y) - R), y1 = Math.min(H - 1, Math.round(guess.y) + R);
  const w = x1 - x0 + 1, h = y1 - y0 + 1; if (w < 4 || h < 4) return null;
  const d = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = frame[(y + y0) * W + x + x0] - background[(y + y0) * W + x + x0];
  const top = [...d].sort((a, b) => b - a)[Math.floor(diameterPx)]; if (!(top > 22)) return null;
  const seen = new Uint8Array(w * h); let best: { px: number[]; dist: number } | null = null;
  for (let i = 0; i < d.length; i++) {
    if (seen[i] || d[i] < top * 0.4) continue;
    const px: number[] = [], st = [i]; seen[i] = 1; let sx = 0, sy = 0;
    while (st.length) { const k = st.pop()!, kx = k % w; px.push(k); sx += kx; sy += (k - kx) / w; for (const n of [kx ? k - 1 : -1, kx < w - 1 ? k + 1 : -1, k - w, k + w]) if (n >= 0 && n < d.length && !seen[n] && d[n] >= top * 0.4) { seen[n] = 1; st.push(n); } }
    if (px.length < 0.2 * diameterPx ** 2) continue;
    const dist = Math.hypot(sx / px.length + x0 - guess.x, sy / px.length + y0 - guess.y);
    if (!best || dist < best.dist) best = { px, dist };
  }
  if (!best) return null;
  const near = new Uint8Array(w * h); for (const k of best.px) { const kx = k % w, ky = (k - kx) / w; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (kx + i >= 0 && kx + i < w && ky + j >= 0 && ky + j < h) near[(ky + j) * w + kx + i] = 1; }
  let s = 0, sx = 0, sy = 0, lo = w, hi = 0;
  for (let k = 0; k < d.length; k++) if (near[k] && d[k] > 0) { const kx = k % w; s += d[k]; sx += d[k] * kx; sy += d[k] * ((k - kx) / w); }
  for (const k of best.px) { lo = Math.min(lo, k % w); hi = Math.max(hi, k % w); }
  return { x: sx / s + x0, y: sy / s + y0, widthPx: hi - lo + 1 };
}
