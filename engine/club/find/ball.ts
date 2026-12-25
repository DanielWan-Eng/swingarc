// Finds the resting ball and the moment of the hit: a small round bright spot that sits still for a long time and is then gone for good.
export interface Hit { x: number; y: number; d: number; /** last frame with the ball still at rest */ last: number }
type Bytes = Uint8Array;
/** Brightness of the spot against a ring round it. */
function spot(a: Bytes, W: number, H: number, x: number, y: number, r: number) {
  let s = 0, n = 0, t = 0, m = 0; const R = Math.ceil(2 * r); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const X = Math.round(x + i), Y = Math.round(y + j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = Math.hypot(X - x, Y - y); if (q <= 0.7 * r) { s += a[Y * W + X]; n++; } else if (q > 1.4 * r && q <= 2 * r) { t += a[Y * W + X]; m++; } } return s / (n || 1) - t / (m || 1);
}
const mid = (v: number[]) => v.length ? [...v].sort((x, y) => x - y)[v.length >> 1] : 0;
/** Last frame that still shows the spot, and how clean the step is: steady before, gone at once, steady after. The club may cover it for a moment, so it must stay away. */
export function lastSeen(F: Bytes[], W: number, H: number, b: { x: number; y: number; d: number }): { last: number; clean: number } | null {
  const v = F.map(a => spot(a, W, H, b.x, b.y, b.d / 2)), n = v.length, cut = (i: number, j: number) => v.slice(Math.max(0, i), Math.min(n, j)); let best = -1, gap = 5;
  for (let i = 6; i < n - 6; i++) { const p = cut(i - 24, i - 1), q = cut(i + 4, i + 24), g = mid(p) - mid(q) - 1.5 * (off(p) + off(q)); if (g > gap) { gap = g; best = i; } } if (best < 0) return null;
  const hi = mid(cut(best - 30, best - 4)), lo = mid(cut(best + 6, best + 30)), half = (hi + lo) / 2; let i = Math.max(0, best - 14); while (i + 1 < n && !(v[i + 1] < half && mid(cut(i + 1, i + 9)) < half)) i++;
  if (hi - lo < 6 || i > best + 20) return null; const all = cut(0, i - 5), rest = cut(i + 7, n), slack = off(all.map(x => x - hi)) + off(rest.map(x => x - lo)), slow = [i - 6, i - 5, i - 4].concat([i + 7, i + 8, i + 9]).reduce((c, j) => c + (j < 0 || j >= n ? 0 : Math.abs(v[j] - (j <= i ? hi : lo)) / 6), 0);
  const kept = all.filter(x => x > half).length / (all.length || 1), away = rest.filter(x => x < half).length / (rest.length || 1); return { last: i, clean: (hi - lo) / (2 + slack + slow) * Math.max(0, kept - 0.5) * Math.max(0, away - 0.5) * 4 };
}
const off = (v: number[]) => { const m = mid(v); return 1.48 * mid(v.map(x => Math.abs(x - m))); };
/** Places that could be the ball, best first, when nobody says where it is. */
export function findBalls(F: Bytes[], W: number, H: number): (Hit & { clean: number })[] {
  const n = F.length, step = 4, near = [4, 7, 10, 14], thr = 8, C = new Map<number, { sum: number; n: number; sx: number; sy: number; d: number }>();
  for (let i = 14; i < n - 14; i += step) {
    const B = near.map(o => F[i - o]), A = near.map(o => F[i + o]), far = [30, 60, 100].map(o => F[Math.max(0, i - o)]), D = new Uint8Array(W * H);
    for (let k = 0; k < D.length; k++) { const a = A[0][k], b = B[0][k]; if (b - a < thr) continue; const lo = Math.min(b, B[1][k], B[2][k], B[3][k], far[0][k], far[1][k]), hi = Math.max(a, A[1][k], A[2][k], A[3][k]); if (lo - hi > thr) D[k] = lo - hi; }
    const st: number[] = []; for (let k0 = 0; k0 < D.length; k0++) { if (!D[k0]) continue; let m = 0, s = 0, sx = 0, sy = 0, lx = W, hx = 0, ly = H, hy = 0; st.push(k0); const w0 = D[k0]; D[k0] = 0; const go: [number, number][] = [[k0, w0]]; st.pop();
      while (go.length) { const [k, w] = go.pop()!, x = k % W, y = (k - x) / W; m++; s += w; sx += w * x; sy += w * y; lx = Math.min(lx, x); hx = Math.max(hx, x); ly = Math.min(ly, y); hy = Math.max(hy, y); for (const q of [x ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (q >= 0 && q < D.length && D[q]) { go.push([q, D[q]]); D[q] = 0; } }
      const w = hx - lx + 1, h = hy - ly + 1; if (m < 4 || w > W / 14 || h > W / 14 || w / h > 1.7 || h / w > 1.7 || m < 0.5 * w * h || sy / s < H * 0.35) continue;
      const x = sx / s, y = sy / s, d = 2 * Math.sqrt(m / Math.PI) + 0.6, key = Math.round(x / 3) * 1000 + Math.round(y / 3), v = spot(far[2], W, H, x, y, d / 2), c = C.get(key) ?? { sum: 0, n: 0, sx: 0, sy: 0, d: 0 }; if (v < 4) continue;
      c.sum += s / m * Math.min(m, 40) ** 0.5 * (0.5 + y / H); c.n++; c.sx += x; c.sy += y; c.d += d; C.set(key, c); }
  }
  const out: (Hit & { clean: number })[] = [];
  for (const c of [...C.values()].sort((a, b) => b.sum - a.sum).slice(0, 80)) { const b = { x: c.sx / c.n, y: c.sy / c.n, d: c.d / c.n }, q = lastSeen(F, W, H, b); if (q) out.push({ ...b, last: q.last, clean: q.clean * (0.5 + b.y / H) }); }
  return out.sort((a, b) => b.clean - a.clean).filter((b, i, L) => !L.slice(0, i).some(q => Math.hypot(q.x - b.x, q.y - b.y) < 1.5 * q.d)).slice(0, 8);
}
