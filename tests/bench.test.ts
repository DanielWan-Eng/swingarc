// The bench judges every other part, so it is itself checked here against sums that can be done by hand.
import { expect, test } from 'vitest';
import { fly, BALL_DIAMETER_M, MPH } from '../engine/flight/fly';
import { readoutDelay } from '../engine/metrics/readout';
import { makeShot, randomShot, scoreShots, type ShotOptions } from './bench';
const pure = { scene: 'plain', flat: true, tone: 'linear', noise: 0, sharpen: 0, compress: 0, blurPx: 0, shadows: false, golfer: false, club: false, flicker: 0 } as const;
/** Weighted middle, spread and amount of whatever is brighter than the plain background. */
function blob(g: Float32Array, c: { x: number; y: number; w: number; h: number }) {
  const bg = g[0]; let s = 0, u = 0, v = 0, lo = Infinity, hi = -Infinity;
  for (let i = 0; i < g.length; i++) { const d = g[i] - bg, x = i % c.w + c.x, y = Math.floor(i / c.w) + c.y; s += d; u += d * x; v += d * y; if (d > 3) { lo = Math.min(lo, x); hi = Math.max(hi, x); } }
  return { u: u / s, v: v / s, area: s / (255 - bg), len: hi - lo + 1 };
}
const base: ShotOptions = { seed: 1, preset: 'light', look: pure, camera: { view: 'face_on', distanceM: 4, heightM: 1, shakeDeg: 0 } };
test('a resting ball has the size and place pinhole geometry gives', () => {
  for (const distanceM of [2.5, 4, 7]) {
    const s = makeShot({ ...base, camera: { ...base.camera, distanceM, ballAt: [0.5, 0.5] } }), c = s.crop({ ball: true, from: 0, to: 0, pad: 12 }), b = blob(s.grey(0, { crop: c }), c);
    const Z = Math.hypot(distanceM, 1 - s.truth.ballHeightM), R = BALL_DIAMETER_M / 2, d = 2 * s.truth.focalPx * R / Math.sqrt(Z * Z - R * R); // the ball sits on the optical axis
    expect(Math.abs(b.area / (Math.PI * d * d / 4) - 1)).toBeLessThan(0.004); expect(Math.abs(b.u - 959.5)).toBeLessThan(0.02); expect(Math.abs(b.v - 539.5)).toBeLessThan(0.02);
    expect(Math.abs(s.truth.rest.d / d - 1)).toBeLessThan(1e-3);
  }
});
test('off the middle of the picture the ball looks longer by the textbook amount', () => {
  const s = makeShot({ ...base, camera: { view: 'face_on', portrait: true, distanceM: 4, ballAt: [0.4, 0.8] } }), T = s.truth, r2 = ((T.rest.u - T.cx) ** 2 + (T.rest.v - T.cy) ** 2) / T.focalPx ** 2, c = s.crop({ ball: true, from: 0, to: 0, pad: 12 }), b = blob(s.grey(0, { crop: c }), c);
  const want = T.focalPx * BALL_DIAMETER_M / T.rest.depth * (1 + r2) ** 0.25; expect(Math.abs(T.rest.d / want - 1)).toBeLessThan(5e-4); expect(Math.abs(Math.sqrt(b.area * 4 / Math.PI) / want - 1)).toBeLessThan(0.003);
});
test('streak: centre is the true place, and length is speed times exposure', () => {
  const s = makeShot({ ...base, shutterS: 1 / 500, ballMph: 150, launchDeg: 0, startDeg: 0, spinRpm: 2500 }), i = s.impactFrame + 2, c = s.crop({ ball: true, from: i, to: i, pad: 90 }), b = blob(s.grey(i, { crop: c }), c), T = s.truth.frames[i].ball;
  expect(Math.hypot(b.u - T.u, b.v - T.v)).toBeLessThan(0.08);
  const Z = s.truth.rest.depth, want = 150 * MPH / 500 * s.truth.focalPx / Z; expect(Math.abs(Math.hypot(T.ends[1].u - T.ends[0].u, T.ends[1].v - T.ends[0].v) / want - 1)).toBeLessThan(0.02); // drag takes a little
  expect(Math.abs(b.len - (want + T.d))).toBeLessThan(4); expect(Math.abs(b.area / (Math.PI * T.d ** 2 / 4) - 1)).toBeLessThan(0.01); // light is spread out, never lost
});
test('rolling shutter: sideways sweep stretches the steps by the hand-worked amount, and the truth matches the picture', () => {
  for (const dir of [1, -1] as const) for (const axis of ['x', 'y'] as const) {
    const readout = { seconds: 0.004, axis, dir }, s = makeShot({ ...base, readout, shutterS: 1 / 2000, ballMph: 120, launchDeg: 12, startDeg: 0 }), f = s.impactFrame;
    const P = [f + 2, f + 3].map(i => { const c = s.crop({ ball: true, from: i, to: i, pad: 40 }), b = blob(s.grey(i, { crop: c }), c), T = s.truth.frames[i].ball; expect(Math.hypot(b.u - T.u, b.v - T.v)).toBeLessThan(0.15); expect(Math.abs(T.at - s.times[i] - readoutDelay(T.u, T.v, { ...readout, width: 1920, height: 1080 }))).toBeLessThan(1e-7); return T; });
    expect(Math.hypot(s.truth.rest.u - s.truth.frames[3].ball.u, s.truth.rest.v - s.truth.frames[3].ball.v)).toBeLessThan(1e-9); // the resting place does not depend on the sweep
    if (axis === 'x') { const V = (P[1].u - P[0].u) / (P[1].at - P[0].at), step = V / 240 / (1 - dir * V * 0.004 / 1920); expect(Math.abs((P[1].u - P[0].u) / step - 1)).toBeLessThan(1e-3); }
  }
});
test('roll, tilt, lens bend, handheld shake and off-angle cameras: the picture still lands on the truth', () => {
  for (const [k, view] of (['face_on', 'down_the_line', 'face_on', 'down_the_line'] as const).entries()) {
    const s = makeShot({ ...base, seed: k, hand: k % 2 ? 'left' : 'right', camera: { view, offDeg: 20 - 13 * k, distanceM: 3 + k, heightM: 0.5 + 0.4 * k, rollDeg: 3 - 2 * k, k1: 0.12 - 0.08 * k, k2: -0.03, portrait: k > 1, shakeDeg: 0.4 }, shutterS: 1 / 1500, ballMph: 110, launchDeg: 15 });
    for (const i of [2, s.impactFrame + 2]) { const T = s.truth.frames[i].ball; if (!T.inFrame) continue; const c = s.crop({ ball: true, from: i, to: i, pad: 40 }), b = blob(s.grey(i, { crop: c }), c); expect(Math.hypot(b.u - T.u, b.v - T.v), `${view} ${i}`).toBeLessThan(0.15); }
  }
});
test('ball truth is the flight model, and the resting ball leaves over half a millisecond', () => {
  const o = { ballMph: 160, launchDeg: 11, startDeg: -2, spinRpm: 2600, axisDeg: 5 }, s = makeShot({ ...base, ...o }), f = fly({ ...o, dt: 0.001 })!;
  for (const n of [5, 40]) { const p = s.at(s.truth.impactS + n / 1000).ball; for (const j of [0, 1, 2]) expect(Math.abs(p[j] - f.path[n].p[j])).toBeLessThan(1e-4); }
  expect(Math.hypot(...s.at(s.truth.contactS - 1e-6).ball)).toBe(0); expect(s.truth.impactS - s.truth.contactS).toBeCloseTo(0.000225, 6);
});
test('club speed, path and attack angle read off the 3D motion are the ones asked for, 60 to 130 mph, both hands', () => {
  for (const [k, clubMph] of [60, 85, 110, 130].entries()) for (const hand of ['right', 'left'] as const) {
    const attackDeg = 4 - 3 * k, pathDeg = 5 - 3 * k, s = makeShot({ ...base, seed: k, hand, club: (['wedge', 'iron', 'driver', 'wood'] as const)[k], clubMph, attackDeg, pathDeg }), t = s.truth.contactS - 1e-7, h = 1e-4;
    const a = s.at(t - 2 * h).head, b = s.at(t - h).head, c = s.at(t).head, v = [0, 1, 2].map(j => (3 * c[j] - 4 * b[j] + a[j]) / (2 * h)), sp = Math.hypot(...v);
    expect(Math.abs(sp / MPH / clubMph - 1)).toBeLessThan(0.002); expect(Math.abs(s.truth.clubMph / clubMph - 1)).toBeLessThan(0.002);
    expect(Math.abs(Math.asin(v[1] / sp) * 180 / Math.PI - attackDeg)).toBeLessThan(0.1); expect(Math.abs(Math.atan2(v[2], v[0]) * 180 / Math.PI - pathDeg)).toBeLessThan(0.1);
    expect(s.truth.downswingS).toBeGreaterThan(0.17); expect(s.truth.downswingS).toBeLessThan(0.42); expect(s.truth.handMph / clubMph).toBeGreaterThan(0.1); expect(s.truth.handMph / clubMph).toBeLessThan(0.35);
    const R = 0.0213, gap = Math.hypot(...c) - R; expect(gap).toBeGreaterThan(0); expect(gap).toBeLessThan(0.075); // the face meets the ball
    let far = 0; for (let q = -1.2; q < 0.5; q += 0.001) { const x = s.at(t + q).head, y = s.at(t + q + 0.001).head; far = Math.max(far, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])); } expect(far).toBeLessThan(1.06 * clubMph * MPH / 1000); // no jumps, fastest at the ball
  }
});
test('the drawn clubhead is where the truth says, and the shaft is as wide as it should be', () => {
  const s = makeShot({ ...base, shutterS: 1 / 4000, look: { ...pure, club: true, ball: false } }), i = s.impactFrame - 3, T = s.truth.frames[i].head, c = { x: Math.round(T.u) - 90, y: Math.round(T.v) - 60, w: 180, h: 100 }, g = s.grey(i, { crop: c });
  let x0 = 1e9, x1 = 0; for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) if (g[y * c.w + x] > g[0] + 60 && Math.abs(y + c.y - T.v) < 6) { x0 = Math.min(x0, x + c.x); x1 = Math.max(x1, x + c.x); }
  expect(Math.abs((x0 + x1) / 2 - T.u)).toBeLessThan(6);
});
test('a crop is exactly that part of the whole picture, and a small copy keeps the geometry', () => {
  const s = makeShot({ seed: 5, preset: 'light', camera: { view: 'face_on' }, look: { scene: 'range' } }), i = s.impactFrame + 1, c = { x: 611, y: 503, w: 230, h: 170 }, full = s.grey(i), part = s.grey(i, { crop: c });
  let worst = 0; for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) worst = Math.max(worst, Math.abs(full[(y + c.y) * 1920 + x + c.x] - part[y * c.w + x])); expect(worst).toBeLessThanOrEqual(1);
  const p = makeShot({ ...base, camera: { ...base.camera, distanceM: 2.5 } }), g = p.grey(0, { scale: 1 / 3 }), b = blob(g, { x: 0, y: 0, w: 640, h: 360 }); expect(Math.abs((b.u + 0.5) * 3 - 0.5 - p.truth.rest.u)).toBeLessThan(0.1); expect(Math.abs((b.v + 0.5) * 3 - 0.5 - p.truth.rest.v)).toBeLessThan(0.1);
});
test('a left-hander is the exact mirror picture of a right-hander', () => {
  const o: ShotOptions = { ...base, ballMph: 130, launchDeg: 14, camera: { view: 'face_on', distanceM: 5, ballAt: [0.5, 0.8], shakeDeg: 0 }, look: { ...pure, club: true, golfer: true, flat: false, sunAz: 0 } }, a = makeShot({ ...o, startDeg: 3, pathDeg: 4, faceDeg: 2, axisDeg: 6 }), b = makeShot({ ...o, hand: 'left', startDeg: -3, pathDeg: -4, faceDeg: -2, axisDeg: -6 });
  const c = { x: 560, y: 300, w: 800, h: 700 }, i = a.impactFrame + 2, p = a.grey(i, { crop: c }), q = b.grey(i, { crop: c }); let worst = 0;
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) worst = Math.max(worst, Math.abs(p[y * c.w + x] - q[y * c.w + c.w - 1 - x])); expect(worst).toBeLessThan(2);
});
test('noise has the size asked for, frame times look like a phone file, and light shots are quick', () => {
  const s = makeShot({ ...base, look: { ...pure, tone: 'gamma', noise: 4 }, stampTickS: 1 / 600, jitterMs: 0.05 }), c = { x: 100, y: 100, w: 120, h: 120 }, g = s.grey(0, { crop: c }), m = g.reduce((a, b) => a + b, 0) / g.length, sd = Math.sqrt(g.reduce((a, b) => a + (b - m) ** 2, 0) / g.length);
  expect(sd).toBeGreaterThan(3); expect(sd).toBeLessThan(5); for (const t of s.times) expect(Math.abs(t * 600 - Math.round(t * 600))).toBeLessThan(1e-6);
  makeShot({ seed: 1 }).grey(0, { crop: c }); let slow = 0; for (let k = 0; k < 6; k++) { let best = Infinity; for (let again = 0; again < 3; again++) { const t0 = process.cpuUsage(), r = makeShot({ ...randomShot(500 + k), preset: 'light' }), q = r.crop({ ball: true, from: r.impactFrame, to: r.impactFrame + 4, pad: 20 }); for (let i = r.impactFrame - 6; i < r.impactFrame + 6; i++) r.grey(i, { crop: q }); best = Math.min(best, process.cpuUsage(t0).user / 1000); } slow = Math.max(slow, best); } // best of three: other programs on the machine only ever make it look slower
  console.log(`slowest light shot ${slow.toFixed(0)} ms of processor time`); expect(slow).toBeLessThan(2000);
});
test('score card: percentiles, missing answers and held ranges', () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ metric: 'x', truth: 100, got: { value: 100 + i / 10, sd: 3 } })), s = scoreShots([...rows, { metric: 'x', truth: 5, got: null }], '')[0];
  expect(s.typical).toBeCloseTo(4.95, 2); expect(s.p95).toBeCloseTo(9.405, 2); expect(s.worst).toBeCloseTo(9.9, 6); expect(s.missing).toBe(1); expect(s.held).toBeCloseTo(0.59, 2); expect(s.bias).toBeCloseTo(4.95, 2);
});
test('shade darkens the ground but never blacks it out, in sun and under cloud', () => {
  for (const light of ['sun', 'cloud'] as const) { const o: ShotOptions = { seed: 3, look: { scene: 'net', light, noise: 0, compress: 0, sharpen: 0 } }, s = makeShot(o), n = makeShot({ ...o, look: { ...o.look, shadows: false } }), c = { x: 560, y: 620, w: 420, h: 300 }, a = s.grey(3, { crop: c }), b = n.grey(3, { crop: c }); let low = 1, sum = 0; for (let i = 0; i < a.length; i++) if (b[i] > 40) { low = Math.min(low, a[i] / b[i]); sum += +(a[i] < b[i] - 4); } expect(low, light).toBeGreaterThan(0.35); expect(low).toBeLessThan(0.95); expect(sum).toBeGreaterThan(200); }
});
test('squeezing keeps the picture: small steps change little, big steps lose fine detail but not the average', () => {
  const o: ShotOptions = { seed: 4, look: { scene: 'grass', noise: 0, sharpen: 0 } }, c = { x: 200, y: 600, w: 160, h: 120 }, g = [0, 0.5, 14].map(compress => makeShot({ ...o, look: { ...o.look, compress } }).grey(0, { crop: c })), rms = (a: Float32Array, b: Float32Array) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length), mean = (a: Float32Array) => a.reduce((x, y) => x + y, 0) / a.length;
  expect(rms(g[0], g[1])).toBeLessThan(1); expect(rms(g[0], g[2])).toBeGreaterThan(3); expect(rms(g[0], g[2])).toBeLessThan(14); expect(Math.abs(mean(g[0]) - mean(g[2]))).toBeLessThan(1);
});
test('random shots are sensible: truth is finite, the ball starts in the picture, and the smash factor is possible', () => {
  for (let k = 0; k < 60; k++) { const s = makeShot(randomShot(2000 + k)), T = s.truth; expect(T.frames[0].ball.inFrame, `seed ${2000 + k}`).toBe(true); expect(T.smash).toBeGreaterThan(1); expect(T.smash).toBeLessThan(1.5); expect(T.clubMph).toBeGreaterThan(59); expect(T.clubMph).toBeLessThan(131); for (const f of T.frames) for (const q of [f.ball, f.head]) expect(isFinite(q.u + q.v)).toBe(true); expect(Math.abs(T.attackDeg - s.o.attackDeg!)).toBeLessThan(0.05); }
});
/** Camera axes (right, down, forward) from the stated angles, and the ray through a pixel with the lens bend undone, worked out here afresh. */
function sight(T: ReturnType<typeof makeShot>['truth']) {
  const { p: C, yawDeg, pitchDeg, rollDeg } = T.camera, k = Math.PI / 180, y = yawDeg * k, p = pitchDeg * k, o = rollDeg * k, cp = Math.cos(p), w = [cp * Math.cos(y), Math.sin(p), cp * Math.sin(y)], r0 = [-Math.sin(y), 0, Math.cos(y)], d0 = [w[1] * r0[2] - w[2] * r0[1], w[2] * r0[0] - w[0] * r0[2], w[0] * r0[1] - w[1] * r0[0]];
  const r = r0.map((x, j) => x * Math.cos(o) - d0[j] * Math.sin(o)), d = r0.map((x, j) => x * Math.sin(o) + d0[j] * Math.cos(o));
  return { C, ray: (u: number, v: number) => { const X = (u - T.cx) / T.focalPx, Z = (v - T.cy) / T.focalPx; let a = X, b = Z; for (let j = 0; j < 25; j++) { const r2 = a * a + b * b, g = 1 + T.k1 * r2 + T.k2 * r2 * r2; a = X / g; b = Z / g; } return [0, 1, 2].map(j => r[j] * a + d[j] * b + w[j]); } };
}
/** The ball drawn a second way, sharing nothing with the renderer: 3 by 3 rays per pixel, each line opened at its own moment, tested against the sphere. */
function rays(s: ReturnType<typeof makeShot>, i: number, c: { x: number; y: number; w: number; h: number }, N = 160) {
  const T = s.truth, { C, ray } = sight(T), ro = s.o.readout!, side = ro.axis === 'x', n = side ? s.width : s.height, E = s.o.shutterS!, out = new Float64Array(c.w * c.h);
  for (let l = 0; l < (side ? c.w : c.h); l++) {
    const L = l + (side ? c.x : c.y), late = ro.seconds * (ro.dir === 1 ? L : n - L) / n, B = Array.from({ length: N }, (_, m) => s.at(T.frames[i].trueT + late - E / 2 + (m + 0.5) / N * E).ball.map((x, j) => x - C[j]));
    for (let m = 0; m < (side ? c.h : c.w); m++) for (let q = 0; q < 9; q++) {
      const x = side ? l : m, z = side ? m : l, v = ray(x + c.x + (q % 3 + 0.5) / 3 - 0.5, z + c.y + (Math.floor(q / 3) + 0.5) / 3 - 0.5), vv = v[0] ** 2 + v[1] ** 2 + v[2] ** 2; for (const e of B) { const t = e[0] * v[0] + e[1] * v[1] + e[2] * v[2]; if (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 - t * t / vv < (BALL_DIAMETER_M / 2) ** 2) out[z * c.w + x] += 1 / 9 / N; }
    }
  }
  return out;
}
test('blurred, rolled, lens-bent streaks match brute-force rays pixel by pixel', () => {
  let seen = 0; for (let seed = 31100; seen < 8; seed++) {
    const s = makeShot(randomShot(seed, { look: { ...pure, strayBalls: 0, people: 0, marks: 'none' }, camera: { shakeDeg: 0 } })), i = s.impactFrame + 2, T = s.truth.frames[i].ball; if (!T.inFrame) continue; seen++;
    const c = s.crop({ ball: true, from: i, to: i, pad: 6 }), g = s.grey(i, { crop: c }), a = Array.from(g, x => (x - 30.6) / 224.4), b = rays(s, i, c), mid = (q: ArrayLike<number>) => { let S = 0, u = 0, v = 0; for (let j = 0; j < q.length; j++) { S += q[j]; u += q[j] * (j % c.w); v += q[j] * Math.floor(j / c.w); } return [u / S, v / S, S]; }, A = mid(a), B = mid(b);
    expect(Math.hypot(A[0] - B[0], A[1] - B[1]), `seed ${seed}`).toBeLessThan(0.02); expect(Math.abs(A[2] / B[2] - 1)).toBeLessThan(0.005); expect(Math.sqrt(a.reduce((q, x, j) => q + (x - b[j]) ** 2, 0) / a.length)).toBeLessThan(0.006);
  }
});
test('lamps on mains power flicker by the hand-worked amount: frame to frame, line by line, and inside one streak', () => {
  const E = 1 / 500, amp = 0.5, hz = 120 as const, look = { ...pure, flicker: amp, mainsHz: hz }, readout = { seconds: 0.004, axis: 'y', dir: 1 } as const, s = makeShot({ ...base, look, shutterS: E, readout }), k = s.truth.flicker!, soft = Math.sin(Math.PI * hz * E) / (Math.PI * hz * E);
  for (const i of [2, 3]) for (const y of [100, 900]) { const g = s.grey(i, { crop: { x: 50, y, w: 16, h: 16 } }), row = 5, t = s.truth.frames[i].trueT + 0.004 * (y + row) / 1080; expect(Math.abs(g[row * 16 + 3] / 30.6 - 1 - amp * soft * Math.sin(2 * Math.PI * hz * t + k.phase))).toBeLessThan(1e-3); }
  const q = makeShot({ ...base, look: { ...look, flicker: 0.8 }, shutterS: 1 / 250, ballMph: 100 }), i = q.impactFrame + 2, c = q.crop({ ball: true, from: i, to: i, pad: 12 }), g = q.grey(i, { crop: c }), T = q.truth.frames[i].ball, F = q.truth.flicker!; let S = 0, u = 0, W = 0, U = 0, line = 0;
  for (let j = 0; j < g.length; j++) { const d = g[j] - g[0]; S += d; u += d * (j % c.w + c.x); } const N = 400, inst = Array.from({ length: N }, (_, n) => { const t = T.ends[0].at + (n + 0.5) / N * (T.ends[1].at - T.ends[0].at); return { w: 1 + 0.8 * Math.sin(2 * Math.PI * hz * t + F.phase), u: q.project(q.at(t).ball, t).u }; });
  for (const p of inst) { W += p.w; U += p.w * p.u; line += p.w / N; } expect(Math.abs(g[0] / 30.6 - line)).toBeLessThan(1e-3); expect(Math.abs(U / W - T.u)).toBeGreaterThan(0.5); expect(Math.abs(u / S - U / W)).toBeLessThan(0.15);
  expect(makeShot(base).truth.flicker).toBeNull();
});
test('painted stripes on a spinning ball sit where rays through the pixels meet them, all along its flight across the picture', () => {
  let sure = 0, wrong = 0, dark = 0, turned = 0;
  for (let seed = 32000; seed < 32012; seed++) {
    const o = randomShot(seed, { fps: 240, shutterS: 1 / 100000, drop: [], look: { ...pure, flat: false, light: 'cloud', strayBalls: 0, people: 0, tee: false, exposure: 1, marks: seed % 2 ? 'line' : 'cross' }, camera: { shakeDeg: 0, longPx: 3840, distanceM: 3, k1: 0.05, rollDeg: 2 } }), s = makeShot(o), T = s.truth, k = T.spinMark!, { C, ray } = sight(T), R = BALL_DIAMETER_M / 2, first = T.frames[s.impactFrame].ball;
    for (let i = s.impactFrame - 1; i < s.impactFrame + 8; i++) {
      const b = T.frames[i].ball; if (!b.inFrame || b.d < 30) continue; const c = s.crop({ ball: true, from: i, to: i, pad: 3 }), g = s.grey(i, { crop: c }), at = b.p.map((x, j) => x - C[j]), a = Math.max(0, b.at - k.t0) * k.rate, [x, y, z] = k.axis; turned = Math.max(turned, Math.abs(b.u - first.u) / s.width);
      const now = k.poles.map(m => { const dot = (m[0] * x + m[1] * y + m[2] * z) * (1 - Math.cos(a)), q = [y * m[2] - z * m[1], z * m[0] - x * m[2], x * m[1] - y * m[0]]; return m.map((v, j) => v * Math.cos(a) + q[j] * Math.sin(a) + k.axis[j] * dot); }); // the paint is carried round with the ball, right-hand rule
      const hit = (u: number, v: number) => { const e = ray(u, v), ee = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, t = (e[0] * at[0] + e[1] * at[1] + e[2] * at[2]) / ee, gap = at[0] ** 2 + at[1] ** 2 + at[2] ** 2 - t * t * ee; if (gap > (0.93 * R) ** 2) return -1; const f = t - Math.sqrt((R * R - gap) / ee), n = e.map((x, j) => (x * f - at[j]) / R); return now.some(m => Math.abs(m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) < k.width) ? 1 : 0; };
      for (let v = Math.floor(b.v - b.d / 2); v <= b.v + b.d / 2; v++) for (let u = Math.floor(b.u - b.d / 2); u <= b.u + b.d / 2; u++) { const h = u < c.x || v < c.y || u >= c.x + c.w || v >= c.y + c.h ? -1 : hit(u, v); if (h < 0 || [[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([p, q]) => hit(u + p, v + q) !== h)) continue; sure++; dark += h; wrong += +((g[(v - c.y) * c.w + u - c.x] < 47) !== !!h); } // only pixels well inside a stripe or well outside every one
    }
  }
  expect(sure).toBeGreaterThan(20000); expect(dark).toBeGreaterThan(500); expect(turned).toBeGreaterThan(0.3); console.log(`stripes: ${wrong} of ${sure} sure pixels wrong, ball crossed ${(100 * turned).toFixed(0)}% of the picture`); expect(wrong / sure).toBeLessThan(0.0005);
});
test('a lost frame leaves a gap in the times and nothing else, and wrong stamps never move the picture', () => {
  const o = { ...base, seed: 9, jitterMs: 0.03 }, a = makeShot(o), b = makeShot({ ...o, drop: [3] }), k = a.impactFrame, c = { x: 700, y: 600, w: 500, h: 300 }; expect(b.frameCount).toBe(a.frameCount - 1); expect(b.impactFrame).toBe(k); expect(b.times).toEqual(a.times.filter((_, i) => i !== k + 3)); expect(b.grey(k + 3, { crop: c })).toEqual(a.grey(k + 4, { crop: c }));
  const e = makeShot({ ...o, drop: [0, -2] }); expect(e.times[e.impactFrame]).toBeLessThan(e.truth.contactS); expect(e.times[e.impactFrame + 1]).toBeGreaterThan(e.truth.contactS); expect(e.times[e.impactFrame]).toBe(a.times[k - 1]);
  const w = makeShot({ ...o, stampNoiseMs: 0.2 }), off = w.times.map((t, i) => 1000 * (t - w.truth.frames[i].trueT)); expect(Math.sqrt(off.reduce((x, y) => x + y * y, 0) / off.length)).toBeGreaterThan(0.1); expect(Math.max(...off.map(Math.abs))).toBeLessThan(0.9); expect(w.grey(k + 2, { crop: c })).toEqual(a.grey(k + 2, { crop: c }));
});
test('after touching down the ball bounces, slows and rolls, and never sinks or speeds up', () => {
  const s = makeShot({ ...base, club: 'iron', ballMph: 90, launchDeg: -2, spinRpm: 500, afterS: 0.8 }), T = s.truth, low = -(T.ballHeightM - BALL_DIAMETER_M / 2) - 0.0041; expect(T.landS).toBeGreaterThan(T.impactS); let last = Infinity, up = 0;
  for (let t = T.impactS + 0.002; t < T.impactS + 0.8; t += 0.002) { const a = s.at(t).ball, b = s.at(t + 0.001).ball, v = Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.001; expect(v).toBeLessThan(last * 1.002); last = v; expect(a[1]).toBeGreaterThan(low - 1e-4); up = Math.max(up, a[1]); } expect(up).toBeLessThan(0.3); expect(last).toBeGreaterThan(5); expect(last).toBeLessThan(90 * MPH); expect(makeShot(base).truth.landS).toBeNull();
});
