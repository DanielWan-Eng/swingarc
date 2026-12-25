// The club tracker with no hand marks, on made-up scenes where the truth is known exactly.
import { expect, test } from 'vitest';
import { trackClub } from '../engine/club/auto';
import { fitHead, pane } from '../engine/club/find/fit';
import { fitHead as outline } from '../engine/club/find/outline';
import { findBalls } from '../engine/club/find/ball';
import { linkSwing, withMarks } from '../engine/club/find/coarse';
import type { Spot } from '../engine/club/find/moving';
import { makeShot } from './bench';
const noiseFrom = (seed: number) => { let s = seed; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; };
/** A flat swing: hands on a small arc, a stiff club, a head smeared by an open shutter, a ball that goes. Patchy background, noise, lamp flicker, hand shake. */
function scene(o: { W?: number; H?: number; cx?: number; club?: number; shake?: number; flicker?: number; ball?: boolean; seed?: number; shutter?: number; swing?: boolean; /** a dark cuff a third of the way down the club, always in view */ cuff?: boolean } = {}) {
  const W = o.W ?? 640, H = o.H ?? 500, cx = o.cx ?? 320, cy = 250, fps = 240, n = 170, hit = 125, u = noiseFrom(o.seed ?? 7), club = o.club ?? 170, d = 11, tex = Float32Array.from({ length: 41 * 32 }, () => 90 + 70 * u()), phase = 0.4;
  const bg = (x: number, y: number) => { const X = Math.max(0, Math.min(38.9, (x + 20) / 18)), Y = Math.max(0, Math.min(29.9, (y + 20) / 18)), i = X | 0, j = Y | 0, a = X - i, b = Y - j, k = j * 41 + i; return (1 - b) * ((1 - a) * tex[k] + a * tex[k + 1]) + b * ((1 - a) * tex[k + 41] + a * tex[k + 42]); };
  // Angle from straight down: still, back to the top, then an ever faster swing through the ball.
  const angle = (t: number) => { const s = t - (hit + phase) / fps; if (o.swing === false) return 0; if (s >= 0) return -34 * s / (1 + 3 * s); const T = 0.2; if (s > -T) { const q = 1 + s / T; return 2.72 * (1 - q ** 4); } const r = Math.max(0, 1 - (-T - s) / 0.28); return 2.72 * r * r * (3 - 2 * r); };
  const hands = (t: number) => { const a = 0.55 * angle(t); return { x: cx - 60 * Math.sin(a) * 1, y: cy + 60 * Math.cos(a) }; }, head = (t: number) => { const a = angle(t), h = hands(t); return { x: h.x - club * Math.sin(a), y: h.y + club * Math.cos(a) }; };
  const ball = { x: head((hit + phase) / fps).x + 9, y: head((hit + phase) / fps).y + 3, d }, open = (o.shutter ?? 0.3) / fps, off = (i: number) => ({ x: (o.shake ?? 0) * Math.sin(i / 17), y: (o.shake ?? 0) * Math.cos(i / 23) });
  const frames = Array.from({ length: n }, (_, i) => {
    const t = i / fps, g = new Float32Array(W * H), s = off(i), glow = 1 + (o.flicker ?? 0) * (i & 1 ? 1 : -1), cover = new Float32Array(W * H), N = 9, ink = new Float32Array(W * H);
    for (let k = 0; k < N; k++) { const T = t + open * (k / (N - 1) - 0.5), h = head(T), p = hands(T), a = angle(T), sx = Math.cos(a), sy = Math.sin(a);
      for (let y = Math.max(0, Math.floor(h.y + s.y - 15)); y < Math.min(H, h.y + s.y + 15); y++) for (let x = Math.max(0, Math.floor(h.x + s.x - 15)); x < Math.min(W, h.x + s.x + 15); x++) { const X = x - s.x - h.x, Y = y - s.y - h.y, e = Math.hypot((X * sx + Y * sy) / 11, (-X * sy + Y * sx) / 7), c = Math.max(0, Math.min(1, (1 - e) * 8 + 0.5)); cover[y * W + x] += c / N; ink[y * W + x] += c * 25 / N; }
      if (o.cuff) { const X0 = p.x + 0.35 * (h.x - p.x) + s.x, Y0 = p.y + 0.35 * (h.y - p.y) + s.y; for (let y = Math.max(0, Math.floor(Y0 - 9)); y < Math.min(H, Y0 + 9); y++) for (let x = Math.max(0, Math.floor(X0 - 9)); x < Math.min(W, X0 + 9); x++) { const c = Math.max(0, Math.min(1, 7.5 - Math.hypot(x - X0, y - Y0))); cover[y * W + x] += c / N; ink[y * W + x] += c * 25 / N; } }
      const L = Math.hypot(h.x - p.x, h.y - p.y); for (let q = 0; q < L - 7; q += 0.7) { const x = Math.round(p.x + s.x + (h.x - p.x) * q / L), y = Math.round(p.y + s.y + (h.y - p.y) * q / L); if (x > 0 && y > 0 && x < W - 1 && y < H - 1) { cover[y * W + x] = Math.min(1, cover[y * W + x] + 0.6 / N); ink[y * W + x] += 0.6 * 30 / N; } } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x - s.x, Y = y - s.y; let v = bg(X, Y); if (o.ball !== false && i <= hit) { const c = Math.max(0, Math.min(1, d / 2 + 0.5 - Math.hypot(X - ball.x, Y - ball.y))); v = v * (1 - c) + 235 * c; } const c = Math.min(1, cover[y * W + x]); v = v * (1 - c) + Math.min(ink[y * W + x], 40); g[y * W + x] = Math.max(0, Math.min(255, v * glow + 3 * (u() + u() - 1))); }
    return { t, gray: g };
  });
  return { frames, W, H, hit, fps, ball, off, head: (i: number) => { const h = head(i / fps), s = off(i); return { x: h.x + s.x, y: h.y + s.y }; }, speed: (i: number) => { const a = head((i - 0.5) / fps), b = head((i + 0.5) / fps); return Math.hypot(b.x - a.x, b.y - a.y); } };
}
const mid = (a: number[], p = 0.5) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];
const misses = (r: ReturnType<typeof trackClub>, s: ReturnType<typeof scene>, from: number, to: number) => r.frames.slice(from, to + 1).flatMap((f, k) => f.x === null ? [] : [Math.hypot(f.x - s.head(from + k).x, f.y! - s.head(from + k).y)]);
test('a smeared two-tone head 18 px long is placed to about a pixel on a patchy background', () => {
  const W = 90, H = 70, u = noiseFrom(3), back = Float32Array.from({ length: W * H }, (_, k) => 110 + 40 * Math.sin(k % W / 9) * Math.cos(Math.floor(k / W) / 7)), at = { x: 43.3, y: 36.7 }, dir = 0.5, ux = Math.cos(dir), uy = Math.sin(dir), now = back.slice(), long = 14;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let c = 0, ink = 0; for (let k = 0; k < 40; k++) { const q = long * ((k + 0.5) / 40 - 0.5), X = x - at.x - q * ux, Y = y - at.y - q * uy, a = X * ux + Y * uy, b = Y * ux - X * uy; if ((a / 9) ** 2 + (b / 6) ** 2 < 1) { c += 1 / 40; ink += (a > 0 ? 20 : 60) / 40; } } now[y * W + x] = back[y * W + x] * (1 - c) + ink + 2 * (u() + u() - 1); }
  const f = fitHead(pane(now, Array.from({ length: 6 }, () => back.map(v => v + 2 * (u() + u() - 1))), 0, 0, W, H), { x: 47, y: 40, r: 6, half: 8, long: 14 }, ux, uy, 0, { along: 8, across: 5 }, { size: false, smear: false })!;
  expect(Math.hypot(f.x - at.x, f.y - at.y)).toBeLessThan(1.3); expect(f.share).toBeGreaterThan(0.8);
});
test('finds the resting ball and the last frame it is there', () => {
  const s = scene(), b = findBalls(s.frames.map(f => Uint8Array.from(f.gray)), s.W, s.H)[0];
  expect(Math.hypot(b.x - s.ball.x, b.y - s.ball.y)).toBeLessThan(1.5); expect(Math.abs(b.last - s.hit)).toBeLessThanOrEqual(1);
});
test('follows the clubhead with no marks at all, through flicker and hand shake', () => {
  const s = scene({ shake: 2.5, flicker: 0.06 }), r = trackClub(s.frames, s.W, s.H); expect(Math.abs(r.impactFrame! - s.hit)).toBeLessThanOrEqual(1);
  const last = misses(r, s, s.hit - 11, s.hit), down = misses(r, s, s.hit - 45, s.hit - 12); expect(last.length).toBeGreaterThanOrEqual(10); expect(mid(last)).toBeLessThan(1.2); expect(mid(last, 0.9)).toBeLessThan(3); expect(down.length).toBeGreaterThanOrEqual(30); expect(mid(down)).toBeLessThan(1);
  const v = (i: number) => { const a = r.frames[i - 4], b = r.frames[i]; return Math.hypot(b.x! - a.x!, b.y! - a.y!) / 4; }; expect(Math.abs(v(s.hit - 1) / s.speed(s.hit - 3) - 1)).toBeLessThan(0.03);
}, 60_000);
test('the streak ends are where the head was as the shutter opened and closed', () => {
  const s = scene({ shutter: 0.5 }), r = trackClub(s.frames, s.W, s.H); expect(r.shutterShare).not.toBeNull(); expect(Math.abs(r.shutterShare! - 0.5)).toBeLessThan(0.2);
  const f = r.frames[s.hit - 4], long = Math.hypot(f.ends![1].x - f.ends![0].x, f.ends![1].y - f.ends![0].y); expect(Math.abs(long - 0.5 * s.speed(s.hit - 4))).toBeLessThan(6);
}, 60_000);
test('while the head is out of the picture there is no position, only a reason, and it is picked up again', () => {
  const s = scene({ W: 400, cx: 195 }), r = trackClub(s.frames, s.W, s.H); let out = 0;
  r.frames.forEach((f, i) => { const h = s.head(i); if (h.x < -6 || h.y < -6 || h.x > s.W + 6 || h.y > s.H + 6) { out++; expect(f.x).toBeNull(); expect(f.reason).toMatch(/[a-z]{4}/); } }); expect(out).toBeGreaterThan(5);
  expect(misses(r, s, s.hit - 6, s.hit).length).toBeGreaterThanOrEqual(5); expect(mid(misses(r, s, s.hit - 6, s.hit))).toBeLessThan(1.5);
}, 60_000);
test('a head that comes into the picture only a few frames before the hit is not lost to something slower that is always in view', () => {
  const s = scene({ W: 420, cx: 170, cuff: true }), r = trackClub(s.frames, s.W, s.H), seen = misses(r, s, s.hit - 5, s.hit); expect(Math.abs(r.impactFrame! - s.hit)).toBeLessThanOrEqual(1);
  expect(seen.length).toBeGreaterThanOrEqual(2); expect(Math.max(...seen)).toBeLessThan(5); // some frames may be refused, none may be on the cuff
}, 60_000);
test('says so plainly when there is no ball or no clip to speak of', () => {
  const s = scene({ ball: false, swing: false }), r = trackClub(s.frames, s.W, s.H); expect(r.frames.every(f => f.x === null && !!f.reason)).toBe(true); expect(r.reason).toMatch(/ball/);
  expect(trackClub(s.frames.slice(0, 10), s.W, s.H).reason).toMatch(/short/); expect(trackClub([], 640, 400).frames).toEqual([]);
}, 60_000);
test('a filmed 3D swing: the last dozen frames before the hit give the speed in the picture to 3%', () => {
  const s = makeShot({ seed: 5, club: 'driver', clubMph: 105, fps: 240, shutterS: 1 / 1500, beforeS: 0.3, afterS: 0.1, camera: { view: 'face_on', distanceM: 5, longPx: 1280 }, look: { scene: 'range', light: 'cloud' } }), at = Array.from({ length: s.frameCount }, (_, i) => i);
  const r = trackClub(at.map(i => ({ t: s.times[i], gray: s.grey(i) })), s.width, s.height), I = at.slice(s.impactFrame - 11, s.impactFrame + 1).filter(i => r.frames[i].x !== null), e = I.map(i => Math.hypot(r.frames[i].x! - s.truth.frames[i].head.u, r.frames[i].y! - s.truth.frames[i].head.v));
  expect(I.length).toBeGreaterThanOrEqual(10); expect(mid(e)).toBeLessThan(4); // about 3 px off, but steadily so: the speed hardly notices
  const J = I.filter(i => i >= s.impactFrame - 9 && i < s.impactFrame), slope = (v: (i: number) => number) => { const t = J.map(i => s.times[i]), m = t.reduce((a, b) => a + b, 0) / t.length; return J.reduce((a, i, k) => a + (t[k] - m) * v(i), 0) / t.reduce((a, x) => a + (x - m) ** 2, 0); };
  const got = Math.hypot(slope(i => r.frames[i].x!), slope(i => r.frames[i].y!)), want = Math.hypot(slope(i => s.truth.frames[i].head.u), slope(i => s.truth.frames[i].head.v)); expect(Math.abs(got / want - 1)).toBeLessThan(0.03);
  expect(e.filter((x, k) => x < 2.45 * r.frames[I[k]].sd!).length / e.length).toBeGreaterThan(0.8);
}, 180_000);
test('the outline finds the middle of a head that is part shine, part shadow, and is not pulled along the shaft', () => {
  const W = 70, H = 60, u = noiseFrom(11), at = { x: 34.4, y: 28.7 }, D = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (x - at.x) / 11, b = (y - at.y) / 7, head = Math.hypot(a, b) < 1, shaft = Math.abs(x - at.x - 0.4 * (at.y - y)) < 1.2 && y < at.y; D[y * W + x] = (head ? (x < at.x + 3 ? 45 : -30) : shaft ? 40 : 0) + 2 * (u() + u() - 1); }
  const f = outline({ D, N: 1, x0: 0, y0: 0, w: W, h: H }, 37, 25, 11, 2, 0, 1, 0)!; expect(Math.hypot(f.x - at.x, f.y - at.y)).toBeLessThan(1.2);
});
test('hand marks pull a wrong path back onto the club, and only near them are other places ruled out', () => {
  const n = 90, T = Array.from({ length: n }, (_, i) => i / 240), hit = { x: 200, y: 200, d: 4, last: 70 }, S = (x: number, y: number, pop: number): Spot => ({ x, y, r: 3, pop, shaft: 0.8, dir: 0, free: 0.9 });
  const arc = (i: number, r: number) => { const a = 0.05 * (70 - i) * (1 - (70 - i) / 160); return { x: 200 - r * Math.sin(a), y: 200 - r + r * Math.cos(a) }; }, spots = T.map((_, i) => i > 70 ? [] : [S(arc(i, 120).x, arc(i, 120).y, 1.6), S(arc(i, 70).x, arc(i, 70).y, 2.6)]); // the stronger one, on the inside, is not the head
  const off = (N: { i: number; x: number; y: number }[]) => { const e = N.filter(p => p.i < 55).map(p => Math.hypot(p.x - arc(p.i, 120).x, p.y - arc(p.i, 120).y)).sort((a, b) => a - b); return e[e.length >> 1]; };
  expect(off(linkSwing(spots, T, 400, 300, hit, true).nodes)).toBeGreaterThan(10); const marks = [30, 45, 55, 64].map(i => ({ i, x: arc(i, 120).x + 1.5, y: arc(i, 120).y - 1 })); expect(off(linkSwing(withMarks(spots, marks, hit.d), T, 400, 300, hit, true).nodes)).toBeLessThan(2);
  expect(withMarks(spots, marks, hit.d)[31]).toEqual(spots[31]); expect(withMarks(T.map(() => []), marks, hit.d)[30]).toHaveLength(1);
});
test('given the moment of the hit, no position is claimed before the swing reaches it, and a ball put in the wrong place gives nothing', () => {
  const s = scene(), t = (s.hit + 0.4) / s.fps, r = trackClub(s.frames, s.W, s.H, { ball: s.ball, impactS: t }); expect(r.impactFrame).toBe(s.hit); expect(mid(misses(r, s, s.hit - 11, s.hit))).toBeLessThan(1);
  const w = trackClub(s.frames, s.W, s.H, { ball: { x: 60, y: 60, d: 11 }, impactS: t }); expect(w.frames.every(f => f.x === null && !!f.reason)).toBe(true);
}, 60_000);
test('a one-pass stream gives the same answer as a list, and every missing point says why', () => {
  const s = scene({ seed: 21 }), a = trackClub(s.frames, s.W, s.H), b = trackClub((function* () { yield* s.frames; })(), s.W, s.H); expect(b.frames.map(f => f.x)).toEqual(a.frames.map(f => f.x));
  for (const f of a.frames) { expect(f.x === null).toBe(!!f.reason); expect(f.x === null).toBe(f.sd === null); }
}, 60_000);
