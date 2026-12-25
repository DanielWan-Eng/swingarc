// Takes the phone's own movement out of pictures that arrive one at a time. Finds how the whole picture slid and turned since a
// reference picture from strong spots spread all over it. Things that move by themselves (golfer, club, ball) disagree and are ignored.
// A hand also shifts the phone a few millimetres. That moves near ground more than far things, so ground below the horizon gets its own slide.
import { invert, median } from './solve';
type Grey = Float32Array | Uint8Array;
/** x, y: slide in px. turn: radians. nearX, nearY: extra slide at the bottom of the picture, growing evenly from none at the horizon. */
export interface Pose { x: number; y: number; turn: number; nearX: number; nearY: number }
export const HELD: Pose = { x: 0, y: 0, turn: 0, nearX: 0, nearY: 0 };
export class Stiller {
  private at: number[] = []; private v: number[] = []; private gx: number[] = []; private gy: number[] = []; private cx; private cy; private R; private hor;
  readonly w: number; readonly h: number; /** px: how well the last movement is known; Infinity when it could not be found */ sdPx = Infinity;
  constructor(ref: Grey, w: number, h: number, horizon = 0) { this.w = w; this.h = h; this.cx = w / 2; this.cy = h / 2; this.R = Math.hypot(w, h) / 3; this.hor = Math.min(0.8 * h, Math.max(0, horizon)); this.learn(ref); }
  private low(b: number) { return b > this.hor ? (b - this.hor) / (this.h - this.hor) : 0; }
  /** Where a reference pixel is now. */
  move(p: Pose, a: number, b: number): [number, number] { const k = this.low(b); return [a + p.x - p.turn * (b - this.cy) + p.nearX * k, b + p.y + p.turn * (a - this.cx) + p.nearY * k]; }
  /** Picks the strongest edge in each of about 1500 cells of the reference picture, read over 3 x 3 pixels so noise is not taken for an edge. */
  learn(ref: Grey, flicker?: Float32Array, most = 0) { // flicker: places that were changing before the hit belong to the golfer, not to the background. An edge may flicker as if it moved half a pixel: straightening does that
    const { w, h } = this, c = Math.max(6, Math.round(Math.sqrt(w * h / 1500))), s = soft(ref, w); this.at = []; this.v = []; this.gx = []; this.gy = [];
    for (let y = 12; y + c < h - 12; y += c) for (let x = 12; x + c < w - 12; x += c) { let top = 6, k = 0, gx = 0, gy = 0; for (let j = y; j < y + c; j += 2) for (let i = x; i < x + c; i += 2) { const q = j * w + i, a = (s(q + 1) - s(q - 1)) / 2, b = (s(q + w) - s(q - w)) / 2, m = a * a + b * b; if (m > top && !(flicker && flicker[q] ** 2 > most * most + m / 4)) { top = m; k = q; gx = a; gy = b; } } if (k) { this.at.push(k); this.v.push(s(k)); this.gx.push(gx); this.gy.push(gy); } }
  }
  /** Starts from the last picture's answer. When nothing certain is found that answer is kept and sdPx says so. */
  find(g: Grey, from: Pose): Pose {
    const { w, h, at, v, gx, gy, cx, cy, R } = this, n = at.length, s = soft(g, w), r = new Float64Array(n), N = 5; let p = { ...from }; this.sdPx = Infinity; if (n < 60) return from;
    for (let it = 0; it < 25; it++) {
      const seen: number[] = []; for (let i = 0; i < n; i++) { const a = at[i] % w, [x, y] = this.move(p, a, (at[i] - a) / w), X = Math.floor(x), Y = Math.floor(y); if (!(X >= 2 && Y >= 2 && X <= w - 4 && Y <= h - 4)) { r[i] = NaN; continue; } const e = x - X, f = y - Y, k = Y * w + X; seen.push(r[i] = (1 - f) * ((1 - e) * s(k) + e * s(k + 1)) + f * ((1 - e) * s(k + w) + e * s(k + w + 1)) - v[i]); }
      if (seen.length < 50) return from; const m = median(seen), sd = 0.4 + 1.48 * median(seen.map(x => Math.abs(x - m))), H = Array.from({ length: N }, () => new Array<number>(N).fill(0)), B = new Array<number>(N).fill(0); let use = 0;
      for (let i = 0; i < n; i++) { const z = (r[i] - m) / (4 * sd); if (!(z * z < 1)) continue; const t = (1 - z * z) ** 2, a = at[i] % w, b = (at[i] - a) / w, k = this.low(b), J = [gx[i], gy[i], (gy[i] * (a - cx) - gx[i] * (b - cy)) / R, gx[i] * k, gy[i] * k]; use += t; for (let c = 0; c < N; c++) { B[c] -= t * J[c] * (r[i] - m); for (let d = 0; d < N; d++) H[c][d] += t * J[c] * J[d]; } }
      H[3][3] += (sd / 6) ** 2; H[4][4] += (sd / 6) ** 2; B[3] -= (sd / 6) ** 2 * p.nearX; B[4] -= (sd / 6) ** 2 * p.nearY; // a few px at most, and none without ground in view
      const V = invert(H); if (!V) return from; const q = V.map(row => row.reduce((t, x, c) => t + x * B[c], 0)); p = { x: p.x + q[0], y: p.y + q[1], turn: p.turn + q[2] / R, nearX: p.nearX + q[3], nearY: p.nearY + q[4] };
      const step = Math.hypot(...q); if (step < 0.02 || it === 24 && step < 0.1) { // doubt at the worst corner of the picture, more when much of the picture went its own way
        const doubt = (J: number[]) => J.reduce((t, x, c) => t + x * J.reduce((e, y, d) => e + y * V[c][d], 0), 0), sure = 1.5 * sd * n / use * Math.sqrt(Math.max(...[-cx, cx].flatMap(a => [-cy, cy].flatMap(b => { const k = this.low(b + cy); return [doubt([1, 0, -b / R, k, 0]), doubt([0, 1, a / R, 0, k])]; })))); if (!(use > 0.2 * n && sure < 3 && Math.hypot(p.x, p.y) < 0.06 * Math.max(w, h))) return from; this.sdPx = sure; return p; }
    }
    return from;
  }
  /** How far the picture slid between two answers, px. */
  gap(a: Pose, b: Pose) { return Math.hypot(a.x - b.x, a.y - b.y); }
  /** Largest movement of any part of the picture, px. */
  reach(p: Pose) { return Math.hypot(p.x, p.y) + Math.abs(p.turn) * 1.5 * this.R + Math.hypot(p.nearX, p.nearY); }
  /** Writes one part of the picture as if the phone had stayed where it was in the reference picture. */
  put(g: Grey, p: Pose, out: Float32Array | Uint8Array, x0 = 0, y0 = 0, x1 = this.w, y1 = this.h) {
    const { w, h, cx } = this, add = out instanceof Uint8Array ? 0.5 : 0, a0 = Math.max(0, x0), a1 = Math.min(w, x1);
    for (let j = Math.max(0, y0); j < Math.min(h, y1); j++) { const [ox, oy] = this.move(p, cx, j); for (let i = a0; i < a1; i++) { const x = Math.min(w - 1.001, Math.max(0, ox + i - cx)), y = Math.min(h - 1.001, Math.max(0, oy + p.turn * (i - cx))), X = x | 0, Y = y | 0, e = x - X, f = y - Y, k = Y * w + X; out[j * w + i] = (1 - f) * ((1 - e) * g[k] + e * g[k + 1]) + f * ((1 - e) * g[k + w] + e * g[k + w + 1]) + add; } }
  }
}
const soft = (a: Grey, w: number) => (k: number) => (4 * a[k] + 2 * (a[k - 1] + a[k + 1] + a[k - w] + a[k + w]) + a[k - w - 1] + a[k - w + 1] + a[k + w - 1] + a[k + w + 1]) / 16;
