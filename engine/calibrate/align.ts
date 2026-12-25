// Lines up one frame with another near the ball, so a hand-held phone does not smear the average.
/** How far `b` is moved compared with `a`, in pixels, judged on the ring from r0 to r1 round (x, y). `left`: share of the detail that still disagrees, 0 to 1. */
export function shiftBetween(a: Float32Array, b: Float32Array, W: number, H: number, at: { x: number; y: number }, r0: number, r1: number, reach = 6): { dx: number; dy: number; left: number } | null {
  const P: number[] = [], m = reach + 2;
  for (let y = Math.max(m, Math.ceil(at.y - r1)); y < Math.min(H - m, at.y + r1); y++) for (let x = Math.max(m, Math.ceil(at.x - r1)); x < Math.min(W - m, at.x + r1); x++) { const q = Math.hypot(x - at.x, y - at.y); if (q >= r0 && q <= r1) P.push(y * W + x); }
  if (P.length < 60) return null;
  const some = P.length > 1500 ? P.filter((_, i) => i % Math.ceil(P.length / 1000) === 0) : P; // plenty for whole pixels
  const miss = (dx: number, dy: number) => { let s = 0, t = 0; const o = dy * W + dx; for (const k of some) { const e = b[k + o] - a[k]; s += e * e; t += e; } return s / some.length - (t / some.length) ** 2; };
  let best = { dx: 0, dy: 0, c: Infinity }; for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) { const c = miss(dx, dy) + 1e-3 * (dx * dx + dy * dy); if (c < best.c) best = { dx, dy, c }; }
  let { dx, dy } = best; // then the last fraction of a pixel, from the slope of the picture
  for (let n = 0; n < 6; n++) {
    let xx = 0, xy = 0, yy = 0, xe = 0, ye = 0, mx = 0, my = 0, me = 0; const E: [number, number, number][] = P.map(k => { const x = k % W + dx, y = Math.floor(k / W) + dy; return [(tap(b, W, H, x + 0.5, y) - tap(b, W, H, x - 0.5, y)), (tap(b, W, H, x, y + 0.5) - tap(b, W, H, x, y - 0.5)), tap(b, W, H, x, y) - a[k]]; });
    for (const [u, v, e] of E) { mx += u; my += v; me += e; } mx /= E.length; my /= E.length; me /= E.length;
    for (const [u, v, e] of E) { const p = u - mx, q = v - my, r = e - me; xx += p * p; xy += p * q; yy += q * q; xe += p * r; ye += q * r; }
    const D = xx * yy - xy * xy; if (!(D > 1e-6 * xx * yy)) break; const sx = Math.max(-0.7, Math.min(0.7, (yy * xe - xy * ye) / D)), sy = Math.max(-0.7, Math.min(0.7, (xx * ye - xy * xe) / D)); dx -= sx; dy -= sy; if (Math.hypot(sx, sy) < 0.005) break;
  }
  if (Math.abs(dx) > reach + 1 || Math.abs(dy) > reach + 1) return null;
  let s = 0, t = 0, v = 0, mean = 0; for (const k of P) mean += a[k] / P.length; for (const k of P) { const e = tap(b, W, H, k % W + dx, Math.floor(k / W) + dy) - a[k]; s += e * e; t += e; v += (a[k] - mean) ** 2; }
  return { dx, dy, left: (s - t * t / P.length) / Math.max(v, P.length) };
}
/** Brightness between pixels, edges repeated. */
export function tap(g: Float32Array, W: number, H: number, x: number, y: number) {
  const X = Math.max(0, Math.min(W - 1.001, x)), Y = Math.max(0, Math.min(H - 1.001, y)), i = Math.floor(X), j = Math.floor(Y), a = X - i, b = Y - j, o = j * W + i;
  return (g[o] * (1 - a) + g[o + 1] * a) * (1 - b) + (g[o + W] * (1 - a) + g[o + W + 1] * a) * b;
}
/** Average of frames after each is moved onto `ref`. Frames that cannot be lined up are left out. */
export function averageAligned(ref: Float32Array, frames: Float32Array[], W: number, H: number, at: { x: number; y: number }, r0: number, r1: number) { return alignedGroups(ref, frames, W, H, at, r0, r1, 1); }
/** The same, and also the average of every `count`-th frame, so each frame is lined up only once. */
export function alignedGroups(ref: Float32Array, frames: Float32Array[], W: number, H: number, at: { x: number; y: number }, r0: number, r1: number, count: number) {
  const R = Math.ceil(r1 + 12), x0 = Math.max(0, Math.floor(at.x - R)), x1 = Math.min(W - 1, Math.ceil(at.x + R)), y0 = Math.max(0, Math.floor(at.y - R)), y1 = Math.min(H - 1, Math.ceil(at.y + R)), G = Array.from({ length: count }, () => ({ sum: new Float32Array(ref.length), n: 0 })); let left = 0;
  frames.forEach((f, i) => {
    const s = shiftBetween(ref, f, W, H, at, r0, r1), g = G[i % count]; if (!s) return; g.n++; left += s.left; const still = Math.hypot(s.dx, s.dy) < 0.03;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g.sum[y * W + x] += still ? f[y * W + x] : tap(f, W, H, x + s.dx, y + s.dy);
  });
  const n = G.reduce((s, g) => s + g.n, 0); if (!n) return null; const mean = (sum: (i: number) => number, n: number) => ref.map((v, i) => sum(i) / n || v);
  return { gray: mean(i => G.reduce((s, g) => s + g.sum[i], 0), n), groups: count > 1 ? G.filter(g => g.n).map(g => mean(i => g.sum[i], g.n)) : [], used: n, left: left / n };
}
/** Where the picture differs from the bare ground, as the round patch that holds the most change and the least unchanged ground. It sees the dark side and
 *  a ball no brighter than the grass, which have no clear edge in the picture itself. Good to about a pixel, so it is a start and a check, not the answer. */
