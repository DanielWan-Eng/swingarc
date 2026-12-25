import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { findLaunch } from '../engine/launch/findLaunch';
import { makeShot, randomShot } from './bench';
// Resting place checked by the centre of brightness in frames 208, 212 and 213.
// A real indoor shot: 240 fps phone slow motion, dim room, shared at 1024 x 576. Floor and net only, frames 203 to 220. The ball is a faint streak.
const W = 570, H = 215, N = 18, X = 390, Y = 345, F0 = 203, FILE = new URL('./data/indoor-streaks.bin.gz', import.meta.url), have = existsSync(FILE) /* the owner's own clip stays private, so it is not in the public copy */, z = have ? gunzipSync(readFileSync(FILE)) : new Uint8Array(N * W * H);
const real = Array.from({ length: N }, () => new Float32Array(W * H)); for (let k = 0; k < W * H; k++) { let v = 0; for (let f = 0; f < N; f++) { v = (v + z[f * W * H + k]) & 255; real[f][k] = v; } }
describe('finding a ball that is only a streak', () => {
  test.skipIf(!have)('real dim indoor clip: resting ball, moment it left, and the streaks after it', () => {
    const r = findLaunch(real, W, H)!; expect(r).not.toBeNull();
    expect(Math.hypot(r.rest.x + X - 452.9, r.rest.y + Y - 524.4)).toBeLessThan(2); expect(r.lastAtRest + F0).toBe(213);
    for (const [f, x, y] of [[215, 548, 487], [216, 611, 462], [217, 681, 438], [218, 758, 413]]) { const s = r.streaks.find(q => q.i + F0 === f)!; expect(s, `frame ${f}`).toBeTruthy(); expect(Math.hypot(s.x + X - x, s.y + Y - y), `frame ${f}`).toBeLessThan(12) /* the streaks are 50 to 70 px long; their exact ends are measured later */; }
  });
  test.skipIf(!have)('the same frames with the ball never hit give nothing', () => expect(findLaunch(real.slice(0, 11), W, H)).toBeNull());
  test('made-up shots of every kind: finds nearly all, and never follows the wrong thing', () => {
    let found = 0, wrong = 0; const n = 12, bad: string[] = [];
    for (let seed = 5000; seed < 5000 + n; seed++) {
      const s = makeShot(randomShot(seed, { fps: 240, camera: { view: 'face_on' } })), a = Math.max(0, s.impactFrame - 9), b = Math.min(s.times.length - 1, s.impactFrame + 8), crop = s.crop({ ball: true, from: s.impactFrame - 2, to: b, pad: 60 }), fr = []; for (let i = a; i <= b; i++) fr.push(s.grey(i, { crop }));
      const r = findLaunch(fr, crop.w, crop.h); if (!r) { bad.push(`${seed} missed`); continue; } found++;
      const off = r.streaks.map(q => { const t = s.truth.frames[q.i + a].ball; return Math.hypot(q.x + crop.x - t.u, q.y + crop.y - t.v) / s.truth.rest.d; }); if (!(Math.max(...off) < 1.5)) { wrong++; bad.push(`${seed} wrong ${off.map(v => v.toFixed(1))}`); }
    }
    expect(wrong, bad.join('; ')).toBe(0); expect(found, bad.join('; ')).toBeGreaterThanOrEqual(n - 2);
  }, 90000);
});

describe('specks of noise', () => {
  test('a faint line of specks from the ball does not beat the ball itself', () => {
    const w = 700, h = 220, disc = (o: Float32Array, x: number, y: number, r: number, v: number) => { for (let b = Math.floor(y - r); b <= y + r; b++) for (let a = Math.floor(x - r); a <= x + r; a++) if (a >= 0 && b >= 0 && a < w && b < h && Math.hypot(a - x, b - y) <= r) o[b * w + a] = v; };
    const F = Array.from({ length: 18 }, (_, i) => { const o = new Float32Array(w * h).fill(110), n = i - 9; if (n <= 0) disc(o, 60, 170, 7, 235); else { if (n < 6) disc(o, 60 + 90 * n, 170 - 20 * n, 7, 200); if (n < 4) disc(o, 60 + 200 * n, 170 - 45 * n, 3, 117); } return o; });
    const r = findLaunch(F, w, h)!; expect(r).not.toBeNull(); expect(r.step.x).toBeGreaterThan(85); expect(r.step.x).toBeLessThan(95);
  });
  test('specks alone, with no ball in flight, are not a flight', () => {
    const w = 700, h = 220, F = Array.from({ length: 18 }, (_, i) => { const o = new Float32Array(w * h).fill(110), n = i - 9, put = (x: number, y: number, r: number, v: number) => { for (let b = y - r; b <= y + r; b++) for (let a = x - r; a <= x + r; a++) if (Math.hypot(a - x, b - y) <= r) o[b * w + a] = v; }; if (n <= 0) put(60, 170, 7, 235); else if (n < 4) put(60 + 200 * n, 170 - 45 * n, 3, 117); return o; });
    expect(findLaunch(F, w, h)).toBeNull();
  });
});
