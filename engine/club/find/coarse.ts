// First pass on small pictures: steady them, find the ball and the hit, list the moving spots of every frame, and link them into one swing.
import { clean, findGlow, findShake, toFilm, type Glow, type Shift } from './steady';
import { findBalls, lastSeen, type Hit } from './ball';
import { change, findSpots, others, type Spot } from './moving';
import { follow, type Node } from './link';
export interface Coarse { nodes: Node[]; spots: Spot[][]; hit: Hit | null; shake: Shift[]; glow: Glow[]; fast: boolean[]; fps: number }
export interface CoarseOptions { ball?: { x: number; y: number; d: number } | null; /** when it was hit, if known */ impactS?: number | null; /** places marked by hand, in the frames as filmed */ marks?: Mark[] }
export interface Mark { i: number; x: number; y: number }
/** A hand mark says where the head is, give or take. In that frame only spots near it stay, and if there are none the mark itself stands in. The mark steers the path; the place given in the end still comes from the picture. */
export function withMarks(spots: Spot[][], marks: Mark[], ballD: number): Spot[][] {
  const out = spots.slice(); for (const m of marks) if (out[m.i]) { const near = out[m.i].filter(s => Math.hypot(s.x - m.x, s.y - m.y) < ballD + 1); out[m.i] = (near.length ? near : [{ x: m.x, y: m.y, r: ballD, pop: 3, shaft: 0, dir: 0, free: 1 }]).map(s => ({ ...s, sure: true })); }
  return out;
}
export function coarsePass(F: Uint8Array[], times: number[], W: number, H: number, o: CoarseOptions = {}): Coarse {
  const n = F.length, fps = (n - 1) / (times[n - 1] - times[0]), shake = findShake(F, W, H), ref = F[n >> 1], glow = F.map((a, i) => findGlow(a, ref, W, H, shake[i]));
  const one = new Float32Array(W * H), C = F.map((a, i) => { clean(a, W, H, shake[i], glow[i], 1, 0, 0, W, H, one); const p = new Uint8Array(one.length); for (let k = 0; k < p.length; k++) { const v = one[k]; p[k] = v < 0 ? 0 : v > 254.5 ? 255 : v + 0.5; } return p; });
  const told = o.impactS == null ? null : Math.max(0, times.findLastIndex(t => t <= o.impactS!));
  let hit: Hit | null = null; if (o.ball) { const g = o.ball, own = findBalls(C, W, H).find(b => Math.hypot(b.x - g.x, b.y - g.y) < 0.8 * g.d + 2), b = own ?? { ...g, d: g.d + 1 }, q = told === null ? lastSeen(C, W, H, b) : { last: told }; if (q) hit = { ...b, last: q.last }; } // in small pictures a ball measures about a pixel wider than it is, and everything after is set for that 
  const buf = new Float32Array(W * H), spotsAt = (i: number, quick: boolean, h: Hit) => { const B = others(i, n, fps, quick, h.last); return B.length < 3 ? [] : findSpots(change(C[i], B.map(j => C[j]), buf), W, H, h.d); };
  if (!hit) { // a real hit has something fast arriving at the ball at that very moment, which a foot or a sleeve that moves away does not
    let top = -Infinity; const some = findBalls(C, W, H).filter(b => told === null || Math.abs(b.last - told) <= 2 + Math.round(0.012 * fps)).map(b => told === null ? b : { ...b, last: told }), len = Math.round(0.058 * fps);
    for (const b of some) { const S: Spot[][] = C.map(() => []); for (let i = Math.max(0, b.last - len); i < b.last; i++) S[i] = spotsAt(i, true, b); const w = follow({ spots: S, times, W, H, from: b.last - 1, dir: -1, start: b, ballD: b.d, frames: Math.min(b.last, len) }), a = w.nodes[0], z = w.nodes[w.nodes.length - 1], run = a && z ? Math.hypot(a.x - z.x, a.y - z.y) / b.d : 0, v = Math.min(14, (w.score + 0.25 * run) * 14 / len) + 8 * Math.log(1 + b.clean) - (a && w.nodes[1] ? 1.5 * Math.max(0, (Math.hypot(a.x - b.x, a.y - b.y) - 1.6 * (b.last - a.i) * Math.hypot(a.x - w.nodes[1].x, a.y - w.nodes[1].y) / (a.i - w.nodes[1].i)) / b.d - 2.5) : 0); if (v > top) { top = v; hit = b.clean > 5 || w.score > 3 ? b : null; } /* neither a clean step nor a clubhead: rather no ball than a wrong one */ }
  }
  const none: Coarse = { nodes: [], spots: [], hit, shake, glow, fast: [], fps }; if (!hit) return none;
  const fast = times.map((_, i) => { const s = (i - hit!.last) / fps; return s > -0.13 && s < 0.12; });
  const spots = C.map((a, i) => { if (!fast[i] && i & 1 && fps > 180) return []; /* slow parts need only every other frame */ return spotsAt(i, fast[i], hit!); });
  const held = o.marks?.length ? withMarks(spots, o.marks.map(m => { let x = m.x, y = m.y; for (let k = 0; k < 4; k++) { const q = toFilm(shake[m.i], W, H, x, y); x += m.x - q.x; y += m.y - q.y; } return { i: m.i, x, y }; }), hit.d) : spots;
  return { ...none, ...linkSwing(held, times, W, H, hit, told !== null), spots, fast };
}
/** Joins the moving spots into one swing, outwards from the hit. told: the moment of the hit was given, so it is not questioned. */
export function linkSwing(spots: Spot[][], times: number[], W: number, H: number, hit: Hit, told: boolean): { nodes: Node[]; hit: Hit } {
  const n = times.length, fps = (n - 1) / (times[n - 1] - times[0]);
  const run = (from: number, dir: 1 | -1, frames: number, enter?: { x: number; y: number }) => follow({ spots, times, W, H, from, dir, start: hit, ballD: hit.d, frames, enter }), all = Math.round(2.2 * fps);
  let B = run(hit.last - 1, -1, all); const later = Math.round(0.034 * fps); // seen from behind, the head can hide the ball some frames before it hits it: then a later start explains more
  if (!told && hit.last + later < n) { const L = run(hit.last + later, -1, all), first = L.nodes.filter(p => p.i > hit.last); if (L.score > B.score + 3 && first.length >= 0.6 * later) { const c = L.nodes.filter(p => p.i >= hit.last - 1).reduce((a, b) => Math.hypot(b.x - hit.x, b.y - hit.y) < Math.hypot(a.x - hit.x, a.y - hit.y) ? b : a); if (Math.hypot(c.x - hit.x, c.y - hit.y) < 3 * hit.d && c.i < Math.max(...first.map(p => p.i))) { B = L; hit = { ...hit, last: c.i }; B.nodes = B.nodes.filter(p => p.i <= c.i); } } } // it must pass the ball, not just come near
  // A club that came in from the side a moment ago has few frames to show, and hands or shaft, in view all along, would win by sheer length.
  // So look at the last moments once more without that track: something clearly faster that comes from outside the picture and runs into the ball is the head.
  const leads = (N: Node[]) => { const a = N[0], b = N[1], h = hit; return Math.hypot(a.x - h.x, a.y - h.y) <= 3.5 * h.d + 1.8 * (h.last - a.i + 1) * Math.hypot(a.x - b.x, a.y - b.y) / (a.i - b.i); }, pace = (N: Node[]) => N.length < 2 ? 0 : N.slice(1).reduce((v, p, k) => v + Math.hypot(p.x - N[k].x, p.y - N[k].y), 0) / (N[0].i - N[N.length - 1].i);
  if (B.nodes.length) {
    const taken = new Set(B.nodes.map(p => p.spot)), S = follow({ spots: spots.map(l => l.filter(p => !taken.has(p))), times, W, H, from: hit.last - 1, dir: -1, start: hit, ballD: hit.d, frames: Math.round(0.034 * fps) }), N = S.nodes, z = N[N.length - 1], y = N[N.length - 2];
    if (N.length >= 3 && S.score > N.length && leads(N)) { const g = 1.5 / (y.i - z.i), x1 = z.x + g * (z.x - y.x), y1 = z.y + g * (z.y - y.y); if ((x1 < 0 || y1 < 0 || x1 > W || y1 > H) && pace(N) > 1.4 * pace(B.nodes.filter(p => p.i >= z.i))) B = S; }
  }
  // In an upright picture the club often leaves at the side. Where the track ends, look for it again further back, anywhere it could have got to.
  const back = B.nodes; for (let round = 0; round < 3 && back.length; round++) {
    const e = back[back.length - 1], left = Math.min(e.i - 2, Math.round(1.2 * fps)); if (left < 0.06 * fps) break; let got: Node[] | null = null;
    for (const frames of [Math.min(left, Math.round(0.3 * fps)), left]) { // the nearest piece first: over a long stretch the hands, always in view, add up to more than the head
      const R = follow({ spots, times, W, H, from: e.i - 2, dir: -1, start: hit, ballD: hit.d, frames, free: true }), f = R.nodes[0], span = f ? e.i - f.i : 0;
      if (f && R.nodes.length >= 8 && R.score >= 1.1 * R.nodes.length && span <= 0.12 * fps && Math.hypot(f.x - e.x, f.y - e.y) <= 5 * hit.d * 240 / fps * span) { got = R.nodes; break; }
    }
    if (!got) break; back.push(...got);
  }
  // Whatever hit the ball was at the ball at that moment. A track that does not lead there followed something else, so none of it is believed.
  if (back.length < 3 || !leads(back)) return { hit, nodes: [] };
  const a = back[0], b = back[1], enter = a && b && hit.last - a.i < 6 ? { x: (a.x - b.x) / (a.i - b.i), y: (a.y - b.y) / (a.i - b.i) } : undefined, on = run(hit.last + 2, 1, Math.min(n - hit.last - 2, Math.round(0.9 * fps)), enter).nodes;
  // Once the head has left the picture after the hit, nothing shows that what turns up later is the head and not the hands: stop there.
  const gone = on.findIndex((p, k) => { const c = on[k - 1], z = on[k - 2] ?? a; if (!c || p.i - c.i < 4) return false; const g = (p.i - c.i) / 2 / (c.i - z.i), X = c.x + g * (c.x - z.x), Y = c.y + g * (c.y - z.y); return X < 0 || Y < 0 || X > W || Y > H; });
  return { hit, nodes: [...back.reverse(), ...(gone < 0 ? on : on.slice(0, gone))] };
}
