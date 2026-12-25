import { expect, test } from 'vitest';
import { findRestingBall } from '../engine/ball/rest';
import { rng } from './synth';
const W = 420, H = 220;
function frame(o: { ball?: [number, number]; club?: [number, number]; decoy?: boolean; seed: number }) {
  const g = rng(o.seed), a = new Float32Array(W * H); const disc = (cx: number, cy: number, R: number, v: number) => { for (let y = Math.max(0, Math.floor(cy - R - 1)); y <= Math.min(H - 1, cy + R + 1); y++) for (let x = Math.max(0, Math.floor(cx - R - 1)); x <= Math.min(W - 1, cx + R + 1); x++) { const c = Math.max(0, Math.min(1, R - Math.hypot(x - cx, y - cy) + 0.5)); a[y * W + x] += (v - a[y * W + x]) * c; } };
  for (let i = 0; i < a.length; i++) a[i] = 95 + 10 * Math.sin(i * 1.7);
  if (o.decoy) disc(60, 180, 7.4, 230); if (o.club) disc(o.club[0], o.club[1], 18, 25); if (o.ball) disc(o.ball[0], o.ball[1], 7.4, 235);
  for (let i = 0; i < a.length; i++) a[i] += 5 * g.n(); return a;
}
const avg = (f: (i: number) => Float32Array, n = 20) => { const o = new Float32Array(W * H); for (let i = 0; i < n; i++) { const a = f(i); for (let k = 0; k < o.length; k++) o[k] += a[k] / n; } return o; };
test('finds the ball that vanished, not a second ball that stayed', () => {
  const pre = avg(i => frame({ ball: [110.4, 150.7], decoy: true, seed: i })), post = avg(i => frame({ decoy: true, club: [330, 60], seed: 50 + i }));
  const r = findRestingBall(pre, post, W, H, { x: 200, y: 131 }, { x: 98, y: -21 })!;
  expect(Math.hypot(r.x - 110.4, r.y - 150.7)).toBeLessThan(1); expect(Math.abs(r.diameterPx - 14.8)).toBeLessThan(1.5);
});
test('says nothing when no ball vanished on the line of flight', () => {
  const pre = avg(i => frame({ decoy: true, seed: i })), post = avg(i => frame({ decoy: true, seed: 50 + i }));
  expect(findRestingBall(pre, post, W, H, { x: 200, y: 131 }, { x: 98, y: -21 })).toBeNull();
});
test('still found when the tracker first saw the ball several frames after the hit', () => {
  const pre = avg(i => frame({ ball: [60.4, 150.7], decoy: false, seed: i })), post = avg(i => frame({ club: [330, 60], seed: 50 + i }));
  for (const n of [2.2, 4]) { const r = findRestingBall(pre, post, W, H, { x: 60.4 + n * 70, y: 150.7 - n * 11 }, { x: 70, y: -11 })!; expect(r).not.toBeNull(); expect(Math.hypot(r.x - 60.4, r.y - 150.7)).toBeLessThan(1); }
});
