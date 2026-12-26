// After the hit the finder can jump from the clubhead to the ball. The ball flies straight; seen from the side a clubhead never does for long.
import { expect, test } from 'vitest';
import { withoutBall, withoutHands } from '../engine/club/path';
const F = 240, R = 300, cx = 640, cy = 370, noise = (i: number) => 1.5 * Math.sin(i * 12.9898) * Math.cos(i * 4.1);
/** The clubhead round the circle at about 40 m/s near the bottom, flattened as a tilted swing looks. */
const club = (flat: number, n = 70) => Array.from({ length: n }, (_, i) => { const a = -2.2 + 0.075 * i; return { x: cx + R * Math.sin(a) + noise(i), y: cy + flat * R * Math.cos(a) + noise(i + 50) }; });
test('the ball flying off is taken out, the clubhead before it stays', () => { for (const [vx, vy] of [[70, -33], [60, -8], [45, -40]]) { const c = club(1).slice(0, 29), ball = Array.from({ length: 8 }, (_, i) => ({ x: cx + 140 + vx * i + noise(i), y: cy + R - 60 + vy * i + noise(i + 9) })), all = [...c, null, null, null, ...ball], out = withoutBall(all.map((_, i) => i / F), all); expect(out.slice(0, 29)).toEqual(c); expect(out.slice(29).every(p => p === null)).toBe(true); } });
test('a clubhead followed all the way round is left alone, also in a flat-looking swing and to the left', () => { for (const flat of [1, 0.8, 0.6]) for (const way of [1, -1]) { const c = club(flat).map(p => ({ x: cx + way * (p.x - cx), y: p.y })); expect(withoutBall(c.map((_, i) => i / F), c)).toEqual(c); } });
test('a few points, or none: nothing happens', () => { expect(withoutBall([0, 1], [null, null])).toEqual([null, null]); const c = club(1).slice(0, 4); expect(withoutBall([0, 1, 2, 3], c)).toEqual(c); });
const hands = (at: (t: number) => { x: number; y: number }) => Array.from({ length: 60 }, (_, i) => ({ t: i / 60, ...at(i / 60), body: 130 }));
test('where the finder followed the hands, nothing is called the clubhead', () => {
  const h = hands(t => ({ x: 620 - 170 * t, y: 400 - 160 * t })), path = Array.from({ length: 200 }, (_, i) => { const t = i / F, q = t < 0.45; return { t, x: q ? 625 - 170 * t : 620 + 2 * i, y: q ? 408 - 160 * t : 60 + i, source: 'detected' as const }; }), out = withoutHands(path, h);
  expect(out.filter(p => p.t < 0.44).every(p => p.x === null && p.source === null)).toBe(true); expect(out.filter(p => p.t > 0.46)).toEqual(path.filter(p => p.t > 0.46));
});
test('a clubhead that passes the hands for a moment stays, and so does everything when nobody was seen', () => { const h = hands(() => ({ x: 600, y: 300 })), path = Array.from({ length: 200 }, (_, i) => ({ t: i / F, x: 200 + 12 * i, y: 300, source: 'detected' as const })); expect(withoutHands(path, h)).toEqual(path); expect(withoutHands(path, [])).toEqual(path); });