export function changedDisc(now: Float32Array, bare: Float32Array, W: number, H: number, at: { x: number; y: number; r: number }): { x: number; y: number; r: number; filled: number } | null {
  const far = 2 * at.r + 8, every = Math.max(1, Math.round(at.r / 12)), P: number[] = [], out: number[] = [], D: number[] = [];
  for (let y = Math.max(0, Math.floor(at.y - far)); y <= Math.min(H - 1, at.y + far); y++) for (let x = Math.max(0, Math.floor(at.x - far)); x <= Math.min(W - 1, at.x + far); x++) { const q = Math.hypot(x - at.x, y - at.y), d = now[y * W + x] - bare[y * W + x]; if (q > far || (x % every) || (y % every)) continue; P.push(x, y); D.push(d); if (q > 1.4 * at.r + 3) out.push(d); }
  if (out.length < 40) return null; const mid = (a: number[]) => a.sort((p, q) => p - q)[a.length >> 1], m = mid(out), noise = Math.max(3, 3 * 1.48 * mid(out.map(d => Math.abs(d - m)))), g = at.r * 0.12;
  const find = (limit: number, x0: number, y0: number, r0: number, wide: boolean) => {
    const gain = D.map(d => Math.min(1, Math.abs(d - m) / limit / 2) - 0.5), score = (x: number, y: number, r: number) => { let s = 0; for (let k = 0; k < gain.length; k++) { const w = (r - Math.hypot(P[2 * k] - x, P[2 * k + 1] - y)) / every + 0.5; if (w > 0) s += gain[k] * (w < 1 ? w : 1); } return s; };
    let best = { x: x0, y: y0, r: r0, s: score(x0, y0, r0) }; if (wide) for (let r = 0.5 * r0; r <= 1.9 * r0; r += g) for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const s = score(x0 + i * g, y0 + j * g, r); if (s > best.s) best = { x: x0 + i * g, y: y0 + j * g, r, s }; }
    for (let st = wide ? g / 2 : g; st > 0.05; st /= 2) for (let n = 0, moved = true; moved && n < 20; n++) { moved = false; for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const x = best.x + a * st, y = best.y + b * st, r = best.r + c * st, s = score(x, y, r); if (s > best.s) { best = { x, y, r, s }; moved = true; } } }
    return { ...best, filled: best.s * every ** 2 / (Math.PI * best.r ** 2) + 0.5 };
  };
  // Noise sets the first limit. A bright ball also has a faint glow round it, so the second look asks for a fair share of the usual change inside.
  let c = find(noise, at.x, at.y, at.r, true); if (!(c.r > 2) || c.filled < 0.6) return null;
  const inside = D.filter((_, k) => Math.hypot(P[2 * k] - c.x, P[2 * k + 1] - c.y) < c.r).map(d => Math.abs(d - m)); if (!inside.length) return null; const strong = 0.3 * mid(inside);
  if (strong > noise) c = find(strong, c.x, c.y, c.r, false); return c.filled > 0.6 && c.r > 3 ? { x: c.x, y: c.y, r: c.r, filled: c.filled } : null;
}
