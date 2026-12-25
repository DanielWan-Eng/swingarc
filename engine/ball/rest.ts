/** The tracker can miss the first few frames of flight, so look this many frames back. */
export const BACK_FRAMES = 5;
/** Finds where the ball was sitting: the round bright spot that was there just before the hit and gone just after,
 *  on the line the ball flew away from. Works with a pale sky or other balls on the ground. */
export function findRestingBall(before: Float32Array, after: Float32Array, W: number, H: number, first: { x: number; y: number }, step: { x: number; y: number }): { x: number; y: number; diameterPx: number } | null {
  const d = before.map((v, i) => v - after[i]), L = Math.hypot(step.x, step.y), ux = step.x / L, uy = step.y / L, seen = new Uint8Array(d.length);
  let best: { x: number; y: number; diameterPx: number; cost: number } | null = null;
  for (let i = 0; i < d.length; i++) {
    if (seen[i] || d[i] < 40) continue;
    const st = [i], px: number[] = []; seen[i] = 1; let s = 0, sx = 0, sy = 0, top = 0, lx = W, hx = 0, ly = H, hy = 0;
    while (st.length) { const k = st.pop()!, x = k % W, y = (k - x) / W; px.push(k); s += d[k]; sx += d[k] * x; sy += d[k] * y; top = Math.max(top, d[k]); lx = Math.min(lx, x); hx = Math.max(hx, x); ly = Math.min(ly, y); hy = Math.max(hy, y); for (const n of [x ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W]) if (n >= 0 && n < d.length && !seen[n] && d[n] >= 40) { seen[n] = 1; st.push(n); } }
    const w = hx - lx + 1, h = hy - ly + 1; if (px.length < 25 || w / h > 1.6 || h / w > 1.6 || px.length < 0.6 * w * h) continue; // round and solid
    const x = sx / s, y = sy / s, back = (first.x - x) * ux + (first.y - y) * uy, side = Math.abs((first.x - x) * uy - (first.y - y) * ux);
    if (back < -0.2 * L || back > BACK_FRAMES * L || side > 0.08 * Math.max(L, back) + w) continue; // must lie behind the first flight point, close to the line it flew along
    const cost = side - 0.1 * top; if (!best || cost < best.cost) best = { x, y, diameterPx: 2 * Math.sqrt(px.length / Math.PI), cost };
  }
  return best && { x: best.x, y: best.y, diameterPx: best.diameterPx };
}
