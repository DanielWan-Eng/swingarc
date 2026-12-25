import fs from 'node:fs';
import { expect, test } from 'vitest';
import { measureCircle } from '../engine/calibrate/circle';
// 100 x 100 px around a real teed ball, averaged from 18 frames of a compressed phone video. The shaded underside of the
// ball is as dark as the grass, so there is no edge to see there. Read off row by row at half brightness, away from our own
// code, the ball is 32.3 px wide, give or take 0.5.
test.skipIf(!fs.existsSync('tests/data/teeball-100.bin'))('real teed ball whose underside blends into the grass: right size from any sensible start', () => {
  const g = Float32Array.from(fs.readFileSync('tests/data/teeball-100.bin'));
  const c = [13, 14.5, 16, 17.5, 19].map(r => measureCircle(g, 100, 100, { x: 50, y: 50, r }));
  console.log('real ball', c.map(q => q && `${(2 * q.r).toFixed(2)} at ${q.x.toFixed(2)},${q.y.toFixed(2)} rms ${q.rmsPx.toFixed(2)} n ${q.edges}`).join(' | '));
  for (const q of c) { expect(q).not.toBeNull(); expect(Math.abs(2 * q!.r / 32.3 - 1)).toBeLessThan(0.02); expect(Math.abs(q!.x - 51.1)).toBeLessThan(0.7); }
});
