// Faults once found in tests/bench, all fixed since. Each test states what should be true and keeps its fault from coming back.
import { expect, test } from 'vitest';
import { makeShot, randomShot, scoreShots, type Crop, type Shot } from './bench';
import { eyeFrom } from './bench/camera';
const pure = { scene: 'plain', flat: true, tone: 'linear', noise: 0, sharpen: 0, compress: 0, blurPx: 0, shadows: false, golfer: false, club: false, flicker: 0 } as const, K = Math.PI / 180;
const sd = (a: Float32Array) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
test('turning a camera on the spot does not change which side of the ball it sees', () => { // same lens place, same ball, so every ray meets the same painted spot
  const view = (seed: number, ballAt: [number, number]) => { const s = makeShot({ seed, camera: { distanceM: 2.5, portrait: true, longPx: 3840, ballAt }, look: { ...pure, flat: false, marks: 'line', tee: false, sunAz: 90, sunUp: 50 } }), c = s.crop({ ball: true, from: 0, to: 0, pad: 4 }), g = s.grey(0, { crop: c }), T = s.truth, e = eyeFrom(T.camera.p, T.camera.yawDeg * K, T.camera.pitchDeg * K, 0);
    return { T, e, dark: (p: number[]) => { const q = [e.r, e.d, e.w].map(a => a[0] * p[0] + a[1] * p[1] + a[2] * p[2]); return g[Math.round(T.cy + T.focalPx * q[1] / q[2] - c.y) * c.w + Math.round(T.cx + T.focalPx * q[0] / q[2] - c.x)] < 60; } }; };
  for (const seed of [1, 2, 3, 4]) {
    const A = view(seed, [0.5, 0.5]), near = view(seed, [0.5, 0.502]), B = view(seed, [0.4, 0.76]); let stripe = 0, off = 0, control = 0;
    for (let i = -24; i <= 24; i++) for (let j = -24; j <= 24; j++) { if (i * i + j * j > 576) continue; const p = [0, 1, 2].map(q => -A.T.camera.p[q] + 0.021335 * (i * A.e.r[q] + j * A.e.d[q]) / 30), a = A.dark(p); stripe += +a; off += +(a !== B.dark(p)); control += +(a !== near.dark(p)); }
    expect(control / stripe, `control, seed ${seed}`).toBeLessThan(0.4); expect(off / stripe, `seed ${seed}: share of the stripe that moved`).toBeLessThan(0.4);
  }
});
test('a crop near impact is the same as that part of a larger picture', () => {
  const part = (s: Shot, i: number, c: Crop, b: Crop) => { const p = s.grey(i, { crop: c }), q = s.grey(i, { crop: b }); let w = 0; for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) w = Math.max(w, Math.abs(p[y * c.w + x] - q[(y + c.y - b.y) * b.w + x + c.x - b.x])); return w; };
  for (const seed of [1238, 1309, 1333]) { const s = makeShot(randomShot(seed, { camera: { shakeDeg: 0 }, look: { noise: 0, sharpen: 0, compress: 0 } })), i = s.impactFrame, c = s.crop({ ball: true, from: i, to: i, pad: 10 }), b = { x: Math.max(0, c.x - 200), y: Math.max(0, c.y - 200), w: c.w + 300, h: c.h + 300 }; expect(part(s, i, c, b), `seed ${seed}`).toBeLessThanOrEqual(2); }
});
test('a ball said to be in the picture is drawn, also after it reaches the net', () => {
  const o = { seed: 3, clubMph: 120, afterS: 0.1, camera: { view: 'down_the_line', distanceM: 4 }, look: { ...pure, scene: 'net' } } as const, s = makeShot(o), e = makeShot({ ...o, look: { ...o.look, ball: false } }), gone: number[] = [];
  for (let i = s.impactFrame + 2; i < s.frameCount; i++) { if (!s.truth.frames[i].ball.inFrame) continue; const c = s.crop({ ball: true, from: i, to: i, pad: 4 }), a = s.grey(i, { crop: c }), b = e.grey(i, { crop: c }); if (a.every((x, j) => Math.abs(x - b[j]) < 0.5)) gone.push(i - s.impactFrame); }
  expect(gone).toEqual([]);
});
test('mains lamps flicker indoors only, not on sunlit or open-air grass', () => {
  const odd = Array.from({ length: 1000 }, (_, k) => randomShot(1000 + k).look!).filter(l => l.flicker && (l.scene !== 'net' || l.light === 'sun')); expect(odd.length).toBe(0);
});
test('top, downswing and tempo truths agree with each other', () => {
  const T = makeShot({ seed: 1 }).truth, down = T.contactS - T.topS; expect(Math.abs(down / T.downswingS - 1)).toBeLessThan(0.02); expect(Math.abs((T.topS - T.takeawayS) / down / T.tempo - 1)).toBeLessThan(0.02);
});
test('the same frame is equally noisy in grey and in colour', () => {
  const s = makeShot({ seed: 1, look: { ...pure, tone: 'gamma', noise: 4 } }), c = { x: 100, y: 100, w: 120, h: 120 }, g = s.grey(0, { crop: c }), p = s.rgba(0, { crop: c }); expect(sd(g.map((_, i) => 0.299 * p[4 * i] + 0.587 * p[4 * i + 1] + 0.114 * p[4 * i + 2])) / sd(g)).toBeGreaterThan(0.85);
});
test('a shrunk crop starts where it was asked to', () => {
  for (const k of [0, 1, 2]) { const s = makeShot({ seed: 1, look: pure, camera: { distanceM: 2.5, ballAt: [0.5, 0.5] } }), c = { x: 900 + k, y: 480, w: 120, h: 120 }, g = s.grey(0, { crop: c, scale: 1 / 3 }); let S = 0, u = 0; g.forEach((x, j) => { S += x - g[0]; u += (x - g[0]) * (j % 40); }); expect(Math.abs(c.x + (u / S + 0.5) * 3 - 0.5 - s.truth.rest.u), `crop x ${c.x}`).toBeLessThan(0.3); }
});
test('a topped ball keeps moving instead of stopping dead', () => {
  const s = makeShot({ seed: 1, club: 'iron', ballMph: 100, launchDeg: -1 }), f = s.truth.frames, i = s.impactFrame; expect(f[i + 5].ball.p[0] - f[i + 2].ball.p[0]).toBeGreaterThan(0.1);
});
test('score card: a null value is a missing answer, and one zero truth does not wipe out a relative score', () => {
  const no = scoreShots([{ metric: 'x', truth: 100, got: { value: null as unknown as number } }], '')[0]; expect.soft(no.missing).toBe(1);
  const z = scoreShots([{ metric: 'y', truth: 0, got: { value: 1 }, relative: true }, { metric: 'y', truth: 10, got: { value: 11 }, relative: true }], '')[0]; expect.soft(isFinite(z.typical)).toBe(true);
});
test('some random clips have a missing frame, as real phone files do', () => {
  let gap = 0; for (let k = 1000; k < 1060; k++) { const s = makeShot(randomShot(k)); for (let i = 1; i < s.frameCount; i++) gap = Math.max(gap, (s.times[i] - s.times[i - 1]) * s.fps); } expect(gap).toBeGreaterThan(1.8);
});
