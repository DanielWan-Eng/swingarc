// Finds the ball in a face-on clip when it is only a faint streak for a few frames. Works from the hit outwards: first a small
// round bright spot that is there and then gone, then bright things in later frames lying on one line from that spot at a steady
// speed. The clubhead also flies through that spot, but it was already moving there before the hit, so it is ruled out by that.
import { evenLight } from './evenLight';
export interface Mark { i: number; x: number; y: number; lengthPx: number; widthPx: number; angle: number; /** all its brightness above the background */ light: number }
export interface Launch { rest: { x: number; y: number; diameterPx: number }; /** last frame with the ball still at rest */ lastAtRest: number; streaks: Mark[]; step: { x: number; y: number } }
const MIN_FRAMES = 3, LOOK_BACK = [2, 3, 4], PER_FRAME = 40;
function smooth(a: Float32Array, W: number, H: number) { // 3 x 3 average
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < H; y++) for (let x = 1, k = y * W + 1; x < W - 1; x++, k++) t[k] = (a[k - 1] + a[k] + a[k + 1]) / 3;
  for (let k = W; k < a.length - W; k++) o[k] = (t[k - W] + t[k] + t[k + W]) / 3; return o;
}
function spread(a: Float32Array) { const s: number[] = [], step = Math.max(1, Math.floor(a.length / 4001)); for (let k = 0; k < a.length; k += step) s.push(Math.abs(a[k])); s.sort((x, y) => x - y); return 1.48 * s[s.length >> 1]; }
/** Joined-up bright patches, with their middle, length, width and direction. */
function patches(m: Float32Array, W: number, H: number, limit: number, i: number, minArea: number): Mark[] {
  const seen = new Uint8Array(m.length), out: (Mark & { sum: number })[] = [], stack: number[] = [];
  for (let k0 = 0; k0 < m.length; k0++) {
    if (seen[k0] || m[k0] < limit) continue; let n = 0, s = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; stack.push(k0); seen[k0] = 1;
    while (stack.length) {
      const k = stack.pop()!, x = k % W, y = (k - x) / W, w = m[k]; n++; s += w; sx += w * x; sy += w * y; xx += w * x * x; yy += w * y * y; xy += w * x * y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy, q = Y * W + X; if (X >= 0 && X < W && Y >= 0 && Y < H && !seen[q] && m[q] >= limit) { seen[q] = 1; stack.push(q); } }
    }
    if (n < minArea) continue; const x = sx / s, y = sy / s, a = xx / s - x * x, b = yy / s - y * y, c = xy / s - x * y, r = Math.hypot((a - b) / 2, c), long = (a + b) / 2 + r, short = Math.max(0.08, (a + b) / 2 - r);
    out.push({ i, x, y, lengthPx: Math.sqrt(12 * long), widthPx: 4 * Math.sqrt(short), angle: Math.atan2(2 * c, a - b) / 2, light: s, sum: s });
  }
  return out.sort((p, q) => q.sum - p.sum).slice(0, PER_FRAME).map(({ sum: _, ...p }) => p);
}
/** Best curve through the marks: a straight line at a steady speed, plus a gentle change of speed when there are 4 or more. */
function line(t: Mark[]) {
  const c = t[t.length >> 1].i, q = t.length >= 4 ? 3 : 2, solve = (v: (m: Mark) => number) => { const A = Array.from({ length: q }, () => new Array<number>(q + 1).fill(0)); for (const m of t) { const b = [1, m.i - c, (m.i - c) ** 2]; for (let i = 0; i < q; i++) { for (let j = 0; j < q; j++) A[i][j] += b[i] * b[j]; A[i][q] += b[i] * v(m); } } for (let i = 0; i < q; i++) { for (let k = 0; k < q; k++) if (k !== i) { const f = A[k][i] / A[i][i]; for (let j = i; j <= q; j++) A[k][j] -= f * A[i][j]; } } return A.map((r, i) => r[q] / r[i]); };
  const X = solve(m => m.x), Y = solve(m => m.y), at = (k: number[], u: number) => k[0] + k[1] * u + (k[2] ?? 0) * u * u; return (j: number): [number, number] => [at(X, j - c), at(Y, j - c)];
}
/** How bright this ball is: the second brightest mark, unless that is only a speck beside the brightest. */
const usual = (t: Mark[]) => { const l = t.map(m => m.light).sort((a, b) => b - a); return Math.max(l[1], 0.15 * l[0]); };
const turn = (a: number, b: number) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
/** frames: grey pictures in time order (0 to 255), from about 10 before the hit to 8 or more after it. */
export function findLaunch(frames: Float32Array[], W: number, H: number): Launch | null {
  const even = evenLight(frames, W, H), a = search(frames, W, H), b = even === frames ? null : search(even, W, H); // under flickering lamps both are tried and the clearer flight wins
  const won = !a || (b && b.score > a.score) ? b : a; if (!won) return null; const { score: _s, ...found } = won; return found;
}
function search(frames: Float32Array[], W: number, H: number): (Launch & { score: number }) | null {
  const N = frames.length; if (N < 8) return null;
  const S = frames.map(f => smooth(f, W, H)), n = W * H;
  // 1. Movers: brighter than the same place was shortly before and shortly after.
  const movers = S.map((a, i) => {
    const near = LOOK_BACK.flatMap(d => [i - d, i + d]).filter(j => j >= 0 && j < N).map(j => S[j]); if (near.length < 2) return [];
    const m = new Float32Array(n); for (let k = 0; k < n; k++) { let top = near[0][k]; for (let q = 1; q < near.length; q++) if (near[q][k] > top) top = near[q][k]; m[k] = a[k] - top; }
    const d = new Float32Array(n); for (let k = 0; k < n; k++) d[k] = a[k] - near[0][k]; return patches(m, W, H, Math.max(2.5, 3 * spread(d)), i, 8);
  });
  // 2. Spots that were there and are gone: brightness steps down once and stays down.
  type Found = Launch & { score: number; v: number; miss: number; solid: number }; const all: Found[] = [];
  for (let last = 3; last < N - MIN_FRAMES; last++) {
    const a = new Float32Array(n), from = Math.max(0, last - 3), to = Math.min(N - 1, last + 5); // skip 2 frames after, when club and streak are still there
    for (let k = 0; k < n; k++) { let lo = Infinity, hi = -Infinity; for (let j = from; j <= last; j++) if (S[j][k] < lo) lo = S[j][k]; for (let j = last + 2; j <= to; j++) if (S[j][k] > hi) hi = S[j][k]; a[k] = lo - hi; }
    const gone = patches(a, W, H, Math.max(6, 4 * spread(a)), last, 8).filter(p => p.lengthPx < 2 * p.widthPx && p.widthPx < H / 4);
    for (const r of gone) {
      const at = (j: number) => S[j][Math.round(r.y) * W + Math.round(r.x)], before = at(last), after = at(Math.min(N - 1, last + 3)); if (before - at(last + 1) < 0.3 * (before - after)) continue; // still sitting there one frame later
      const later = movers.slice(last + 1, last + 9).flat().filter(p => p.widthPx < 4 * r.widthPx);
      for (const p of later) for (const q of later) {
        const gap = q.i - p.i; if (gap < 1 || gap > 4) continue; const vx = (q.x - p.x) / gap, vy = (q.y - p.y) / gap, v = Math.hypot(vx, vy); if (v < 1.2 * r.widthPx) continue;
        const back = ((p.x - r.x) * vx + (p.y - r.y) * vy) / (v * v), side = Math.abs((p.x - r.x) * vy - (p.y - r.y) * vx) / v, left = p.i - back; // left: when it passed the resting place, in frames
        if (left < last - 0.6 || left > last + 1.5 || side > 0.12 * v * back + 0.6 * r.widthPx) continue;
        // Judge the whole flight at once, not step by step: one half-hidden streak must not throw off the next.
        const fits = (c: Mark) => c.lengthPx < 1.5 * v + 2 * r.widthPx && (c.lengthPx < 2 * c.widthPx || turn(c.angle, Math.atan2(vy, vx)) < 0.35); if (!fits(p) || !fits(q)) continue;
        const pick = (where: (j: number) => [number, number], slack: number) => { const t: Mark[] = []; let e = 0; for (let j = last + 1; j < Math.min(N, last + 10); j++) {
          const [x, y] = where(j); let c: Mark | null = null, d = slack; for (const m of movers[j]) { const g = Math.hypot(m.x - x, m.y - y); if (g < d && m.widthPx < 3 * r.widthPx + 0.2 * v && fits(m)) { c = m; d = g; } }
          if (c) { t.push(c); e += d / v; } else if (t.length && j - t[t.length - 1].i > 2) break; } return { t, e }; };
        let { t: track, e } = pick(j => [p.x + vx * (j - p.i), p.y + vy * (j - p.i)], 0.35 * v + 0.4 * r.widthPx); if (track.length < MIN_FRAMES) continue;
        for (const tight of [0.25, 0.18, 0.15]) if (track.length >= MIN_FRAMES) ({ t: track, e } = pick(line(track), tight * v + 0.4 * r.widthPx)); // a stray clubhead mark drops out here
        if (track.length < MIN_FRAMES) continue; const A = track[0], B = track[track.length - 1], sx = (B.x - A.x) / (B.i - A.i), sy = (B.y - A.y) / (B.i - A.i);
        const big = usual(track); if (big < 0.03 * r.light) continue; // a moving ball smears its light but does not lose it, so specks far too faint for this ball are not it
        const solid = track.reduce((n, c) => n + Math.min(1, c.light / (0.3 * big)), 0); // specks of noise hardly count
        // A club was already on its way in before the hit; a ball was not. Specks are ignored.
        const early = [1, 2, 3].filter(d => movers[last - d]?.some(m => m.light > 0.3 * big && Math.hypot(m.x - (r.x + vx * (last - d - left)), m.y - (r.y + vy * (last - d - left))) < (0.2 + 0.12 * d) * v)).length;
        const score = Math.min(solid, 8) - 2 * e / track.length - 2 * side / v - 1.5 * early + 0.5 * Math.min(2, v / (4 * r.widthPx));
        if (early < 2 && !(early && solid < 3.5)) all.push({ rest: { x: r.x, y: r.y, diameterPx: r.widthPx }, lastAtRest: last, streaks: track, step: { x: sx, y: sy }, score, v: Math.hypot(sx, sy), miss: e / track.length, solid });
      }
    }
  }
  if (!all.length) return null; const top = all.reduce((a, b) => b.score > a.score ? b : a);
  // Club and ball both leave the same spot at the same moment, and the ball is always the faster of the two.
  const same = all.filter(c => Math.abs(c.lastAtRest - top.lastAtRest) <= 1 && Math.hypot(c.rest.x - top.rest.x, c.rest.y - top.rest.y) < top.rest.diameterPx && c.miss < 0.1 && c.solid >= Math.min(4, top.solid - 1.5)), quick = Math.max(top.v, ...same.map(c => c.v));
  const won = [top, ...same].filter(c => c.v > 0.9 * quick).reduce((a, b) => b.score > a.score ? b : a), big = usual(won.streaks);
  // Last check, one mark at a time: do the others agree with it? Throws out a clubhead or speck the curve had bent to reach.
  let streaks = won.streaks.filter(c => c.light > 0.2 * big);
  while (streaks.length > MIN_FRAMES) {
    const off = streaks.map((c, k) => { const [x, y] = line(streaks.filter((_, j) => j !== k))(c.i), end = k === 0 || k === streaks.length - 1; return Math.hypot(c.x - x, c.y - y) / ((end ? 0.25 : 0.2) * won.v + 0.4 * won.rest.diameterPx); }), k = off.indexOf(Math.max(...off));
    if (off[k] < 1) break; streaks = streaks.filter((_, j) => j !== k);
  }
  if (streaks.length < MIN_FRAMES) return null; const A = streaks[0], B = streaks[streaks.length - 1], step = { x: (B.x - A.x) / (B.i - A.i), y: (B.y - A.y) / (B.i - A.i) };
  return { rest: won.rest, lastAtRest: won.lastAtRest, streaks, step, score: won.score };
}
