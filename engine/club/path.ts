export interface PathPoint { t: number; x: number | null; y: number | null; source: 'detected' | 'filled' | null }
type XY = { x: number; y: number };
/** Position expected at time t from up to two good points on each side. */
function expect(t: number, near: (XY & { t: number })[]): XY {
  if (near.length === 4 && near[2].t - near[1].t > 3.5 * Math.min(near[1].t - near[0].t, near[3].t - near[2].t)) {
    // Long gap: a curve through all four would magnify jitter into a spike. Leave and arrive in the right direction, but never faster than the gap itself allows.
    const [a, b, c, d] = near, h = c.t - b.t, u = (t - b.t) / h, most = 1.5 * Math.hypot(c.x - b.x, c.y - b.y);
    const dir = (p: typeof a, q: typeof a) => { const x = (q.x - p.x) / (q.t - p.t) * h, y = (q.y - p.y) / (q.t - p.t) * h, k = Math.min(1, most / (Math.hypot(x, y) || 1)); return { x: x * k, y: y * k }; }, m = dir(a, b), n = dir(c, d);
    const f = (k: 'x' | 'y') => (1 + 2 * u) * (1 - u) ** 2 * b[k] + u * (1 - u) ** 2 * m[k] + u * u * (3 - 2 * u) * c[k] + u * u * (u - 1) * n[k];
    return { x: f('x'), y: f('y') };
  }
  let x = 0, y = 0;
  near.forEach((a, i) => { let w = 1; near.forEach((b, j) => { if (i !== j) w *= (t - b.t) / (a.t - b.t); }); x += w * a.x; y += w * a.y; });
  return { x, y };
}
const MAX_MARK_SPAN_S = 0.12;
/** Drops points far from the local path, then fills short gaps. Long gaps stay empty: the club is not invented. */
export function buildClubPath(times: number[], found: (XY | null)[], o: { maxGap?: number; tolerancePx?: number; guess?: (t: number) => (XY & { span?: number }) | null } = {}): PathPoint[] {
  const { maxGap = 10, tolerancePx = 14 } = o, ok = found.map(p => p !== null);
  const near = (i: number, reach: number) => {
    const L: number[] = [], R: number[] = [];
    for (let k = i - 1; k >= 0 && L.length < 2 && i - k <= reach; k--) if (ok[k]) L.unshift(k);
    for (let k = i + 1; k < times.length && R.length < 2 && k - i <= reach; k++) if (ok[k]) R.push(k);
    return L.length && R.length ? [...L, ...R] : null;
  };
  const at = (k: number) => ({ t: times[k], ...found[k]! });
  for (let round = 0; round < times.length; round++) { // remove the single worst point each time, so it cannot spoil its neighbours
    let worst = -1, size = 1;
    for (let i = 0; i < times.length; i++) {
      if (!ok[i]) continue;
      const n = near(i, maxGap); if (!n || n.length < 4) continue;
      const e = expect(times[i], n.map(at)), miss = Math.hypot(e.x - found[i]!.x, e.y - found[i]!.y), step = Math.hypot(found[n[2]]!.x - found[n[1]]!.x, found[n[2]]!.y - found[n[1]]!.y) / 2;
      const s = miss / (tolerancePx + 0.25 * step); if (s > size) { size = s; worst = i; }
    }
    if (worst < 0) break; ok[worst] = false;
  }
  return times.map((t, i) => {
    if (ok[i]) return { t, ...found[i]!, source: 'detected' as const };
    const n = near(i, maxGap), a = n?.filter(k => k < i).pop(), b = n?.find(k => k > i);
    if (n && a !== undefined && b !== undefined && b - a - 1 <= maxGap) return { t, ...expect(t, n.length === 4 ? n.map(at) : [at(a), at(b)]), source: 'filled' as const };
    const g = o.guess?.(t); return g && (g.span ?? 0) <= MAX_MARK_SPAN_S ? { t, x: g.x, y: g.y, source: 'filled' as const } : { t, x: null, y: null, source: null }; // between hand marks close enough to trust
  });
}
/** Moves a rough guess onto the clubhead: the outermost moving patch, measured from the swing centre, so the shaft does not pull it in. */
export function snapToClubhead(motion: Float32Array, W: number, H: number, guess: XY, o: { pivot: XY; radius: number; headRadius: number; minMotion?: number }): XY | null {
  const P: [number, number, number, number][] = []; let top = 0;
  for (let y = Math.max(0, Math.floor(guess.y - o.radius)); y <= Math.min(H - 1, guess.y + o.radius); y++) for (let x = Math.max(0, Math.floor(guess.x - o.radius)); x <= Math.min(W - 1, guess.x + o.radius); x++)
    if (Math.hypot(x - guess.x, y - guess.y) <= o.radius) { const m = motion[y * W + x]; top = Math.max(top, m); P.push([x, y, m, Math.hypot(x - o.pivot.x, y - o.pivot.y)]); }
  if (top < (o.minMotion ?? 25)) return null;
  const hot = P.filter(p => p[2] > top * 0.4).sort((a, b) => a[3] - b[3]); if (hot.length < 6) return null;
  if (hot.slice(Math.floor(hot.length * 0.7)).some(p => p[0] <= 2 || p[1] <= 2 || p[0] >= W - 3 || p[1] >= H - 3)) return null; // the outer end runs off the picture, so the head is out of sight
  const edge = hot[Math.floor(hot.length * 0.97)][3], head = hot.filter(p => p[3] > edge - 2 * o.headRadius), w = head.reduce((s, p) => s + p[2], 0);
  return { x: head.reduce((s, p) => s + p[0] * p[2], 0) / w, y: head.reduce((s, p) => s + p[1] * p[2], 0) / w };
}
/** Takes out the ball where the finder jumped to it after the hit: a run of points that is straight for longer than any clubhead's path is, seen from the side. Not for a view from behind, where the swing itself can look straight. */
export function withoutBall(times: number[], found: (XY | null)[]): (XY | null)[] {
  const p = found.flatMap((q, i) => q ? [{ i, t: times[i], x: q.x, y: q.y }] : []); if (p.length < 12) return found;
  const span = (k: 'x' | 'y') => Math.max(...p.map(q => q[k])) - Math.min(...p.map(q => q[k]));
  const straight = (a: number, b: number) => { const L = Math.hypot(p[b].x - p[a].x, p[b].y - p[a].y) || 1; let off = 0; for (let j = a + 1; j < b; j++) off = Math.max(off, Math.abs((p[j].x - p[a].x) * (p[b].y - p[a].y) - (p[j].y - p[a].y) * (p[b].x - p[a].x)) / L); return { L, off }; };
  const step = (times[times.length - 1] - times[0]) / (times.length - 1), out = [...found];
  const R = Math.max(span('x'), span('y')) / 2; // about the radius of the swing in the picture
  for (let a = 8; a + 4 < p.length; a++) {
    let b = a; while (b + 1 < p.length && p[b + 1].t - p[b].t < 3.5 * step) { const s = straight(a, b + 1); if (s.off > Math.max(3, 0.03 * s.L)) break; b++; }
    if (b - a < 4 || straight(a, b).L < 0.8 * R) continue;
    for (let j = a; j <= b; j++) out[p[j].i] = null; a = b;
  }
  return out;
}
/** Takes out the stretches where the finder followed the hands: the clubhead is an arm's length away from them, and only passes in front of them for a moment. body = hips to shoulders, pixels. */
export function withoutHands(path: PathPoint[], hands: { t: number; x: number; y: number; body: number }[]): PathPoint[] {
  if (!hands.length) return path; let j = 0; const out = [...path], close = path.map(p => { if (p.x === null) return null; while (j + 1 < hands.length && Math.abs(hands[j + 1].t - p.t) <= Math.abs(hands[j].t - p.t)) j++; const h = hands[j]; return Math.abs(h.t - p.t) > 0.05 ? false : Math.hypot(p.x - h.x, p.y! - h.y) < 0.5 * h.body; });
  for (let a = 0; a < path.length; a++) { if (!close[a]) continue; let b = a, n = 0; for (let k = a; k < path.length && k - b < 6; k++) if (close[k]) { b = k; n++; } if (n >= 8 && path[b].t - path[a].t > 0.08) for (let k = a; k <= b; k++) out[k] = { t: path[k].t, x: null, y: null, source: null }; a = b; }
  return out;
}
