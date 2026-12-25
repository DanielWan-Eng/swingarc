// Attacks on engine/body: each test states what should hold. The ones that fail are faults, reproduced on made-up golfers with seeds the builder did not use.
import { describe, expect, test, vi } from 'vitest';
import { analyseBody, type BodyOptions } from '../engine/body';
import { INDEX, JOINTS, type PoseFrame, type View } from '../engine/body/landmarks';
import { camera, CLEAN, film, golfer, random, REAL, scaleAt, swing, truth, type Camera, type Faults, type Golfer } from '../engine/body/testing/skeleton';
vi.setConfig({ testTimeout: 240000 });
type Shot = ReturnType<typeof shot>;
function shot(seed: number, view: View, o: { g?: Partial<Golfer>; cam?: Partial<Camera>; faults?: Faults; fps?: number } = {}) {
  const s = swing(golfer(seed, o.g)), c = camera(view, seed, o.cam), fast = (t: number) => t > s.top - 0.03 && t < s.hit + 0.06, f = film(s, c, seed, { faults: o.faults ?? REAL, fps: o.fps, every: t => fast(t) ? 1 : Math.max(1, (o.fps ?? 240) / 60) }); return { s, c, ...f, T: truth(s) };
}
const read = (x: Shot, frames: PoseFrame[] = x.frames, o: Partial<BodyOptions> = {}) => analyseBody(frames, { view: x.c.view, handedness: x.s.g.hand, width: x.c.w, height: x.c.h, times: x.times, impact: { timeS: x.s.hit, sdS: 0.0005 }, scale: scaleAt(x.c), ...o });
const event = (b: ReturnType<typeof read>, n: string) => b.events.find(e => e.name === n);
const move = (x: Shot, f: (t: number) => [number, number]) => x.frames.map(q => q.image ? { ...q, image: q.image.map(p => ({ ...p, x: p.x + f(q.t)[0], y: p.y + f(q.t)[1] })) } : q);
const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);
describe('attack: rolling shutter told to the engine', () => {
  // Each landmark gets its own moment in the picture, but the hands are joined up only where all eight share one moment to 0.01 ms.
  const swept = (x: Shot, S: number) => x.frames.map(q => { if (!q.image) return q; const e = 1 / 480, A = x.s.at(q.t), B = x.s.at(q.t + e), id = INDEX(x.s.g.hand), image = q.image.map(p => ({ ...p })); for (const j of JOINTS) { const a = x.lens.project(A[j]), b = x.lens.project(B[j]), d = S * a.y / x.c.h / e; image[id[j]].x += d * (b.x - a.x); image[id[j]].y += d * (b.y - a.y); } return { ...q, image }; }); // each joint as it was when its own row was read
  test('a 7 ms sweep, truly in the pictures and truly told: the takeaway is still found, inside its range, and the hands keep their pictures', () => { let without = 0, told = 0, kept = 0, all = 0; for (const seed of many(895000, 20)) { const x = shot(seed, 'face_on', { cam: { w: 1920, h: 1080 } }), f = swept(x, 0.007), good = (b: ReturnType<typeof read>) => { const e = event(b, 'takeaway'); return e && Math.abs(e.timeS - x.s.start) < 1.96 * e.sdS ? 1 : 0; }, a = read(x, f), b = read(x, f, { readout: { seconds: 0.007, axis: 'y', dir: 1, width: x.c.w, height: x.c.h } }); without += good(a); told += good(b); all += a.hands.points.filter(p => p).length; kept += b.hands.points.filter(p => p).length; } expect({ told: told >= 17, kept: kept > 0.9 * all }, `takeaway good in ${told} of 20 told, ${without} of 20 not told; pictures with hands ${kept} told, ${all} not told`).toEqual({ told: true, kept: true }); });
});
describe('attack: impact from the club path when the ball was not found', () => {
  test('a clubhead lost in blur 12 ms either side of impact still gives an honest error', () => { let ok = 0; for (const seed of many(870000, 20)) { const x = shot(seed, 'face_on'), r = random(seed), e = event(read(x, x.frames, { impact: undefined, club: x.times.map(t => { if (Math.abs(t - x.s.hit) < 0.012) return { t, x: null, y: null }; const q = x.lens.project(x.s.at(t).club); return { t, x: q.x + 4 * r.n(), y: q.y + 4 * r.n() }; }) }), 'impact')!; if (Math.abs(e.timeS - x.s.hit) < 1.96 * e.sdS) ok++; } expect(ok).toBeGreaterThanOrEqual(17); });
});
describe('attack: phone held in the hand', () => {
  test('a quarter of a degree of sway: ranges still hold, or a warning is given', () => { let ok = 0, n = 0, warned = 0; for (const seed of many(700000, 20)) { const x = shot(seed, 'face_on'), r = random(seed ^ 5), A = 0.25 * Math.PI / 180 * x.c.f / Math.sqrt(1.5), w = [0, 1].map(() => [0, 1, 2].map(() => [A * r.n(), r.range(0.3, 1.6), r.range(0, 6.3)])), off = (k: number, t: number) => w[k].reduce((a, [m, h, p]) => a + m * Math.sin(2 * Math.PI * h * t + p), 0), b = read(x, move(x, t => [off(0, t), off(1, t)])), a = x.T.at(x.s.start - 0.05), P = x.T.at(x.T.top), I = x.T.at(x.s.hit); if (b.warnings.length) warned++;
    for (const [k, v] of [['headShiftTop', P.head[0] - a.head[0]], ['headShiftImpact', I.head[0] - a.head[0]], ['headRiseTop', P.head[1] - a.head[1]], ['chestShiftImpact', I.neck[0] - a.neck[0]], ['downswingTime', x.s.hit - x.T.top]] as const) { const m = b.metrics[k]; if (m.value === null) continue; n++; if (v >= m.low! && v <= m.high!) ok++; } } expect(warned > 10 || ok / n > 0.88, `${ok} of ${n} inside, ${warned} warned`).toBe(true); });
});
describe('attack: good clips refused', () => {
  const half: Partial<Golfer> = { armTop: -65, shoulderTop: 45, hipTop: 20, back: 0.7, down: 0.3 };
  test('a half swing with a wedge filmed from behind (true hand speed about 5 m/s)', () => { let seen = 0; for (const seed of many(860000, 15)) if (event(read(shot(seed, 'down_the_line', { g: half })), 'top')) seen++; expect(seen).toBeGreaterThanOrEqual(12); });
  test('a child about 1.1 to 1.25 m tall, perfect landmarks and a perfect scale', () => { let refused = 0; for (const seed of many(892000, 15)) if (read(shot(seed, 'face_on', { faults: CLEAN, g: { size: seed % 2 ? 0.72 : 0.64 } })).warnings.includes('body_scale_wrong')) refused++; expect(refused).toBeLessThanOrEqual(1); });
});
describe('attack: event times', () => {
  test('top at 60 pictures a second, face on: inside its range', () => { let ok = 0; const late: number[] = []; for (const seed of many(840000, 40)) { const x = shot(seed, 'face_on', { fps: 60 }), e = event(read(x), 'top')!; late.push(1000 * (e.timeS - x.T.top)); if (Math.abs(e.timeS - x.T.top) < 1.96 * e.sdS) ok++; } expect(ok, `middle error ${late.sort((a, b) => a - b)[20].toFixed(0)} ms`).toBeGreaterThanOrEqual(35); });
  test('lead arm level coming down in a three-quarter swing, from behind', () => { let ok = 0, n = 0; for (const seed of many(830000, 30)) { const x = shot(seed, 'down_the_line', { g: { armTop: -90, shoulderTop: 65, down: 0.3 } }), e = event(read(x), 'lead_arm_level_down'); if (!e || x.T.armDown === null) continue; n++; if (Math.abs(e.timeS - x.T.armDown) < 1.96 * e.sdS) ok++; } expect(n).toBeGreaterThan(8); expect(ok / n).toBeGreaterThan(0.85); });
});
describe('attack: camera off square', () => {
  test('12 degrees off square, face on: side tilt at address holds, or a warning is given', () => { let ok = 0, n = 0; for (const seed of many(700000, 30)) { const x = shot(seed, 'face_on', { cam: { yaw: seed % 2 ? 12 : -12 } }), b = read(x), m = b.metrics.spineSideTiltAddress, v = x.T.at(x.s.start - 0.05).side; if (m.value === null || b.warnings.length) continue; n++; if (v >= m.low! && v <= m.high!) ok++; } expect(ok / Math.max(1, n)).toBeGreaterThan(0.85); });
});
describe('attack: broken input', () => {
  test('one picture with an empty landmark list does not stop the analysis', () => { const x = shot(850001, 'face_on'); expect(() => read(x, x.frames.map((q, i) => i === 20 ? { ...q, image: [] } : q))).not.toThrow(); });
  test('missing depth never becomes a shown number', () => { const x = shot(850001, 'down_the_line'), m = read(x, x.frames.map(q => q.world ? { ...q, world: q.world.map(p => ({ ...p, z: NaN })) } : q)).metrics.shoulderTurnTop; expect(m.value === null || isFinite(m.value)).toBe(true); });
});
