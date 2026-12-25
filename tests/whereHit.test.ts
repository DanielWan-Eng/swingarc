import { expect, test } from 'vitest';
import { likelyHits } from '../engine/launch/whereHit';
const bump = (n: number, at: [number, number, number][]) => Array.from({ length: n }, (_, i) => 1 + at.reduce((s, [c, h, w]) => s + h * Math.exp(-(((i - c) / w) ** 2)), 0));
test('the fastest moment comes first, and a practice swing is kept as the next guess', () => { const h = likelyHits(bump(600, [[150, 8, 9], [430, 10, 9]]), 240); expect(Math.abs(h[0] - 430)).toBeLessThan(3); expect(Math.abs(h[1] - 150)).toBeLessThan(3); });
test('one odd picture, such as a dropped frame or a cut, does not win', () => { const e = bump(400, [[250, 10, 9]]); e[60] = 60; expect(Math.abs(likelyHits(e, 240)[0] - 250)).toBeLessThan(3); });
test('at most three guesses, and none for a video in which nothing moves', () => { expect(likelyHits(bump(900, [[100, 5, 9], [300, 6, 9], [500, 7, 9], [700, 8, 9]]), 240)).toHaveLength(3); expect(likelyHits(new Array(300).fill(0), 240)).toEqual([]); });
import { hitFromMarks } from '../engine/launch/whereHit';
// A club going round: slow from the ball up to the top, then fast down through the ball and up again.
const swing = (t: number) => { const a = t < 0.9 ? Math.PI * 1.2 * Math.sin(Math.PI / 2 * t / 0.9) ** 2 : Math.PI * 1.2 * Math.cos(Math.PI / 2 * Math.min(2, (t - 0.9) / 0.25)); return { x: 500 - 300 * Math.sin(a), y: 500 + 300 * Math.cos(a) }; };
test.each([0, 0.3, 0.6])('the hit is where the club is lowest at speed, wherever the first mark is (from %s s)', from => { const T = Array.from({ length: 330 }, (_, i) => i / 240); expect(Math.abs(hitFromMarks(T, t => t < from ? null : swing(t))! - 1.15)).toBeLessThan(0.012); });
test('no hit without a fast pass', () => expect(hitFromMarks([0, 0.1, 0.2], () => null)).toBeNull());
