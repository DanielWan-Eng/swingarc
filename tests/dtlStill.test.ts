// Phone held in the hand: the movement is found from the picture, taken out, and whatever is left over widens the ranges.
import { expect, test } from 'vitest';
import { HELD, Stiller, type Pose } from '../engine/dtl/still';
import { analyseBehind } from '../engine/dtl/behind';
import { fitBehindFlight } from '../engine/dtl/flightFit';
import { fitBothFlight } from '../engine/dtl/both';
import { scene } from './dtlSim.test';
import { benchView } from './dtlBench';
import { BehindBallFinder } from '../engine/dtl/ballFinder';
import { rng } from './synth';
const W = 320, H = 400;
/** Soft random texture seen by a phone that slid and turned a little, with a big thing walking through it. */
function view(p: Pose, seed: number, walkX: number) {
  const g = rng(5), n = rng(seed), waves = Array.from({ length: 40 }, () => [0.02 + 0.5 * g.u(), 0.02 + 0.5 * g.u(), 6.3 * g.u(), 6 * g.u()]), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = x - p.x, b = y - p.y, X = a + p.turn * (b - H / 2), Y = b - p.turn * (a - W / 2); let v = 120; for (const [k, l, f, s] of waves) v += s * Math.sin(k * X + l * Y + f); if (Math.abs(x - walkX) < 40 && y > 90) v = 60 + 20 * Math.sin(0.3 * (x - walkX)); o[y * W + x] = v + 2 * n.n(); } return o;
}
const off = (S: Stiller, p: Pose, q: Pose) => Math.max(...[[30, 40], [290, 60], [160, 380]].map(([a, b]) => { const m = S.move(p, a, b), t = S.move(q, a, b); return Math.hypot(m[0] - t[0], m[1] - t[1]); })), slid = (i: number): Pose => ({ ...HELD, x: 0.35 * i, y: -0.25 * i, turn: 0.0004 * i });
test('finds a slide and a turn to a tenth of a pixel', () => { const S = new Stiller(view(HELD, 1, -999), W, H); let at = HELD; for (let i = 1; i <= 12; i++) { at = S.find(view(slid(i), 1 + i, -999), at); expect(S.sdPx).toBeLessThan(0.2); expect(off(S, at, slid(i))).toBeLessThan(0.15); } }, 30000);
test('a person filling a quarter of the picture walks through: right within the stated doubt, or says it is not known', () => {
  const S = new Stiller(view(HELD, 1, 60), W, H); let at = HELD, unknown = 0; for (let i = 1; i <= 12; i++) { at = S.find(view(slid(i), 1 + i, 60 + 12 * i), at); if (isFinite(S.sdPx)) expect(off(S, at, slid(i))).toBeLessThan(3 * S.sdPx); else unknown++; } expect(unknown).toBeLessThan(5);
}, 30000);
test('a blank picture gives no answer instead of a guess', () => { const S = new Stiller(new Float32Array(W * H).fill(200), W, H); expect(S.find(new Float32Array(W * H).fill(201), HELD)).toEqual(HELD); expect(S.sdPx).toBe(Infinity); });
test('spots not known to be steadied get a wider range than steadied ones', () => {
  for (const i of [70001, 70002, 70003]) { const s = scene(i, { known: { height: true, tape: true }, lastS: 0.6 }), loose = s.seen.map(p => ({ ...p, steadyPx: undefined })), a = fitBehindFlight(s.setup, s.seen, { spinRpm: s.clubSpin })!.solved, b = fitBehindFlight(s.setup, loose, { spinRpm: s.clubSpin })!.solved; expect(b.cov[7][7]).toBeGreaterThan(2 * a.cov[7][7]); }
}, 30000);
test('something that left at another moment than the hit is not taken for the ball', () => {
  const c = benchView(905, 'down_the_line'), i = { setup: c.setup, balls: c.balls, heads: c.heads, shafts: c.shafts, topS: c.topS, hand: c.shot.o.hand, club: c.club }, good = analyseBehind({ ...i, hit: { t: c.impactS + 0.001, sd: 0.002 } }), bad = analyseBehind({ ...i, hit: { t: c.impactS - 0.03, sd: 0.002 } });
  expect(good.metrics.ballSpeed.value).not.toBeNull(); expect(bad.metrics.ballSpeed.value).toBeNull(); expect(bad.metrics.ballSpeed.reason).toMatch(/moment of the hit/); expect(bad.hitS).toBe(c.impactS - 0.03);
}, 30000);
test('right or left hand set wrong: no shaft plane is shown', () => {
  const c = benchView(905, 'down_the_line'), r = analyseBehind({ setup: c.setup, balls: c.balls, heads: c.heads, shafts: c.shafts, topS: c.topS, hand: c.shot.o.hand === 'left' ? 'right' : 'left', club: c.club }); for (const k of ['shaftPlaneAddress', 'shaftPlaneDown', 'shaftPlaneImpact']) { expect(r.metrics[k].value).toBeNull(); expect(r.metrics[k].reason).toMatch(/left/); }
}, 30000);
test('two clips: bad values and phones that were not steadied do not break the joining', () => {
  const a = benchView(2004, 'down_the_line'), b = benchView(2004, 'face_on'), worse = <T extends object>(p: T[]) => p.map((x, i) => i === 3 ? { ...x, u: NaN } : { ...x, steadyPx: undefined });
  const r = fitBothFlight({ setup: { ...a.setup, horizon: a.setup.horizon }, seen: worse(a.balls) }, { setup: { ...b.setup, horizon: [] }, seen: worse(b.balls) }, { spinRpm: 7000 }); expect(r.ok).toBe(true); if (r.ok && r.ballSpeed.value !== null) { const t = a.shot.truth.ballMph * 0.44704; expect(t).toBeGreaterThan(r.ballSpeed.low!); expect(t).toBeLessThan(r.ballSpeed.high!); }
}, 60000);
/** A finder whose careful look agrees with a first lock in only some of the pictures. */
function sure(agree: (i: number) => boolean) {
  const s = scene(70001), f = new BehindBallFinder(s.setup, { impactS: s.t0, spinRpm: s.clubSpin }) as any, K = Array.from({ length: 10 }, (_, i) => ({ t: s.t0 + (i + 1) / 240, g: new Uint8Array(1), steady: 0.1, spots: null })); f.kept = K; f.track = [50, 0.3, 0, 0, 9, 0];
  f.follow = (t: number) => { const i = K.findIndex(k => k.t === t), hit = agree(i); f.tried.push({ t, hit }); if (hit) f.seen.push({ t, u: 1, v: 1 }); f.open = 0.001; }; f.replay(); return f;
}
test('a first lock that the careful look does not confirm in half the pictures is undone, and the search goes on', () => {
  const bad = sure(i => i % 5 === 0); expect(bad.track).toBeNull(); expect(bad.seen.length).toBe(0); expect(bad.kept.length).toBe(10); expect(bad.done).toBe(false);
  const good = sure(i => i % 5 !== 0); expect(good.track).not.toBeNull(); expect(good.seen.length).toBe(8); expect(good.kept.length).toBe(0);
});
test('without one fitting ball size a track must be there in 4 of 5 pictures, or it is withheld with a reason', () => {
  const s = scene(70001), run = (sized: number, seen: (i: number) => boolean) => { const f = new BehindBallFinder(s.setup, { impactS: s.t0, spinRpm: s.clubSpin }) as any; f.track = [50, 0.3, 0, 0, Math.log(s.clubSpin), 0]; f.sure = true; for (let i = 1; i <= 18; i++) { const t = s.t0 + i / 240, hit = seen(i); f.tried.push({ t, hit }); if (hit) f.seen.push({ t, u: 1, v: 1, ...(i <= sized && { diameterPx: 9 }) }); } return { n: f.finish().length, why: f.why }; };
  const some = (i: number) => i % 3 !== 2; expect(run(1, some)).toEqual({ n: 12, why: null }); expect(run(0, () => true)).toEqual({ n: 18, why: null }); const none = run(0, some); expect(none.n).toBe(0); expect(none.why).toMatch(/size/);
});
