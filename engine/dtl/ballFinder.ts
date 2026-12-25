// Finds a small ball flying away from the camera, against sky, trees or a net.
// 0. Take the phone's own movement out of every picture (still.ts). 1. Learn the picture before the hit, and how much each pixel flickers.
// 2. See when the ball leaves its place: that is the hit, and only things that start there and then can be the ball. List every small round thing that is new.
// 3. Keep the one set of spots that a real golf ball could fly through. 4. From then on look only where the ball must be, so it can be followed when it is one pixel wide.
import { ballSizePx, project } from './camera';
import type { Vec3 } from '../flight/fly';
import { flightPath, type SeenBall } from './flightFit';
import { cleanSetup, setupCamera, setupStart, type Setup } from './setup';
import { leastSquares, median } from './solve';
import { HELD, Stiller, type Pose } from './still';
const RAD = Math.PI / 180, SLOP = 0.012, STILL = 0.15, WAIT = 26; // seconds of doubt in the rough hit time; most frames to look at before giving up on a first lock
type Spot = { u: number; v: number; d: number; snr: number }; type Box = { x0: number; x1: number; y0: number; y1: number };
const STEP = Float64Array.from({ length: 801 }, (_, i) => { const z = i / 100 - 4; return 0.5 * (1 + Math.tanh(z * (0.798 + 0.0357 * z * z))); }), phi = (z: number) => { const x = (z + 4) * 100; if (!(x > 0)) return 0; if (x >= 800) return 1; const i = x | 0; return STEP[i] + (x - i) * (STEP[i + 1] - STEP[i]); }; // soft step, from a table because it is needed millions of times
export class BehindBallFinder {
  /** The only part of the picture that is needed. Hand `push` exactly this part, in brightness 0 to 255. */
  readonly region: { x: number; y: number; w: number; h: number }; done = false; /** After finish: why no ball is given, in plain words. */ why: string | null = null;
  private q; private cam; private n = 0; private mean; private m2; private sd: Float32Array | null = null; private kept: { t: number; g: Uint8Array; steady: number; spots: Spot[] | null }[] = []; private track: number[] | null = null; private seen: SeenBall[] = []; private tried: { t: number; hit: boolean }[] = []; private next = 0; private t0; private spin; private step = 1 / 240; private last = NaN; private slack = 1; private lost = 0; // lost: share of the ball's width lately melted into the background
  private s: Setup; private still: Stiller | null = null; private pose: Pose = HELD; private flat: Float32Array | null = null; private slop = SLOP; private usual = 1; private sure = false; private open = 0; private openSd = 0; private blur: number[] = []; // open: how long the shutter stays open, seconds, read from the ball's own streaks
  constructor(setup: Setup, o: { impactS: number; spinRpm: number }) {
    const s = this.s = cleanSetup(setup);
    this.q = setupStart(s); this.cam = setupCamera(s, this.q); this.t0 = o.impactS; this.spin = Math.log(o.spinRpm); const b = this.reach(0, 1), r = s.rest, m = 1.5 * r.diameterPx;
    const x0 = Math.max(0, Math.floor(Math.min(b.x0, r.u - m))), x1 = Math.min(s.width, Math.ceil(Math.max(b.x1, r.u + m))), y0 = Math.max(0, Math.floor(Math.min(b.y0, r.v - m))), y1 = Math.min(s.height, Math.ceil(r.v + m));
    this.region = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; this.mean = new Float32Array(this.region.w * this.region.h); this.m2 = new Float32Array(this.mean.length);
  }
  /** Part of the picture any golf shot could be in between two times after the hit. */
  private reach(a: number, b: number): Box {
    const o: Box = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }; for (const v of [22, 45, 92]) for (const la of [-4, 12, 30, 52]) for (const st of [-14, 14]) { const at = flightPath([v, la * RAD, st * RAD + this.q[2], 0, this.spin, 0, 1.2, 0, 0], b); for (const t of [a, (a + b) / 2, b]) { const p = project(this.cam, at(Math.max(0, t))); if (p.z > 0.5) { o.x0 = Math.min(o.x0, p.u - 6); o.x1 = Math.max(o.x1, p.u + 6); o.y0 = Math.min(o.y0, p.v - 6); o.y1 = Math.max(o.y1, p.v + 6); } } } return o;
  }
  push(t: number, raw: Float32Array | Uint8Array) {
    if (isFinite(this.last)) this.step = Math.min(0.05, t - this.last) || this.step; this.last = t; if (this.done) return;
    const { w, h } = this.region; if (!this.still) this.still = new Stiller(raw, w, h, this.s.height / 2 + Math.tan(this.q[3]) * this.cam.f - this.region.y); else this.pose = this.still.find(raw, this.pose);
    const steady = this.still.sdPx, moved = this.still.reach(this.pose) > STILL;
    if (t < this.t0 - SLOP) { let gray = raw; if (moved) this.still.put(raw, this.pose, gray = this.flat ??= new Float32Array(w * h)); this.n++; const k = 1 / this.n, M = this.mean, V = this.m2; for (let i = 0; i < M.length; i++) { const e = gray[i] - M[i]; M[i] += e * k; V[i] += e * (gray[i] - M[i]); } this.pace = Math.max(0.8 * this.pace, moved ? this.still.gap(this.ended, this.pose) / this.step * SLOP : 0); this.ended = this.pose; return; }
    if (!this.sd) { if (this.n < 6) { this.done = true; return; } this.settle(); this.push(t, raw); return; }
    if (this.track) { this.follow(t, raw, steady, moved); return; }
    const g = new Uint8Array(raw.length); if (moved) { g.set(raw); const z = t - this.t0 + 2 * SLOP, B = this.reach(Math.max(0.001, z - 4 * SLOP), z), R = this.s.rest, m = 1.5 * R.diameterPx, { x, y } = this.region; this.still.put(raw, this.pose, g, Math.floor(Math.min(B.x0, R.u - m) - x), Math.floor(Math.min(B.y0, R.v - m) - y), Math.ceil(Math.max(B.x1, R.u + m) - x), Math.ceil(Math.max(B.y1, R.v + m) - y)); } else for (let i = 0; i < g.length; i++) { const x = raw[i] + 0.5; g[i] = x < 0 ? 0 : x > 255 ? 255 : x; }
    this.kept.push({ t, g, steady, spots: null }); if (!this.leaves(false)) { if (this.kept.length >= WAIT) this.stop(); return; } // looked at again with every picture: a shadow can pass for an empty place at first
    if (this.kept.length >= 8 && this.kept.length % 2 === 0 && this.lock()) this.replay(); else if (this.kept.length >= WAIT) this.stop();
  }
  private ended: Pose = HELD; private pace = 0; // px the phone moves in the time around the hit, which is how far the resting place may be off 
  private stop() { this.done = true; this.kept = []; }
  /** Goes through the kept pictures twice: the first time finds out how long the shutter was open, the second time measures with that known.
   *  A lock comes from rough blobs only. When this careful look does not find a ball in at least half the pictures it was something else, and the search goes on. */
  private replay() { const K = this.kept; this.kept = []; for (const pass of [1, 2]) { if (pass === 2) { if (!this.open || this.done) break; this.afresh(); } for (const k of K) if (!this.done) this.follow(k.t, k.g, k.steady, false); }
    if (2 * this.tried.filter(a => a.hit).length < this.tried.length) { this.afresh(); this.track = null; this.kept = K; this.open = this.openSd = 0; this.blur = []; this.done = false; } }
  private afresh() { this.seen = []; this.tried = []; this.slack = 1; this.next = 0; this.lost = 0; }
  /** Ends the learning: what is usual flicker, and the learned picture moved to where the phone was last, which is where the ball was struck from. */
  private settle() {
    const V = this.m2, few: number[] = [], S = this.still!; for (let i = 0; i < V.length; i += 97) few.push(V[i]); const k = 1 / (this.n - 1), usual = this.usual = Math.max(1, Math.sqrt(median(few) * k)), sd = this.sd = new Float32Array(V.length); for (let i = 0; i < V.length; i++) sd[i] = Math.max(usual, Math.sqrt(V[i] * k));
    const e = this.ended, back = { x: -e.x, y: -e.y, turn: -e.turn, nearX: -e.nearX, nearY: -e.nearY }; if (S.reach(back) > STILL) for (const f of ['mean', 'sd'] as const) { const o = new Float32Array(V.length); S.put(this[f]!, back, o); this[f] = o; } S.learn(this.mean, this.sd!, 2.5 * usual); this.pose = HELD;
  }
  /** Finds the last picture with the ball still in its place, by comparing the place with how it looked before and how it looks once empty.
   *  Club and shadows cover part of the ball just before the hit, but only an empty place stays the way it is. */
  private leaves(end: boolean): boolean {
    const K = this.kept, M = this.mean, { x, y, w, h } = this.region, R = this.s.rest, r = 0.8 * R.diameterPx, cu = R.u - x, cv = R.v - y, px: number[] = []; for (let j = Math.max(0, Math.ceil(cv - r)); j <= Math.min(h - 1, cv + r); j++) for (let i = Math.max(0, Math.ceil(cu - r)); i <= Math.min(w - 1, cu + r); i++) if (Math.hypot(i - cu, j - cv) <= r) px.push(j * w + i);
    const flat = (g: ArrayLike<number>) => { const v = px.map(k => g[k]), m = v.reduce((a, b) => a + b, 0) / v.length; return v.map(q => q - m); }, size = (v: number[]) => v.reduce((a, b) => a + b * b, 0), full = flat(M), n = K.length; if (size(full) < px.length * (2.5 * this.usual) ** 2) return true; // the ball hardly stands out: keep the rough time and its doubt
    const after = end ? 1 : 4; if (n < after + 1) return false; const last = K.slice(-Math.min(3, after)).map(k => flat(k.g)), bare = full.map((_, i) => last.reduce((t, v) => t + v[i], 0) / last.length), way = full.map((q, i) => q - bare[i]), D = size(way); if (D < 0.4 * size(full)) return false; // still there
    let i = n - 1; while (i >= 0 && flat(K[i].g).reduce((t, q, j) => t + (q - bare[j]) * way[j], 0) < 0.35 * D) i--; if (n - 1 - i < after) return false;
    const t0 = (i < 0 ? K[0].t - this.step : K[i].t) + 0.7 * this.step; this.slop = 1.7 * this.step; this.sure = true; if (t0 !== this.t0) { this.t0 = t0; for (const k of K) k.spots = null; } return true;
  }
  finish(): SeenBall[] {
    this.why = 'the ball could not be followed after the hit';
    if (!this.track && this.kept.length >= 6 && this.leaves(true) && this.lock()) this.replay(); this.stop();
    let end = this.tried.length; const good = () => this.tried.slice(Math.max(0, end - 8), end).filter(x => x.hit).length; while (end > 0 && (!this.tried[end - 1].hit || good() < Math.min(4, end / 2))) end--; // the last faint spots only count while most frames agree
    const until = end ? this.tried[end - 1].t : -Infinity, S = this.seen.filter(p => p.t <= until); if (S.length < Math.max(this.sure ? 5 : 10, end / 2)) return []; // at least half the pictures, and more when the ball was not seen to leave its place
    // A fitting size is the best proof that it is a ball and not the club or an arm. A ball half melted into the sky never has one: then it must be there in 4 of 5 pictures.
    const at = this.place(this.track!, S.at(-1)!.t - this.t0 + 0.03); if (S.length < 0.8 * end && S.filter(p => at(p.t).d > 4.5).length >= 5 && !S.some(p => p.diameterPx)) { this.why = 'something was followed after the hit, but its size never fitted a golf ball and it was missing in many pictures'; return []; }
    this.why = null; return S;
  }
  /** Overall change of brightness (cloud, auto exposure) since the empty picture was learned. */
  private drift(g: Float32Array | Uint8Array) { const d: number[] = []; for (let i = 13; i < g.length; i += Math.max(1, Math.floor(g.length / 700))) d.push(g[i] - this.mean[i]); return median(d); }
  private spots(t: number, g: Float32Array | Uint8Array): Spot[] {
    const { x, y, w, h } = this.region, sd = this.sd!, lift = this.drift(g), a = Math.max(0.001, t - this.t0 - this.slop), z = t - this.t0 + this.slop; if (z < 0.002) return []; const B = this.reach(a, z), x0 = Math.max(0, Math.floor(B.x0 - x)), x1 = Math.min(w, Math.ceil(B.x1 - x)), y0 = Math.max(0, Math.floor(B.y0 - y)), y1 = Math.min(h, Math.ceil(B.y1 - y)), W = x1 - x0, H = y1 - y0; if (W < 12 || H < 12) return [];
    const I = new Float64Array((W + 1) * (H + 1)); for (let j = 0; j < H; j++) { let row = 0; for (let i = 0; i < W; i++) { const k = (j + y0) * w + i + x0; row += Math.max(-7, Math.min(7, (g[k] - this.mean[k] - lift) / sd[k])); I[(j + 1) * (W + 1) + i + 1] = I[j * (W + 1) + i + 1] + row; } }
    const sum = (a: number, b: number, c: number, d: number) => I[d * (W + 1) + c] - I[b * (W + 1) + c] - I[d * (W + 1) + a] + I[b * (W + 1) + a], near = this.cam.D + 22 * a, far = this.cam.D + 92 * z, out: Spot[] = [], F = this.cam.f * 0.04267;
    for (const dep of far / near > 1.8 ? [near * 1.15, Math.sqrt(near * far), far * 0.87] : [Math.sqrt(near * far)]) { // the ball's size gives the distance away, within the speeds a ball can have
      const d = Math.max(2, F / dep), r = Math.max(1, Math.round(d / 2 - 0.5)), R = 2 * r + 2, m = (2 * r + 1) ** 2, M = (2 * R + 1) ** 2 - m, cell = Math.max(4, Math.round(1.5 * d)), best = new Map<number, Spot>(), st = Math.max(1, Math.floor(r / 2));
      for (let j = R; j < H - R; j += st) for (let i = R; i < W - R; i += st) { const c = sum(i - r, j - r, i + r + 1, j + r + 1), e = (sum(i - R, j - R, i + R + 1, j + R + 1) - c) / M, snr = Math.abs(c - m * e) / Math.sqrt(m * (1 + m / M)); if (snr < 5) continue; const key = Math.floor(j / cell) * 4096 + Math.floor(i / cell), b = best.get(key); if (!b || snr > b.snr) best.set(key, { u: i + x0 + x, v: j + y0 + y, d, snr: snr / Math.sqrt(m) * Math.sqrt(Math.min(m, 40)) }); }
      out.push(...best.values());
    }
    out.sort((a, b) => b.snr - a.snr); const usual = this.place([50, 0.3, this.q[2], 0, this.spin, 0], z + this.step), m0 = usual((a + z) / 2 + this.t0), m1 = usual((a + z) / 2 + this.t0 + this.step); for (const p of out.slice(0, 40)) this.centre(p, g, lift, m1.u - m0.u, m1.v - m0.v); const top: Spot[] = []; for (const p of out) if (Math.hypot(p.u - this.s.rest.u, p.v - this.s.rest.v) > 1.2 * this.s.rest.diameterPx && top.every(q => Math.hypot(q.u - p.u, q.v - p.v) > p.d)) { top.push(p); if (top.length >= 24) break; } return top;
  }
  /** Slides a rough spot onto the middle of whatever is new there. */
  private centre(p: Spot, g: Float32Array | Uint8Array, lift: number, mx: number, my: number) { // mx, my: how far a usual ball goes in one frame, the longest streak it can draw
    const { x, y, w, h } = this.region; let a = p.u - x, b = p.v - y; const sg = Math.sign(g[Math.round(b) * w + Math.round(a)] - this.mean[Math.round(b) * w + Math.round(a)] - lift) || 1, r = 0.8 * p.d + 1, L = Math.hypot(mx, my) || 1, ex = mx / L, ey = my / L, half = L / 2, R = r + half;
    for (let n = 0; n < 4; n++) { let s = 0, sx = 0, sy = 0, top = 0; const P: number[][] = []; for (let j = Math.max(0, Math.ceil(b - R)); j <= Math.min(h - 1, b + R); j++) for (let i = Math.max(0, Math.ceil(a - R)); i <= Math.min(w - 1, a + R); i++) { const s = Math.max(-half, Math.min(half, (i - a) * ex + (j - b) * ey)); if (Math.hypot(i - a - s * ex, j - b - s * ey) > r) continue; const k = j * w + i, e = sg * (g[k] - this.mean[k] - lift); top = Math.max(top, e); P.push([i, j, e]); } for (const [i, j, e] of P) if (e > 0.35 * top) { s += e; sx += e * i; sy += e * j; } if (!(s > 0)) return; a = sx / s; b = sy / s; }
    p.u = a + x; p.v = b + y;
  }
  private place(b: number[], until: number) { const at = flightPath([b[0], b[1], b[2], 0, b[4], b[5], 1.2, 0, 0], Math.max(0.01, until)); return (t: number) => { const p = at(t - this.t0 - b[3] / 100), m = project(this.cam, p); return { u: m.u, v: m.v, d: ballSizePx(this.cam, p) }; }; }
  /** Quick fit of the flight alone, with the phone taken as it is, for saying where to look next. */
  private quick(b: number[], P: { t: number; u: number; v: number; sdPx?: number }[], rounds: number) {
    const use = P.length > 36 ? P.filter((_, i) => i % Math.ceil(P.length / 36) === 0 || i > P.length - 8) : P, T = Math.max(...P.map(p => p.t)) - this.t0 + 0.03;
    const s = leastSquares(x => { if (x[0] < 8 || x[0] > 120 || Math.abs(x[2]) > 1) return [NaN]; const at = this.place(x, T), r: number[] = []; for (const p of use) { const m = at(p.t), e = p.sdPx ?? 0.7; for (const d of [(m.u - p.u) / e, (m.v - p.v) / e]) r.push(Math.sign(d) * 2.5 * Math.sqrt(Math.log(1 + (d / 2.5) ** 2))); } r.push((x[0] - 55) / 40, (x[3] / 100) / (this.slop / 2), (x[4] - this.spin) / 0.4, x[5] / 0.25); return r; }, b, [1e-3, 1e-6, 1e-6, 1e-5, 1e-4, 1e-4], { rounds }); return isFinite(s.cost) ? s.q : null;
  }
  /** Shortcut for the first tenth of a second: usual drag and lift, no wind. Within a few centimetres of the full flight, and far quicker. */
  private soon(b: number[]) { const [v, la, st] = b, cl = Math.cos(la), sl = Math.sin(la), cs = Math.cos(st), ss = Math.sin(st), up = 0.0032 * v * v; return (h: number): Vec3 => { const s = v * h * (1 - 0.00235 * v * h), n = up * h * h / 2, x = s * cl - n * sl; return [x * cs, s * sl + n * cl - 4.905 * h * h, x * ss]; }; }
  private lock(): boolean {
    for (const k of this.kept) k.spots ??= this.spots(k.t, k.g);
    const K = this.kept as { t: number; g: Uint8Array; spots: Spot[] }[], late = K.slice(-6).filter(k => k.spots.length).slice(-4), tol = (d: number) => 3 + 0.15 * d; let best = { score: 0, b: [] as number[] };
    const score = (b: number[], wide: (d: number) => number, quick = false) => { const p = this.soon(b), at = quick ? (t: number) => { const x = p(t - this.t0 - b[3] / 100), m = project(this.cam, x); return { u: m.u, v: m.v, d: ballSizePx(this.cam, x) }; } : this.place(b, K.at(-1)!.t - this.t0 + 0.02), hit: { t: number; u: number; v: number; miss: number }[] = []; let s = 0; for (const k of K) { if (k.t - this.t0 - b[3] / 100 < 0.003) continue; const m = at(k.t); let e = 1, q: Spot | null = null; for (const p of k.spots) { const x = Math.hypot(p.u - m.u, p.v - m.v) / wide(m.d); if (x < e && p.d < 2.2 * m.d + 1 && m.d < 2.2 * p.d + 1) { e = x; q = p; } } if (q) { s += 1 - e * e; hit.push({ t: k.t, u: q.u, v: q.v, miss: e * wide(m.d) }); } } return { s, hit }; };
    for (const k of late) for (const p of k.spots) for (let e = -1.5; e <= 1.5; e++) for (let v = 24; v < 90; v *= 1.22) {
      const T = k.t - this.t0 - e * this.step; if (T < 0.008) continue; let la = 0.2, st = this.q[2]; const J = (a: number, b: number) => { const m = project(this.cam, this.soon([v, a, b])(T)); return [m.u - p.u, m.v - p.v]; };
      for (let n = 0; n < 3; n++) { const z = J(la, st), a = J(la + 1e-3, st), c = J(la, st + 1e-3), A = (a[0] - z[0]) * 1e3, B = (c[0] - z[0]) * 1e3, C = (a[1] - z[1]) * 1e3, D = (c[1] - z[1]) * 1e3, g = A * D - B * C; la = Math.min(1.1, Math.max(-0.2, la - (D * z[0] - B * z[1]) / g)); st = Math.min(0.6, Math.max(-0.6, st - (A * z[1] - C * z[0]) / g)); }
      const b = [v, la, st, 100 * e * this.step, this.spin, 0], s = score(b, tol, true).s; if (s > best.score) best = { score: s, b };
    }
    if (best.score < 3) return false; let b = best.b, H = score(b, tol).hit; for (let n = 0; n < 3; n++) { const f = this.quick(b, H, 8); if (!f) return false; b = f; H = score(b, () => 3).hit; if (H.length < 5) return false; }
    if (Math.abs(b[3] / 100) > this.slop + 0.7 * this.step) return false; const span = K.filter(k => k.t >= Math.min(H[0].t, this.t0 + b[3] / 100 + 3.5 * this.step) && k.t <= H.at(-1)!.t).length; if (H.length < 6 || H.length < 0.6 * span || median(H.map(x => x.miss)) > 1.3) return false; this.track = b; return true;
  }
  /** Looks for the ball close to where it must be, then measures it to a fraction of a pixel. */
  private follow(t: number, raw: Float32Array | Uint8Array, steady: number, moved: boolean) {
    const T = this.track!, h = t - this.t0 - T[3] / 100; if (h < Math.max(0.0025, this.open / 2)) return; const at = this.place(T, h + 0.02), m = at(t), v = at(t + 0.002), { x, y, w, h: hh } = this.region; if (m.u < x + 3 || m.v < y + 3 || m.u > x + w - 4 || m.v > y + hh - 4) { this.done = true; return; }
    let g = raw; if (moved) { const R = 3 * m.d + 40; this.still!.put(raw, this.pose, g = this.flat ??= new Float32Array(w * hh), Math.floor(m.u - x - R), Math.floor(m.v - y - R), Math.ceil(m.u - x + R), Math.ceil(m.v - y + R)); }
    const r = this.measure(g, m, { x: (v.u - m.u) / 0.002, y: (v.v - m.v) / 0.002 }, (this.seen.length < 8 ? 4 : 3) + 0.2 * m.d + this.slack); this.tried.push({ t, hit: !!r });
    if (r) { this.seen.push({ t, ...r, ...(isFinite(steady) && { steadyPx: Math.hypot(0.05, steady / 2, this.pace) }) }); this.slack = Math.max(0, this.slack - 0.5); } else this.slack = Math.min(4, this.slack + 0.4);
    if (r && this.seen.length >= 6 && this.seen.length >= this.next) { const f = this.quick(T, this.seen, 4); if (f) this.track = f; this.next = this.seen.length + (this.seen.length < 12 ? 1 : this.seen.length < 30 ? 3 : 6); }
    const late = this.tried.slice(-24); if (this.tried.length >= 24 && late.filter(a => a.hit).length < 7 || this.tried.length >= 8 && this.tried.slice(-8).every(a => !a.hit)) this.done = true;
  }
  private measure(g: Float32Array | Uint8Array, m: Spot | { u: number; v: number; d: number }, vel: { x: number; y: number }, gate: number, again = false): Omit<SeenBall, 't'> | null {
    const { x: X, y: Y, w, h } = this.region, sd = this.sd!, M = this.mean, d = m.d, R = Math.ceil(d / 2 + 2), G = Math.ceil(gate), cu = Math.round(m.u - X), cv = Math.round(m.v - Y), pad = R + G + 3; if (cu < pad || cv < pad || cu >= w - pad || cv >= h - pad) return null;
    // Local lift: brightness change around the ball, so a cloud or a phone brightening the picture is not taken for a ball.
    const ring: number[] = []; for (let j = -pad; j <= pad; j++) for (let i = -pad; i <= pad; i++) if (Math.max(Math.abs(i), Math.abs(j)) > pad - 3) ring.push(g[(cv + j) * w + cu + i] - M[(cv + j) * w + cu + i]); const lift = median(ring), D = (k: number) => g[k] - M[k] - lift;
    const K: [number, number, number][] = []; for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const c = phi((d / 2 - Math.hypot(i, j)) / 0.8); if (c > 0.05) K.push([i, j, c]); }
    let top = { s: 0, i: 0, j: 0 }; for (let j = -G; j <= G; j++) for (let i = -G; i <= G; i++) { if (Math.hypot(i, j) > gate + 0.7) continue; let a = 0, b = 0; for (const [p, q, c] of K) { const k = (cv + j + q) * w + cu + i + p, e = c / (sd[k] * sd[k]); a += D(k) * e; b += c * e; } const s = Math.abs(a) / Math.sqrt(b); if (s > top.s) top = { s, i, j }; }
    if (top.s < 4.5) return null; if (top.s > 9 && Math.hypot(top.i, top.j) > gate - 1.5 && !again) return this.measure(g, m, vel, 1.8 * gate, true); // clearly something there, but half outside the search
    // Picture of a ball in front of the known background: where, how wide, how bright, and how far it moved while the shutter was open.
    const pace = Math.hypot(vel.x, vel.y), ex = pace ? vel.x / pace : 0, ey = pace ? vel.y / pace : 0, len0 = pace * (this.open || 0.4 * this.step), lenSd = 0.4 + pace * (this.openSd || 0.35 * this.step) + (this.seen.length < 12 ? 0.15 * len0 : 0), most = Math.min(pace * this.step * 1.3, len0 + 2.5 * lenSd), // the pace itself is still a guess at first
      big = d > 4.5, fx = cu + top.i, fy = cv + top.j, reach = Math.ceil(d / 2 + 3 + most / 2), px: number[] = []; for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { const a = fx + i, b = fy + j; if (a > 0 && b > 0 && a < w && b < h && Math.abs(i * ey - j * ex) < d / 2 + 3 && (!pace || Math.abs(i * ex + j * ey) <= d / 2 + 3 + most / 2)) px.push(b * w + a); }
    const streak = most > 1.5, bright = (q: number[]) => { const len = streak ? Math.abs(q[3]) : 0, n = Math.min(9, 1 + Math.ceil(2.5 * len / d)), dia = big ? q[4] : d; return (k: number) => { const a = k % w - q[0], b = (k - k % w) / w - q[1]; let c = 0; for (let e = 0; e < n; e++) { const s = n > 1 ? (e / (n - 1) - 0.5) * len * (n - 1) / n : 0; c += phi((dia / 2 - Math.hypot(a - s * ex, b - s * ey)) / 0.8); } return [c / n, big ? (q[5] * a + q[6] * b) / (dia + len) : 0]; }; }; // second number: one side of the ball can be darker than the other
    const k0 = fy * w + fx, q0 = [fx, fy, g[k0], streak ? len0 : 0, d, 0, 0], res = (q: number[]) => { if (big && (q[4] < 0.5 * d || q[4] > 1.7 * d) || Math.abs(q[3]) > 1.2 * most + 4) return [NaN]; const c = bright(q), r: number[] = []; for (const k of px) { const [a, e] = c(k); r.push((D(k) - a * (q[2] + e - M[k] - lift)) / Math.hypot(sd[k], 0.05 * Math.abs(q[2] - M[k]))); } r.push(streak ? (Math.abs(q[3]) - len0) / lenSd : q[3], (q[4] - d) / (0.25 * d), q[5] / 40, q[6] / 40); return r; };
    const f = leastSquares(res, q0, [0.02, 0.02, 0.2, 0.05, 0.02, 0.2, 0.2], { rounds: 7 }), u = f.q[0] + X, v = f.q[1] + Y; if (!isFinite(f.cost) || Math.hypot(u - m.u, v - m.v) > gate + 1) return null;
    const rough = Math.max(1, Math.sqrt(f.cost / px.length)), sdp = Math.hypot(0.12, rough * Math.sqrt(Math.max(f.cov[0][0], f.cov[1][1])), streak ? 0.04 * Math.abs(f.q[3]) : 0); if (sdp > 1.6 || rough > 4) return null;
    // One side of a white ball can melt into bright sky or sunlit grass. What is left looks too small and its middle sits off to one side.
    // The flight so far (which never uses size) says how big it must be: when it is short of that, the size is dropped and the spot trusted less.
    const sdD = Math.hypot(0.2, 0.03 * f.q[4], rough * Math.sqrt(f.cov[4][4])), short = big ? Math.abs(f.q[4] - d) : 0, whole = short < 2 * sdD; if (big) this.lost += 0.4 * ((whole ? 0 : short / d) - this.lost);
    if (streak && pace * this.step > 3) { this.blur.push(Math.abs(f.q[3]) / pace); if (this.blur.length > 3) { this.open = median(this.blur); this.openSd = Math.max(0.06 * this.step, 1.48 * median(this.blur.map(x => Math.abs(x - this.open)))); } }
    return { u, v, sdPx: Math.hypot(sdp, whole ? 0 : 1.2 * short, 1.2 * this.lost * d), ...(big && whole && { diameterPx: f.q[4], diameterSdPx: sdD }) };
  }
}
