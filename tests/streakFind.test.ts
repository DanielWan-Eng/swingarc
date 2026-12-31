// Finding and measuring the first pictures of the ball after the hit, from whole frames.
import { describe, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { findShortFlight, repeats } from '../engine/ball/findFlight';
import { steady } from '../engine/ball/steady';
import { makeShot, randomShot } from './bench';
import { rng } from './synth';
describe('hand shake', () => {
  const W = 300, H = 160, scene = (dx: number, dy: number, g: ReturnType<typeof rng>, club = -1) => { const a = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const X = x - dx, Y = y - dy; a[y * W + x] = 110 + 25 * Math.sin(X / 5.3 + Y / 11) + 20 * Math.sin(Y / 4.1 - X / 17) + 3 * g.n(); if (club >= 0 && x > club && x < club + 70 && y > 60 && y < 110) a[y * W + x] = 15; } return a; };
  test('small drifts are measured to a few hundredths of a pixel and taken out, with the club passing through', () => {
    const g = rng(5), D = Array.from({ length: 10 }, (_, k) => [0.31 * (k - 4), -0.17 * (k - 4)]), F = D.map(([x, y], k) => scene(x, y, g, k * 25)), r = steady(F, W, H, 4);
    r.moved.forEach((m, k) => { expect(Math.hypot(m.x - D[k][0], m.y - D[k][1]), `frame ${k}`).toBeLessThan(0.06); }); const flat = scene(0, 0, rng(9)); let e = 0, n = 0; for (let y = 5; y < 50; y++) for (let x = 5; x < W - 5; x++) { e += (r.frames[9][y * W + x] - flat[y * W + x]) ** 2; n++; } expect(Math.sqrt(e / n)).toBeLessThan(5);
  });
  test('a camera on a tripod is left exactly as it was', () => { const g = rng(6), F = Array.from({ length: 8 }, (_, k) => scene(0, 0, g, k * 25)), r = steady(F, W, H, 3); r.frames.forEach((f, k) => expect(f).toBe(F[k])); });
  test('a blank wall gives no false movement', () => { const g = rng(7), F = Array.from({ length: 8 }, () => new Float32Array(W * H).map(() => 120 + 3 * g.n())), r = steady(F, W, H, 3); r.moved.forEach(m => expect(Math.hypot(m.x, m.y)).toBeLessThan(0.1)); });
});
// A real indoor shot at 240 fps: dim, lamps that flicker, ball seen only as faint streaks. Floor and net only, frames 203 to 220. No launch monitor, so this checks places, not speed.
const CLIP = new URL('./data/indoor-streaks.bin.gz', import.meta.url), have = existsSync(CLIP); // the owner's own clip stays private, so it is not in the public copy
describe.skipIf(!have)('real dim indoor clip', () => {
  const W = 570, H = 215, N = 18, X = 390, Y = 345, z = have ? gunzipSync(readFileSync(CLIP)) : new Uint8Array(N * W * H), real = Array.from({ length: N }, () => new Float32Array(W * H)); for (let k = 0; k < W * H; k++) { let v = 0; for (let f = 0; f < N; f++) { v = (v + z[f * W * H + k]) & 255; real[f][k] = v; } }
  test('flickering lamps do not hide the streaks: the flight is measured from the clear ones', () => {
    const r = findShortFlight({ frames: real.map((g, k) => ({ t: (k + 203) / 240, g })), W, H, x0: X, y0: Y, rest: { u: 452.9, v: 524.4, diameterPx: 12, diameterSdPx: 0.8 }, camera: { focalPx: 800, cx: 512, cy: 288, width: 1024, height: 576, spinRpm: 2700, readout: 'unknown', startPriorSdDeg: 8 }, maxLooks: 5 });
    expect(r.lastRest + 203).toBe(213); const hand = [[215, 548, 487], [216, 617, 459], [217, 684, 437], [218, 756, 411]].filter(([f]) => r.looks.some(l => l.frame + 203 === f)); expect(hand.length).toBeGreaterThanOrEqual(3);
    for (const [f, x, y] of hand) { const l = r.looks.find(q => q.frame + 203 === f)!; expect(Math.hypot(l.streak.mid.u - x, l.streak.mid.v - y), `frame ${f}`).toBeLessThan(10); }
    if (r.result.ok) console.log(`real indoor clip: ${(r.result.fit.speedMps / 0.44704).toFixed(0)} mph (${(r.result.fit.low / 0.44704).toFixed(0)} to ${(r.result.fit.high / 0.44704).toFixed(0)}), launch ${r.result.fit.launchDeg.toFixed(1)}, looks ${r.looks.map(l => l.frame + 203)}`); else console.log(r.result.reason);
  });
});
describe('two things leave the same spot', () => {
  // A small ball goes off fast; the bright clubhead follows, lower and slower. The ball is out of the picture's good light in most frames.
  const W = 420, H = 200, R = { u: 60, v: 170 }, D = 14, clip = (ball: boolean, faint: boolean) => Array.from({ length: 16 }, (_, k) => { const g = rng(900 + k), a = new Float32Array(W * H).map((_, i) => 90 + 8 * Math.sin(i * 0.37) + 2 * g.n()), h = k - 7.6, put = (u: number, v: number, l: number, q: number) => { for (let y = Math.max(0, Math.floor(v - 9)); y < Math.min(H, v + 9); y++) for (let x = Math.max(0, Math.floor(u - 9)); x < Math.min(W, u + 9); x++) a[y * W + x] += (l - a[y * W + x]) * q * Math.min(1, Math.max(0, D / 2 - Math.hypot(x - u, y - v) + 0.5)); };
    if (h < 0) put(R.u, R.v, 220, 1); else { put(R.u + 34 * h, R.v - 3 * h, 210, 1); if (ball) for (let s = 0; s < 40; s++) put(R.u + 62 * (h - 0.4 + 0.02 * s), R.v - 24 * (h - 0.4 + 0.02 * s), 205, faint ? 0.012 : 0.03); } return { t: 2 + k / 240, g: a }; });
  const run = (f: ReturnType<typeof clip>) => findShortFlight({ frames: f, W, H, rest: { ...R, diameterPx: D, diameterSdPx: 0.2 }, camera: { focalPx: 1400, cx: 210, cy: 100, width: W, height: H, spinRpm: 2700 } });
  test('the clubhead is never reported as the ball', () => { for (const faint of [false, true]) { const r = run(clip(true, faint)).result, club = 34 * 240 * 0.04267 / D; if (r.ok) expect(r.fit.speedMps).toBeGreaterThan(1.5 * club); } });
});
describe('patches of light on the grass', () => {
  // A clear ball flies off at 62 px a picture. Further along, the edge of a shadow moves a little when the golfer turns, so a patch of grass lights up and stays lit. A speck flashes once nearer by.
  const W = 760, H = 220, R = { u: 60, v: 180 }, D = 16, clip = (patch: boolean, speck: boolean, off = 0) => Array.from({ length: 16 }, (_, k) => { const g = rng(700 + k), a = new Float32Array(W * H).map((_, i) => 90 + 8 * Math.sin(i * 0.37) + 2 * g.n()), h = k - 7.6, put = (u: number, v: number, l: number, q: number) => { for (let y = Math.max(0, Math.floor(v - 10)); y < Math.min(H, v + 10); y++) for (let x = Math.max(0, Math.floor(u - 10)); x < Math.min(W, u + 10); x++) a[y * W + x] += (l - a[y * W + x]) * q * Math.min(1, Math.max(0, D / 2 - Math.hypot(x - u, y - v) + 0.5)); };
    if (h < 0) put(R.u, R.v, 220, 1); else for (let s = 0; s < 40; s++) put(R.u + 62 * (h - 0.15 + 0.0075 * s) + off * [1, -0.6, -1, 0.8][k % 4], R.v - 24 * (h - 0.15 + 0.0075 * s) + off * [-0.7, 1, -0.9, 0.6][k % 4], 215, 0.075);
    if (patch && k >= 8 && k < 13) for (let x = 460 - 6 * (k - 8); x < 490 + 14 * (k - 8); x++) for (let y = 174; y < 187; y++) a[y * W + x] += 45; if (speck && k === 8) for (let x = 186; x < 206; x++) for (let y = 181; y < 193; y++) a[y * W + x] += 45; return { t: 2 + k / 240, g: a }; });
  const run = (f: ReturnType<typeof clip>) => findShortFlight({ frames: f, W, H, rest: { ...R, diameterPx: D, diameterSdPx: 0.2 }, camera: { focalPx: 1400, cx: 380, cy: 110, width: W, height: H, spinRpm: 2700, readout: { seconds: 0, axis: 'y', dir: 1 } } }).result, true_ = Math.hypot(62, 24) * 240 * 0.04267 / D;
  test.each([[false, false], [true, false], [true, true]])('are not taken for something faster than the ball (patch %s, speck %s)', (patch, speck) => { const r = run(clip(patch, speck)); expect(r.ok, r.ok ? '' : r.reason).toBe(true); if (r.ok) { expect(r.fit.low).toBeLessThan(true_ * 1.02); expect(r.fit.high).toBeGreaterThan(true_ * 0.98); } });
  test('squeezed video moves each streak by a pixel or so: still one flight, with a wider range', () => { const r = run(clip(true, true, 1.6)); expect(r.ok, r.ok ? '' : r.reason).toBe(true); if (r.ok) { expect(r.fit.low).toBeLessThan(true_ * 1.02); expect(r.fit.high).toBeGreaterThan(true_ * 0.98); } }); // 2%: this ball is drawn without air drag
  test('streaks that wander by a third of the ball are not one flight', () => expect(run(clip(false, false, 7)).ok).toBe(false));
});
describe('repeated pictures', () => {
  const W = 200, H = 120, clip = (n: number) => Array.from({ length: 14 }, (_, k) => { const g = rng(40 + k), a = new Float32Array(W * H).map((_, i) => 100 + 10 * Math.sin(i * 0.31) + n * g.n()); for (let y = 60; y < 90; y++) for (let x = 12 * k; x < 12 * k + 26; x++) a[y * W + x] = 30; return { g: a }; });
  test('an exact copy and a copy squeezed again are both found, wherever they are', () => { for (const k of [1, 6, 7, 12]) for (const n of [0, 1]) { const F = clip(2), g = rng(k); F[k] = { g: F[k - 1].g.map(v => v + n * g.n()) }; expect(repeats(F, W, H).map((x, j) => x ? j : -1).filter(j => j >= 0)).toEqual([k]); } });
  test('ordinary pictures are all kept, noisy or clean', () => { for (const n of [0.3, 2, 6]) expect(repeats(clip(n), W, H).some(Boolean)).toBe(false); });
});
/** One made-up clip through the finder, face-on. */
function whole(seed: number, camera: object = {}, spoil?: (f: { t: number; g: Float32Array }[]) => void, size = { off: 0.01 * Math.sin(seed), sd: 0.015 }, maxLooks?: number) {
  const o = randomShot(seed, { fps: 240, camera: { view: 'face_on', ...camera } }), s = makeShot(o), f0 = s.impactFrame, b = s.truth.frames[f0 - 3].ball, right = s.truth.frames[f0 + 2].ball.u > b.u, x = right ? Math.max(0, Math.round(b.u - 200)) : 0, x1 = right ? s.width : Math.min(s.width, Math.round(b.u + 200)), y = Math.max(0, Math.round(b.v - 400)), crop = { x, y, w: x1 - x, h: Math.min(s.height, Math.round(b.v + 70)) - y };
  const frames = Array.from({ length: 16 }, (_, k) => ({ t: s.times[f0 - 8 + k], g: s.grey(f0 - 8 + k, { crop }) })); spoil?.(frames);
  return { mph: s.truth.ballMph, ...findShortFlight({ frames, W: crop.w, H: crop.h, x0: x, y0: y, rest: { u: b.u, v: b.v, diameterPx: b.d * (1 + size.off), diameterSdPx: size.sd * b.d }, maxLooks, camera: { focalPx: s.truth.focalPx, cx: s.truth.cx, cy: s.truth.cy, width: s.width, height: s.height, spinRpm: 2700, readout: o.readout, rollDeg: o.camera!.rollDeg, startPriorSdDeg: 12, pitchDeg: -s.truth.camera.pitchDeg, pitchSdDeg: 2 } }) };
}
test('a bright clubhead behind a fast ball is not taken for the ball', () => { // three clips where it was: 68 for 126 mph, 59 for 129, 56 for 115
  for (const [seed, cam] of [[64012, {}], [64029, {}], [64211, { offDeg: -15 }]] as const) { const r = whole(seed, cam); if (r.result.ok) { console.log(`seed ${seed}: ${(r.result.fit.speedMps / 0.44704).toFixed(1)} for ${r.mph.toFixed(1)}`); expect(Math.abs(r.result.fit.speedMps / 0.44704 / r.mph - 1)).toBeLessThan(0.1); } else console.log(seed, r.result.reason); }
}, 120000);
describe('a ball half in shade, so its width is only roughly known', () => { // a real sunny clip: the lit side is clear, the shaded side is the colour of the grass
  const mph = 0.44704, shots = [6101, 6102, 6103, 6104], off = [0.1, -0.1, 0.05, -0.05];
  test('seen in three or more pictures it still gets a speed, with a wide range that holds the truth', () => {
    const r = shots.map((s, k) => whole(s, {}, undefined, { off: off[k], sd: 0.13 })), long = r.filter(q => q.looks.length > 2 || !q.result.ok); expect(long.filter(q => q.result.ok).length).toBeGreaterThanOrEqual(3);
    for (const q of r) if (q.result.ok) { const f = q.result.fit; expect(f.low / mph).toBeLessThan(q.mph); expect(f.high / mph).toBeGreaterThan(q.mph); expect(1.96 * f.speedSd / f.speedMps).toBeGreaterThan(0.15); }
  }, 120000);
  test('seen in only two pictures it does not', () => { for (const s of shots) expect(whole(s, {}, undefined, { off: 0, sd: 0.13 }, 2).result.ok).toBe(false); }, 120000);
});
test('frames are numbered as they were given, also when a repeat was left out', () => { const r = whole(64101, { portrait: true }, f => { f[2] = { t: f[2].t, g: f[1].g }; }), p = whole(64101, { portrait: true }); expect(r.lastRest).toBe(p.lastRest); expect(r.looks.map(l => l.frame)).toEqual(p.looks.map(l => l.frame)); }, 120000);
describe('whole made-up clips: camera, light, golfer, club, compression, hand shake, sweep', () => {
  test('upright, 240 fps, at most the first four frames of flight: speed and launch with a range that holds the truth', () => {
    const e: number[] = [], n = 10; let inside = 0, launch = 0; const bad: string[] = [];
    for (let seed = 6000; seed < 6000 + n; seed++) {
      const o = randomShot(seed, { fps: 240, camera: { view: 'face_on', portrait: true } }), s = makeShot(o), f0 = s.impactFrame, b = s.truth.frames[f0 - 3].ball, right = s.truth.frames[f0 + 2].ball.u > b.u, W = 1080, x = right ? Math.max(0, Math.round(b.u - 200)) : 0, x1 = right ? W : Math.min(W, Math.round(b.u + 200)), y = Math.max(0, Math.round(b.v - 380)), crop = { x, y, w: x1 - x, h: Math.min(1920, Math.round(b.v + 70)) - y };
      const r = findShortFlight({ frames: Array.from({ length: 16 }, (_, k) => ({ t: s.times[f0 - 8 + k], g: s.grey(f0 - 8 + k, { crop }) })), W: crop.w, H: crop.h, x0: x, y0: y, rest: { u: b.u, v: b.v, diameterPx: b.d, diameterSdPx: 0.015 * b.d }, camera: { focalPx: s.truth.focalPx, cx: s.truth.cx, cy: s.truth.cy, width: W, height: 1920, spinRpm: 2700, readout: o.readout, rollDeg: o.camera!.rollDeg, startPriorSdDeg: 12, pitchDeg: -s.truth.camera.pitchDeg, pitchSdDeg: 2 } });
      if (!r.result.ok) { bad.push(`${seed} ${r.result.reason}`); continue; } const f = r.result.fit, T = s.truth.ballMph * 0.44704; e.push(Math.abs(f.speedMps / T - 1)); if (f.low < T && T < f.high) inside++; else bad.push(`${seed} ${(f.speedMps / 0.44704).toFixed(0)} for ${s.truth.ballMph.toFixed(0)}`); launch += +(Math.abs(f.launchDeg - s.truth.launchDeg) < 1.96 * f.launchSdDeg);
    }
    e.sort((a, c) => a - c); console.log(`whole clips: answered ${e.length}/${n}, speed error median ${(100 * e[e.length >> 1]).toFixed(1)}% worst ${(100 * e[e.length - 1]).toFixed(1)}%, inside ${inside}, launch inside ${launch} ${bad.join('; ')}`);
    expect(e.length).toBeGreaterThanOrEqual(7); expect(inside).toBeGreaterThanOrEqual(e.length - 1); expect(launch).toBeGreaterThanOrEqual(e.length - 2); expect(e[e.length >> 1]).toBeLessThan(0.03);
  }, 240000);
});
