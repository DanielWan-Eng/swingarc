// Faults found on real footage (vertical phone clip, club leaves the picture on both sides).
import { expect, test } from 'vitest';
import { betweenTaps } from '../engine/club/follow';
import { buildClubPath, snapToClubhead } from '../engine/club/path';
import { overlayScale, segments, smoothTrail, trailUntil, type ClubSample } from '../render/overlay';
test('a shaft running out of the picture is not taken for the clubhead', () => {
  const W = 120, H = 100, m = new Float32Array(W * H); for (let x = 60; x < W; x++) for (let y = 48; y < 51; y++) m[y * W + x] = 90;
  const o = { pivot: { x: 20, y: 50 }, radius: 26, headRadius: 6, minMotion: 16 };
  expect(snapToClubhead(m, W, H, { x: 105, y: 50 }, o)).toBeNull();
  const n = new Float32Array(W * H); for (let y = 40; y < 53; y++) for (let x = 90; x < 101; x++) n[y * W + x] = 90; expect(snapToClubhead(n, W, H, { x: 95, y: 47 }, o)).not.toBeNull();
});
test('nothing is drawn where the club was out of sight for long, unless marks are close together', () => {
  const t = Array.from({ length: 100 }, (_, i) => i / 240), none = t.map(() => null), taps = (d: number) => [0, 1, 2, 3].map(i => ({ t: i * d, x: 100 * i, y: 50 + 30 * (i % 2) }));
  expect(buildClubPath(t, none, { guess: betweenTaps(taps(0.13)) }).every(p => p.x === null)).toBe(true); expect(buildClubPath(t, none, { guess: betweenTaps(taps(0.05)) })[20].source).toBe('filled');
});
const S = (i: number, x: number, y: number, gap = false): ClubSample => ({ t: i / 240, x, y, speed: 1, phase: 'down', ...(gap && { gap }) });
test('the trail breaks at a gap instead of jumping across it', () => {
  const p = [S(0, 0, 0), S(1, 10, 0), S(30, 500, 0, true), S(31, 510, 0)]; expect(segments(p).map(s => s.length)).toEqual([2, 2]);
  expect(trailUntil(p, 15 / 240).map(q => q.x)).toEqual([0, 10]);
});
test('smoothing removes wobble, keeps the arc, and does not lag', () => {
  const arc = (i: number) => ({ x: 600 + 500 * Math.cos(i * 0.08), y: 600 + 500 * Math.sin(i * 0.08) }), w = (i: number) => [2.5, -2, 1.5, -2.5, 2][i % 5], p = Array.from({ length: 40 }, (_, i) => S(i, arc(i).x + w(i), arc(i).y - w(i + 2))), q = smoothTrail(p);
  const rms = (a: ClubSample[]) => Math.sqrt(a.reduce((s, c, i) => s + (c.x - arc(i).x) ** 2 + (c.y - arc(i).y) ** 2, 0) / a.length); expect(rms(q)).toBeLessThan(0.6 * rms(p));
  const clean = Array.from({ length: 40 }, (_, i) => S(i, arc(i).x, arc(i).y)); expect(rms(smoothTrail(clean))).toBeLessThan(0.6);
});
test('graphics are as large on a vertical video as on a wide one', () => { expect(overlayScale(1920, 1080)).toBe(1); expect(overlayScale(1080, 1920)).toBe(1); expect(overlayScale(1280, 720)).toBeCloseTo(0.667, 2); });
import { buildScene } from '../render/scene';
import { trimHooks } from '../render/overlay';
test('small hooks where the club enters or leaves the picture are dropped', () => {
  const p = [S(0, 30, -8), S(1, 34, 0), S(2, 24, 0), S(3, 12, 0), S(4, 0, 0), S(5, -12, 0), S(6, -24, 0), S(7, -36, 0), S(8, -48, 0), S(9, -44, 6)]; const q = trimHooks(p); expect(q[0].x).toBe(34); expect(q[q.length - 1].x).toBe(-48);
  const clean = p.slice(1, 9); expect(trimHooks(clean)).toHaveLength(8);
});
test('slow takeaway wobble is smoothed harder than the fast part', () => {
  const w = (i: number) => 4 * Math.sin(i * 1.1), p = Array.from({ length: 60 }, (_, i) => S(i, i * 5, 300 + w(i))), q = smoothTrail(p).slice(12, 48); expect(Math.max(...q.map(c => Math.abs(c.y - 300)))).toBeLessThan(1.3);
});
test('when the top of the swing is out of the picture, back and down change over at the gap', () => {
  const T = Array.from({ length: 120 }, (_, i) => i / 240), hit = 110 / 240, club = T.map((t, i) => i > 40 && i < 60 ? { t, x: null, y: null, source: null } : { t, x: i <= 40 ? 300 + 10 * i : 700 - 12 * (i - 60), y: 200 + (i % 2), source: 'detected' as const }), N = { value: null, reason: 'x' };
  const s = buildScene({ club, ball: [], fit: { impactTimeS: hit, predict: () => ({ u: 0, v: 0 }) }, analysis: { metrics: { clubSpeed: N, ballSpeed: N, launchAngle: N, carry: N }, calibration: null, flight: null } } as never, 1080, 1920);
  expect(s.club.filter(c => c.t <= 40 / 240).every(c => c.phase === 'back')).toBe(true); expect(s.club.filter(c => c.t >= 60 / 240).every(c => c.phase === 'down')).toBe(true);
});
