// Follows the clubhead between a few hand-marked points, using what moves in the picture.
import { snapToClubhead } from './path';
export interface Tap { t: number; x: number; y: number }
type XY = { x: number; y: number };
export const swingCentre = (taps: Tap[]): XY => { const x = taps.map(p => p.x), y = taps.map(p => p.y); return { x: (Math.min(...x) + Math.max(...x)) / 2, y: (Math.min(...y) + Math.max(...y)) / 2 }; };
/** Smooth guess of the clubhead between taps: turning angle and distance around the swing centre. */
export function betweenTaps(taps: Tap[]) {
  const T = [...taps].sort((a, b) => a.t - b.t), c = swingCentre(taps); let last = 0;
  const a = T.map((p, i) => { let v = Math.atan2(p.y - c.y, p.x - c.x); if (i) v -= 2 * Math.PI * Math.round((v - last) / 2 / Math.PI); return last = v; }), r = T.map(p => Math.hypot(p.x - c.x, p.y - c.y));
  const slope = (y: number[], i: number) => { // no overshoot at the top of the swing
    if (i === 0 || i === T.length - 1) return 0; const d0 = (y[i] - y[i - 1]) / (T[i].t - T[i - 1].t), d1 = (y[i + 1] - y[i]) / (T[i + 1].t - T[i].t); return d0 * d1 <= 0 ? 0 : 2 * d0 * d1 / (d0 + d1);
  };
  return (t: number): (XY & { gap: number; span: number }) | null => {
    if (t < T[0].t - 1e-9 || t > T[T.length - 1].t + 1e-9) return null;
    const n = T.findIndex(p => p.t > t), i = n === -1 ? T.length - 2 : Math.max(0, n - 1), h = T[i + 1].t - T[i].t, u = Math.min(1, Math.max(0, (t - T[i].t) / h));
    const f = (y: number[]) => (1 + 2 * u) * (1 - u) ** 2 * y[i] + u * (1 - u) ** 2 * slope(y, i) * h + u * u * (3 - 2 * u) * y[i + 1] + u * u * (u - 1) * slope(y, i + 1) * h, A = f(a), R = f(r);
    return { x: c.x + R * Math.cos(A), y: c.y + R * Math.sin(A), gap: Math.min(t - T[i].t, T[i + 1].t - t), span: h };
  };
}
/** Feed every frame in order. Compares each frame with earlier and later ones far enough apart for the club to have moved clear. */
export class ClubFollower {
  private buf = new Map<number, Float32Array>(); private out: (XY | null)[]; private off: XY = { x: 0, y: 0 }; private done = 0; private lastIn = -1; private guess; private c;
  static readonly REACH = 14;
  constructor(private W: number, private H: number, private times: number[], taps: Tap[]) { this.guess = betweenTaps(taps); this.c = swingCentre(taps); this.out = times.map(() => null); }
  push(i: number, gray: Float32Array) { this.buf.set(i, gray); this.lastIn = i; while (this.done + ClubFollower.REACH <= i) this.step(this.done++); }
  finish() { while (this.done <= this.lastIn) this.step(this.done++); return this.out; }
  private step(i: number) {
    if (!this.guess(this.times[i])) this.off = { x: 0, y: 0 };
    const q = this.guess(this.times[i]), here = this.buf.get(i); this.buf.delete(i - ClubFollower.REACH); if (!q || !here) return;
    const far = (dir: 1 | -1) => { let best: Float32Array | null = null; for (let j = 1; j <= ClubFollower.REACH; j++) { const f = this.buf.get(i + dir * j); if (!f) break; best = f; const p = this.guess(this.times[i + dir * j]); if (p && Math.hypot(p.x - q.x, p.y - q.y) >= 11) break; } return best; };
    const a = far(-1), b = far(1); if (!a || !b) return;
    const x = q.x + this.off.x, y = q.y + this.off.y, R = Math.min(26, 13 + q.gap * 130), { W, H } = this, m = new Float32Array(W * H);
    const x0 = Math.max(1, Math.floor(x - R)), x1 = Math.min(W - 2, x + R), y0 = Math.max(1, Math.floor(y - R)), y1 = Math.min(H - 2, y + R);
    for (let v = y0; v <= y1; v++) for (let u = x0; u <= x1; u++) { // moved relative to both; a small average hides sensor noise
      let da = 0, db = 0; for (let j = -W; j <= W; j += W) for (let k = -1; k <= 1; k++) { const n = v * W + u + j + k; da += here[n] - a[n]; db += here[n] - b[n]; } da /= 9; db /= 9; m[v * W + u] = da * db > 0 ? Math.min(Math.abs(da), Math.abs(db)) : 0;
    }
    const seen = x > 6 && y > 6 && x < W - 7 && y < H - 7; // out of the picture means not detected
    const f = seen ? snapToClubhead(m, W, H, { x, y }, { pivot: this.c, radius: R, headRadius: 6, minMotion: 16 }) : null;
    if (f) { this.out[i] = f; const n = Math.hypot(f.x - q.x, f.y - q.y), k = 0.85 * Math.min(1, 24 / (n || 1)); this.off = { x: k * (f.x - q.x), y: k * (f.y - q.y) }; } else this.off = { x: this.off.x * 0.9, y: this.off.y * 0.9 };
  }
}
