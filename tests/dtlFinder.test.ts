import { expect, test } from 'vitest';
import { BehindBallFinder } from '../engine/dtl/ballFinder';
import { fitBehindFlight } from '../engine/dtl/flightFit';
import { look, scene, type Scene } from './dtlSim.test';
import { rng } from './synth';
export type Backdrop = 'sky' | 'trees' | 'net';
/** Pictures of a made-up shot: sky, trees or a net behind it, a golfer finishing the swing, blur, sensor noise. */
export function film(s: Scene, o: { back: Backdrop; netM?: number; region: { x: number; y: number; w: number; h: number }; fps?: number; noise?: number; before?: number; lastS?: number }) {
  const g = rng(s.seed + 5), { x: X, y: Y, w, h } = o.region, fps = o.fps ?? 240, bg = new Float32Array(w * h), grid = (n: number) => { const a = Array.from({ length: n * n }, () => g.u()); return (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), p = x - i, q = y - j, A = (i: number, j: number) => a[((i % n + n) % n) * n + ((j % n + n) % n)]; return (A(i, j) * (1 - p) + A(i + 1, j) * p) * (1 - q) + (A(i, j + 1) * (1 - p) + A(i + 1, j + 1) * p) * q; }; }, tex = grid(64), hor = s.lens.H / 2 + Math.tan(s.lens.pitch) * s.lens.f;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = i + X, y = j + Y, t = 40 * (tex(x / 23, y / 23) - 0.5) + 35 * (tex(x / 7, y / 7) - 0.5) + 25 * (tex(x / 2.6, y / 2.6) - 0.5); let v = y > hor ? 95 + 0.6 * t + (y - hor) * 0.03 : o.back === 'trees' && y > hor - 260 - 60 * tex(x / 60, 3) ? 62 + t : 178 + (hor - y) * 0.03 + 0.12 * t; if (o.back === 'net') v = (y > hor ? 95 : 70) + 0.4 * t + (((x + y) % 26 + 26) % 26 < 2 || ((x - y) % 26 + 26) % 26 < 2 ? 40 : 0); bg[j * w + i] = v; }
  const pool = Float32Array.from({ length: 1 << 18 }, () => (o.noise ?? 2.2) * g.n()), shutter = 1 / 1000 / (1 + 2 * g.u()), first = Math.floor(s.t0 * fps) - (o.before ?? 24), last = Math.ceil((s.t0 + (o.lastS ?? 0.9)) * fps), white = 225 + 15 * g.n(), rest = look(s.lens, [0, 0, 0]), glow = 2 * g.n();
  const stamp = (u: number, v: number, d: number, share: number, cover: Float32Array, box: number[]) => { const r = d / 2 + 2.5; box[0] = Math.min(box[0], u - r); box[1] = Math.max(box[1], u + r); box[2] = Math.min(box[2], v - r); box[3] = Math.max(box[3], v + r); for (let j = Math.max(0, Math.floor(v - r - Y)); j <= Math.min(h - 1, v + r - Y); j++) for (let i = Math.max(0, Math.floor(u - r - X)); i <= Math.min(w - 1, u + r - X); i++) { let c = 0; for (let a = 0; a < 4; a++) for (let e = 0; e < 4; e++) { const D = Math.hypot(i + X + (a - 1.5) / 4 - u, j + Y + (e - 1.5) / 4 - v); c += D < d / 2 ? 1 : 0; } cover[j * w + i] += share * c / 16; } };
  const frames = function* () {
    const cover = new Float32Array(w * h), soft = new Float32Array(w * h);
    for (let n = first; n <= last; n++) {
      const t = n / fps, f = new Float32Array(w * h), k0 = Math.floor(g.u() * pool.length); let k = k0; const sway = 0.5 * Math.sin(t * 9), drift = glow * Math.sin(t * 2);
      for (let i = 0; i < f.length; i++) { const e = o.back === 'trees' ? bg[i] + sway * (bg[Math.min(f.length - 1, i + 1)] - bg[i]) : bg[i]; f[i] = e + drift + pool[k = (k + 1) & (pool.length - 1)]; }
      const gx = (s.lens.pos[2] < 0 ? s.lens.W * 0.3 : s.lens.W * 0.7) + 60 * Math.sin(t * 5), arm = { x: gx + 150 * Math.cos(20 * (t - s.t0)), y: hor + 40 - 200 * Math.sin(12 * (t - s.t0)) }; // body and hands
      for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) { const x = i + X, y = j + Y; if (((x - gx) / 75) ** 2 + ((y - hor - 150) / 330) ** 2 < 1 || Math.hypot(x - arm.x, y - arm.y) < 26) f[j * w + i] = 45 + 0.15 * f[j * w + i]; }
      const at = (h: number) => { let p = s.at(h); if (o.netM && p[0] > o.netM) { const q = p; p = [o.netM + 0.05, Math.max(0, q[1] * o.netM / q[0] - 2 * (h - o.netM / 60) ** 2), q[2] * o.netM / q[0]]; } return look(s.lens, p); }, box = [1e9, -1e9, 1e9, -1e9];
      if (t < s.t0) stamp(rest.u, rest.v, rest.d, 1, cover, box); else { const K = 9; for (let q = 0; q < K; q++) { const e = t - s.t0 + shutter * ((q + 0.5) / K - 0.5); if (e < 0) stamp(rest.u, rest.v, rest.d, 1 / K, cover, box); else { const m = at(e); stamp(m.u, m.v, m.d, 1 / K, cover, box); } } }
      const x0 = Math.max(1, Math.floor(box[0] - X)), x1 = Math.min(w - 2, Math.ceil(box[1] - X)), y0 = Math.max(1, Math.floor(box[2] - Y)), y1 = Math.min(h - 2, Math.ceil(box[3] - Y));
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const c = j * w + i; soft[c] = (4 * cover[c] + 2 * (cover[c - 1] + cover[c + 1] + cover[c - w] + cover[c + w]) + cover[c - w - 1] + cover[c - w + 1] + cover[c + w - 1] + cover[c + w + 1]) / 16; }
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const c = j * w + i, side = 1 - 0.18 * (i + X - (box[0] + box[1]) / 2) / (box[1] - box[0]); f[c] = f[c] * (1 - soft[c]) + soft[c] * white * side; }
      for (let j = Math.max(0, y0 - 1); j <= Math.min(h - 1, y1 + 1); j++) cover.fill(0, j * w, (j + 1) * w);
      yield { t, gray: f };
    }
  };
  return frames();
}
export function runFilm(seed: number, back: Backdrop, o: { netM?: number; fps?: number; club?: Scene['club']; noise?: number } = {}) {
  const s = scene(seed, { club: o.club, fps: o.fps, lastS: 1, known: { height: true, tape: true } }); delete s.setup.sweep; s.setup.readout = { seconds: 0, axis: 'y', dir: 1 }; // these pictures are taken all at once
  const finder = new BehindBallFinder(s.setup, { impactS: s.t0 + 0.004 * Math.sin(seed), spinRpm: s.clubSpin }); let ms = 0;
  for (const f of film(s, { back, region: finder.region, ...o, lastS: o.netM ? 0.3 : 0.9 })) { const a = performance.now(); finder.push(f.t, f.gray); ms += performance.now() - a; if (finder.done) break; }
  const seen = finder.finish(), err = seen.map(p => { const m = look(s.lens, s.at(p.t - s.t0)); return Math.hypot(m.u - p.u, m.v - p.v); }); return { s, seen, err, ms, fit: fitBehindFlight(s.setup, seen, { spinRpm: s.clubSpin }) };
}
test.each([['sky', 'driver'], ['trees', '7-iron'], ['trees', 'driver'], ['sky', 'pitching-wedge']] as const)('follows a small receding ball against %s, %s', (back, club) => {
  const r = runFilm(31, back, { club }), far = Math.hypot(...r.s.at(r.seen.at(-1)!.t - r.s.t0)); console.log(back, club, 'frames', r.seen.length, 'far m', far.toFixed(0), 'median miss', [...r.err].sort((a, b) => a - b)[r.err.length >> 1].toFixed(2), 'speed', r.fit?.ballSpeed.value, r.s.shot.mps, 'ms', r.ms.toFixed(0));
  expect(r.seen.length).toBeGreaterThan(25); expect(r.err.filter(e => e > 4).length).toBeLessThan(0.08 * r.err.length + 1); expect(Math.abs(r.fit!.ballSpeed.value! / r.s.shot.mps - 1)).toBeLessThan(0.04);
});
test('ball into a net 3 m away: only the free flight is kept', () => {
  const r = runFilm(12, 'net', { netM: 3, club: '7-iron' }), stop = 3 / r.s.shot.mps; console.log('net', r.seen.length, r.err.map(e => e.toFixed(1)).join(' '), r.fit?.launchAngle.value, r.s.shot.launch);
  for (const p of r.seen) expect(p.t - r.s.t0).toBeLessThan(stop * 1.12 + 0.004); expect(r.seen.length).toBeGreaterThan(5);
});
test('no ball in the picture: nothing is made up', () => {
  const s = scene(9), f = new BehindBallFinder(s.setup, { impactS: s.t0, spinRpm: 2600 }), hidden = { ...s, at: () => [-50, 0, 0] as [number, number, number] }; for (const p of film(hidden, { back: 'trees', region: f.region, lastS: 0.3 })) f.push(p.t, p.gray); expect(f.finish()).toEqual([]);
});
