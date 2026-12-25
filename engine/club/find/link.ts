// Follows the head outwards from the hit, keeping many possible paths at once, so one wrong spot does not derail the rest.
import type { Spot } from './moving';
export interface Node { i: number; x: number; y: number; spot: Spot }
interface Way { last: Node[]; score: number; miss: number; up: Way | null; node: Node | null }
export interface LinkInput { spots: Spot[][]; times: number[]; W: number; H: number; from: number; dir: 1 | -1; start: { x: number; y: number }; ballD: number; /** frames to go */ frames: number; /** start anywhere: used to pick the club up again after it was out of the picture */ free?: boolean; /** speed of the head as it met the ball, per frame. After the hit it is never faster, which the ball is, and mostly goes on the same way (not always when seen from behind) */ enter?: { x: number; y: number } }
const WAYS = 160, LAG_S = 0.058; // LAG_S in seconds, so that 120 and 240 fps are settled on the same stretch of swing
const holds = (w: Way, r: Way) => { for (let q: Way | null = w; q; q = q.up) if (q === r) return true; return false; };
/** Position expected at time t from the last few points: they turn and change speed, but only gently. */
function ahead(P: Node[], T: number[], t: number, far: number) {
  const n = P.length - 1, c = P[n]; if (n < 1) return null; let m = 1; while (m < 3 && 2 * (m + 1) <= n && Math.hypot(c.x - P[n - m].x, c.y - P[n - m].y) < far) m++; // slow head: measure its speed over a longer stretch, or noise steers it
  const b = P[n - m]; const h1 = T[c.i] - T[b.i], v1 = { x: (c.x - b.x) / h1, y: (c.y - b.y) / h1 }, a = P[n - 2 * m], dt = t - T[c.i]; if (!a) return { x: c.x + v1.x * dt, y: c.y + v1.y * dt, v: v1 };
  // Turn the last step by as much as the step before it turned, and keep the change of speed: right for a circle, where a straight line or parabola runs wide.
  const h0 = T[b.i] - T[a.i], v0 = { x: (b.x - a.x) / h0, y: (b.y - a.y) / h0 }, s0 = Math.hypot(v0.x, v0.y), s1 = Math.hypot(v1.x, v1.y), gap = (h0 + h1) / 2;
  let w = s0 > 0 && s1 > 0 ? Math.atan2(v0.x * v1.y - v0.y * v1.x, v0.x * v1.x + v0.y * v1.y) / gap : 0; const top = 0.6 / Math.abs(h1); w = Math.max(-top, Math.min(top, w)); const g = Math.max(-0.25, Math.min(0.25, (s1 - s0) / (s1 + s0 + 1e-9) * 2 * Math.abs(h1) / Math.abs(gap))) / h1;
  const lag = (dt + h1) / 2, f = Math.max(-1.2, Math.min(1.2, w * lag)), k = Math.max(0.5, Math.min(1.5, 1 + g * lag)), vx = (v1.x * Math.cos(f) - v1.y * Math.sin(f)) * k, vy = (v1.x * Math.sin(f) + v1.y * Math.cos(f)) * k; return { x: c.x + vx * dt, y: c.y + vy * dt, v: { x: vx, y: vy } };
}
const carries = (v: { x: number; y: number }, x: number, y: number, n: number, d: number) => { const s = Math.hypot(v.x, v.y) || 1, a = (x * v.x + y * v.y) / s, b = Math.abs(x * v.y - y * v.x) / s; return a > 0.2 * s * n - 2 * d && a < 1.05 * s * n + d && b < 0.9 * Math.abs(a) + d; };
export function worth(s: Spot) { return (s.sure ? 8 : 0) + Math.min(2.4, 0.9 * s.pop) + Math.min(0.8, 0.5 * s.shaft) + Math.max(-1.2, Math.min(1, 3.3 * (s.free - 0.6))) - 2.3; } // below zero for hands and clothes, up to 2 for a head
export function follow(o: LinkInput): { nodes: Node[]; score: number } {
  const { spots, times: T, dir, ballD: d } = o, fps = (T.length - 1) / (T[T.length - 1] - T[0]), most = 9 * d * 240 / fps, least = 0.3 * d * 240 / fps, top = o.enter ? 1.1 * Math.hypot(o.enter.x, o.enter.y) : Infinity, firm = !!o.enter && Math.hypot(o.enter.x, o.enter.y) > 2.5 * d * 240 / fps; /* a head seen crossing the picture this fast cannot turn off sharply at the ball: only one coming at or leaving the camera seems to */ // per frame: a clubhead at the ball does 2.5 to 6 ball widths at 240 fps, but little when it moves straight away from the camera
  const bend = 0.2 * d * (240 / fps) ** 2; // round the hit the head is pulled inwards at over 1000 m/s2, which from behind looks like a sudden turn
  const LAG = Math.max(5, Math.round((spots.some(l => l.some(s => s.sure)) ? 4 : 1) * LAG_S * fps)); // hand marks further on may still change the mind
  let L: Way[] = [{ last: [], score: 0, miss: 0, up: null, node: null }], best = L[0]; const outside = (p: { x: number; y: number }) => p.x < -d || p.y < -d || p.x > o.W + d || p.y > o.H + d;
  for (let k = 0; k < o.frames; k++) {
    const i = o.from + dir * k; if (i < 0 || i >= spots.length) break; const N: Way[] = [];
    const near = Math.abs(T[i] - T[Math.min(T.length - 1, Math.max(0, o.from))]) < 0.09, close = Math.abs(T[i] - T[Math.min(T.length - 1, Math.max(0, o.from))]) < 0.035; // round the hit the head is by far the fastest thing in view; hands and body are not
    for (const w of L) {
      const n = w.last.length, c = w.last[n - 1], p = n >= 2 ? ahead(w.last, T, T[i], 1.6 * d) : null, gap = c ? Math.abs(i - c.i) : k + 1, away = p && outside(p);
      const idle = !n && o.free; if (w.miss < 10 || away || idle) N.push({ last: w.last, score: w.score - (idle ? 0 : away ? 0.15 : spots[i].some(s => s.sure) ? 8 : spots[i].length ? 1.2 : 0), miss: w.miss + (spots[i].length ? 1 : 0), up: w, node: null });
      const speed = p ? Math.hypot(p.v.x, p.v.y) / fps : 0, sd = p ? Math.min((n === 2 ? 0.25 : 0.14) * speed * gap ** 1.2, d * 1.1) + 0.1 * d + 0.6 + (close ? bend * Math.min(gap, 2) ** 2 : 0) : 0;
      for (const s of spots[i]) {
        const low = (s.y - o.start.y) / d; if (low > 6) continue; // well below the ball in the picture is the ground: the club's shadow runs there
        let m: number;
        if (!c && o.free) m = 1 + 0.3 * k; else if (!c) { const q = Math.hypot(s.x - o.start.x, s.y - o.start.y); if (q > most * (k + 1) + 2 * d || q > top * (k + 2) + d) continue; const on = !o.enter || carries(o.enter, s.x - o.start.x, s.y - o.start.y, k + 2, d); if (firm && !on) continue; m = (on ? 0 : 1.2) + 0.4 * Math.max(0, q / d - 2 * (k + 1) - 3); }
        else if (!p) { const q = Math.hypot(s.x - c.x, s.y - c.y) / gap; if (q > most || q < least || q > top + 0.5 * d) continue; const on = !o.enter || carries(o.enter, s.x - c.x, s.y - c.y, gap, d); if (firm && !on && k < 6) continue; const u = o.free ? 1 : (s.x - c.x) * (c.x - o.start.x) + (s.y - c.y) * (c.y - o.start.y); m = (u < 0 && Math.hypot(c.x - o.start.x, c.y - o.start.y) > d ? 3 : 0.3) + (on ? 0 : 1.2); }
        else { const q = ((s.x - p.x) ** 2 + (s.y - p.y) ** 2) / (sd * sd); if (q > 10) continue; m = q / 2 + Math.log(1 + sd / d); }
        // The shaft stands roughly square to the way the head travels.
        const v = p ? p.v : c ? { x: s.x - c.x, y: s.y - c.y } : null, square = v && s.shaft > 0.6 && Math.hypot(v.x, v.y) > 0 ? Math.abs(Math.cos(s.dir - Math.atan2(v.y, v.x))) : 0, node = { i, x: s.x, y: s.y, spot: s };
        const pace = near && c ? 1.2 * Math.max(-1, Math.min(1, (Math.hypot(s.x - c.x, s.y - c.y) / gap / d * fps / 240 - 0.8) / 1.2)) : 0;
        N.push({ last: [...w.last, node].slice(-7), score: w.score + worth(s) + pace - m - 0.6 * Math.max(0, low - 2) - (speed > 0.6 * d ? 1.5 * Math.max(0, square - 0.6) : 0), miss: 0, up: w, node });
      }
    }
    N.sort((a, b) => b.score - a.score); const seen = new Set<string>(), ends = new Map<Node | undefined, number>(); L = []; // a few ways per end point, so that a crowd round the hands cannot push the head out

    for (const w of N) { const key = w.last.slice(-2).map(p => `${p.i}:${p.x.toFixed(1)}:${p.y.toFixed(1)}`).join('|'); const e = w.last[w.last.length - 1], tag = e && (e.spot as unknown as Node); if (seen.has(key) || (ends.get(tag) ?? 0) >= 4) continue; seen.add(key); ends.set(tag, (ends.get(tag) ?? 0) + 1); L.push(w); if (L.length >= WAYS) break; }
    if (!L.length) break; if (L[0].score > best.score) best = L[0];
    // Settle what happened a while ago by the evidence up to now. Otherwise hands, in view all day, would win in the end over a head that later leaves the picture.
    if (k >= (o.free ? 2 : 1) * LAG) { const root = (w: Way) => { let q: Way = w; for (let j = 0; j < LAG && q.up; j++) q = q.up; return q; }, r = root(L[0]); L = L.filter(w => root(w) === r); if (!holds(best, r)) best = L[0]; }
  }
  const out: Node[] = []; for (let w: Way | null = best; w; w = w.up) if (w.node) out.push(w.node); return { nodes: out.reverse(), score: best.score };
}
