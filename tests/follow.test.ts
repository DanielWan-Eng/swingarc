import { expect, test } from 'vitest';
import { ClubFollower, betweenTaps } from '../engine/club/follow';
import { buildClubPath } from '../engine/club/path';
import { pose, T_IMPACT } from './swingModel';
import { rng } from './synth';
// A dark clubhead and thin shaft over textured grass at 640 x 360, 240 fps, whole swing.
const W = 640, H = 360, S = 350 / 3, px = (p: { x: number; y: number }) => ({ x: 333 + p.x * S, y: 287 - p.y * S }), g = rng(3);
const bg = new Float32Array(W * H).map((_, i) => 105 + 14 * Math.sin(i * 0.37) * Math.sin(i * 0.0021) + 5 * g.n());
function frame(t: number, club = true) {
  const a = bg.slice(); if (club) for (let k = -2; k <= 2; k++) {
    const p = pose(t + k * 1e-4), h = px(p.head), q = px(p.hands), L = Math.hypot(h.x - q.x, h.y - q.y);
    const put = (x: number, y: number, v: number) => { const o = Math.round(y) * W + Math.round(x); if (x > 0 && y > 0 && x < W - 1 && y < H - 1) a[o] += (v - a[o]) * 0.3; };
    for (let s = 0; s < L; s++) put(q.x + (h.x - q.x) * s / L, q.y + (h.y - q.y) * s / L, 210);
    for (let y = -6; y <= 6; y++) for (let x = -5; x <= 5; x++) if ((x / 4.5) ** 2 + (y / 6.5) ** 2 < 1) put(h.x + x, h.y + y, 22);
  }
  for (let i = 0; i < a.length; i++) a[i] += 2.5 * g.n(); return a;
}
const times = Array.from({ length: 560 }, (_, i) => i / 240), taps = [-0.93, -0.72, -0.6, -0.48, -0.31, -0.16, -0.11, -0.07, -0.04, -0.015, 0.02, 0.06, 0.12, 0.25, 0.5].map(d => { const t = times.reduce((a, b) => Math.abs(b - T_IMPACT - d) < Math.abs(a - T_IMPACT - d) ? b : a), h = px(pose(t).head); return { t, x: h.x + 2.3 * g.n(), y: h.y + 2.3 * g.n() }; });
const run = (club: boolean) => { const f = new ClubFollower(W, H, times, taps); times.forEach((t, i) => f.push(i, frame(t, club))); return f.finish(); };
test('follows the clubhead through the whole swing from 15 rough taps', () => {
  const path = buildClubPath(times, run(true), { guess: betweenTaps(taps), tolerancePx: 5 }), err = path.map(p => p.x === null ? null : Math.hypot(p.x - px(pose(p.t).head).x, p.y! - px(pose(p.t).head).y));
  const det = err.filter((e, i) => e !== null && path[i].source === 'detected').map(e => e!).sort((a, b) => a - b), any = err.filter(e => e !== null).map(e => e!);
  const down = path.filter(p => p.t > T_IMPACT - 0.27 && p.t < T_IMPACT && (h => h.y > 7 && h.x > 7)(px(pose(p.t).head)));
  console.log('detected', det.length, 'median', det[det.length >> 1].toFixed(2), 'p95', det[Math.floor(det.length * 0.95)].toFixed(2), 'worst any', Math.max(...any).toFixed(1), 'found in downswing', (100 * down.filter(p => p.source === 'detected').length / down.length).toFixed(0) + '%');
  expect(det[det.length >> 1]).toBeLessThan(3.3); expect(det[Math.floor(det.length * 0.95)]).toBeLessThan(6); expect(Math.max(...any)).toBeLessThan(35); // px at 640 wide; 3.3 = 10 px in 1080p
  expect(down.filter(p => p.source === 'detected').length / down.length).toBeGreaterThan(0.9);
});
test('when the club cannot be seen, nothing is called detected', () => {
  const path = buildClubPath(times, run(false), { guess: betweenTaps(taps), tolerancePx: 5 }); expect(path.filter(p => p.source === 'detected').length).toBe(0); expect(path.some(p => p.source === 'filled')).toBe(true);
});
