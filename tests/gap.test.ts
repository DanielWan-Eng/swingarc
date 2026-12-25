import { expect, test } from 'vitest';
import { buildClubPath } from '../engine/club/path';
import { pose } from './swingModel';
const t = Array.from({ length: 30 }, (_, i) => i / 240);
// Club almost still at the top, 4 px of jitter, then 7 frames where it could not be seen.
const still = () => t.map((_, i) => i >= 12 && i <= 18 ? null : { x: 1255 + (i % 2 ? 2 : -2), y: 87 + (i % 2 ? -3 : 3) });
test('a gap at the top of the swing is filled without a spike', () => { for (const p of buildClubPath(t, still())) expect(Math.hypot(p.x! - 1255, p.y! - 87)).toBeLessThan(9); });
test('one wrong point alone inside a gap is not called detected', () => {
  const f = still(); f[17] = { x: 1261, y: 37 }; const p = buildClubPath(t, f); expect(p[17].source).toBe('filled'); expect(Math.abs(p[17].y! - 87)).toBeLessThan(9);
});
test('a gap on the fast part of the arc still follows the arc', () => {
  const T = Array.from({ length: 40 }, (_, i) => 1.44 + i / 240), P = T.map(x => ({ x: pose(x).head.x * 350, y: -pose(x).head.y * 350 })), out = buildClubPath(T, P.map((p, i) => i >= 15 && i <= 20 ? null : p));
  const e = Math.max(...out.map((p, i) => Math.hypot(p.x! - P[i].x, p.y! - P[i].y))); console.log('arc gap worst px', e.toFixed(1)); expect(e).toBeLessThan(12);
});
