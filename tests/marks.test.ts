import { expect, test } from 'vitest';
import { marksAround } from '../web/lib/marks';
const T = Array.from({ length: 600 }, (_, i) => i / 240);
test('asks for about a dozen pictures, closest together where the club is fastest', () => { const p = marksAround(T, 1.5).map(i => T[i] - 1.5); expect(p.length).toBeGreaterThanOrEqual(11); expect(p.length).toBeLessThanOrEqual(15); expect(p.filter(d => d > -0.12 && d < 0).length).toBeGreaterThanOrEqual(4); expect(Math.max(...p)).toBeGreaterThan(0.1); expect(Math.min(...p)).toBeLessThan(-0.6); });
test('never the same picture twice, never outside the clip, in order', () => { for (const hit of [0.05, 0.4, 2.45]) { const p = marksAround(T, hit); expect(new Set(p).size).toBe(p.length); expect(p.every((x, i) => x >= 0 && x < T.length && (!i || x > p[i - 1]))).toBe(true); } expect(new Set(marksAround(Array.from({ length: 60 }, (_, i) => i / 30), 1)).size).toBeGreaterThan(6); });
