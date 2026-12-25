// When does the club arrive? In the last picture before the hit the ball is still sitting there and the club is close behind it.
// The front edge of the blurred club is where the club was when the shutter closed, so the gap to the ball, over the club's
// speed, says how long after that the club arrived. No exposure time is needed.
import type { Moment } from './shortFlight';
export const PUSH_S = 0.45e-3; // the face pushes the ball for about this long, so the flight seems to start half of it after first touch
export interface ClubFront { gapPx: number; sdPx: number; contrast: number }
/** Distance from the back of the resting ball to the front edge of the club, along the ground. */
export function clubFront(frame: Float32Array, empty: (x: number, y: number) => number, W: number, H: number, rest: { x: number; y: number; d: number }, dir: 1 | -1, reachPx = 9 * rest.d): ClubFront | null {
  const D = rest.d, y0 = Math.max(0, Math.round(rest.y - 0.3 * D)), y1 = Math.min(H - 1, Math.round(rest.y + 0.6 * D)), back = rest.x - dir * D / 2, a: number[] = [];
  for (let s = 1; s < reachPx; s++) { const x = Math.round(back - dir * s); if (x < 1 || x > W - 2) break; let m = 0; for (let y = y0; y <= y1; y++) m += Math.abs((frame[y * W + x - 1] + frame[y * W + x] + frame[y * W + x + 1] - empty(x - 1, y) - empty(x, y) - empty(x + 1, y)) / 3); a.push(m / (y1 - y0 + 1)); }
  if (a.length < 1.2 * D) return null;
  const st = Math.max(1, Math.round(D / 16)), A = Array.from({ length: Math.floor(a.length / st) }, (_, k) => a.slice(k * st, k * st + st).reduce((s, x) => s + x, 0) / st), top = [...A].sort((x, y) => y - x)[Math.floor(A.length * 0.08)], floor = [...A].sort((x, y) => x - y)[Math.floor(A.length * 0.1)];
  if (!(top - floor > 9)) return null;
  // First place where it is clearly club, then the best straight ramp from nothing to there.
  let hit = -1; for (let k = 0; k < A.length - 2; k++) if (A[k] > floor + 0.5 * (top - floor) && A[k + 1] > floor + 0.45 * (top - floor)) { hit = k; break; } if (hit < 0) return null;
  let best = { c: Infinity, p: 0, h: 0 }; const costs: [number, number][] = [];
  for (let p = Math.max(-2, hit - Math.ceil(4 * D / st)); p <= hit; p++) { let low = Infinity; for (let r = 1; r <= Math.ceil(4 * D / st); r = Math.ceil(r * 1.2)) {
    const n = Math.min(A.length, Math.max(hit + 1, p + r) + 1); let sm = 0, sa = 0, ss = 0, c = 0; for (let k = 0; k < n; k++) { const m = Math.min(1, Math.max(0, (k - p) / r)), y = A[k] - floor; sm += m * m; sa += m * y; ss += y * y; } const h = sa / Math.max(1e-9, sm); c = (ss - h * sa) / n; low = Math.min(low, c); if (h > 0 && c < best.c) best = { c, p, h };
  } costs.push([p, low]); }
  if (!isFinite(best.c)) return null; const ok = costs.filter(([, c]) => c < 1.5 * best.c + 0.5).map(([p]) => p), spread = (Math.max(...ok) - Math.min(...ok)) * st / 2;
  if ((best.p + 0.5) * st < 0.3 * D) return null; // already touching: cannot be told from a shadow or from the ball's own surroundings
  return { gapPx: Math.max(0, (best.p + 0.5) * st), sdPx: Math.hypot(0.15 * D, spread / 1.5), contrast: top - floor };
}
/** The hit, tied to the last picture with the ball at rest. Uses the club's own movement between the two last pictures when no speed is given. */
export function contactMoment(now: ClubFront, before: ClubFront | null, t: number, frameS: number, clubPxPerS?: { value: number; sd: number }): (Moment & { delayS: number; sdS: number }) | null {
  const own = before && before.gapPx - now.gapPx > 0 ? { value: (before.gapPx - now.gapPx) / frameS, sd: Math.hypot(before.sdPx, now.sdPx) / frameS } : null, v = clubPxPerS ?? own;
  if (!v || !(v.value > 0) || v.sd > 0.35 * v.value) return null;
  const gap = now.gapPx / v.value; return { t, e: 0.5, delayS: gap + PUSH_S / 2, sdS: Math.hypot(now.sdPx / v.value, gap * v.sd / v.value, 0.37e-3) }; // last figure: how far off this reading is on made-up shots with known answers
}
