// Finding the swing in a long clip where nobody marked it and no ball was seen: a golfer who walks in moves more of the picture than the swing does.
import { expect, test, vi } from 'vitest';
import { analyseClip, type PoseFrame } from '../engine/analyseClip';
import { analyseBody, handsPeak, planPose } from '../engine/body';
import { camera, film, golfer, REAL, swing } from '../engine/body/testing/skeleton';
import { PAIRS, type View } from '../engine/body/landmarks';
import { fakeClip } from './fakeClip';
vi.setConfig({ testTimeout: 60000 });
const views: View[] = ['face_on', 'down_the_line'], WALK = 6;
/** Six seconds of walking in with swinging arms, then the swing, seen 12 times a second. */
function long(seed: number, view: View) {
  const s = swing(golfer(seed)), c = camera(view, seed), f = film(s, c, seed, { faults: REAL, every: () => 1 }), stand = f.frames.find(q => q.image)!.image!, picks = planPose(f.times, {}),
   tall = Math.abs(stand[PAIRS.ankle[0]].y - stand[PAIRS.shoulder[0]].y);
  const walk: PoseFrame[] = Array.from({ length: WALK * 12 }, (_, i) => { const t = i / 12, arm = 0.17 * tall * Math.sin(2 * Math.PI * 0.95 * t); return { t, image: stand.map((p, j) => ({ ...p, x: p.x + (WALK - t) * 0.8 * tall + (j === PAIRS.wrist[0] ? arm : j === PAIRS.wrist[1] ? -arm : 0) })) }; });
  return { frames: [...walk, ...picks.map(i => ({ ...f.frames[i], t: f.frames[i].t + WALK }))], hit: s.hit + WALK, s };
}
test.each(views)('%s: the swing is found, not the walk up to the ball', view => { let far = 0; for (let seed = 700; seed < 724; seed++) { const x = long(seed, view), at = handsPeak(x.frames); if (at === null || Math.abs(at - x.hit) > 0.35) far++; } expect(far).toBeLessThan(2); });
test('nobody in the picture, or somebody only walking: no guess', () => { expect(handsPeak([0, 1, 2, 3].map(t => ({ t, image: null })))).toBeNull(); const x = long(730, 'face_on'); expect(handsPeak(x.frames.filter(q => q.t < WALK))).toBeNull(); });
test('a long clip with no ball: the body is looked for through all of it, then closely around the swing', async () => {
  const W = 160, H = 90, times = Array.from({ length: 300 }, (_, i) => i / 30), x = long(731, 'face_on'), asked: ({ impactS: number; uncertainS: number } | null)[] = []; // the picture changes most at 2 s, the walk
  const clip = fakeClip({ times, width: W, height: H, grey: (i, q) => { const o = new Uint8Array(q.w * q.h).fill(140), at = 80 + 60 * Math.tanh((times[i] - 2) * 6); for (let y = 0; y < q.h; y++) for (let u = 0; u < q.w; u++) if (Math.abs(u + q.x - at) < 7) o[y * q.w + u] = 20; return o; } });
  await analyseClip(clip, { club: 'driver', view: 'down_the_line', pose: async h => { asked.push(h); return h ? [] : x.frames; } });
  expect(asked).toHaveLength(2); expect(asked[0]).toBeNull(); expect(Math.abs(asked[1]!.impactS - x.hit)).toBeLessThan(0.35);
});
test('a "body" standing on its head is not a golfer: a foot next to a ball can look like one to the tracker', () => {
  for (const view of views) for (let seed = 740; seed < 744; seed++) {
    const s = swing(golfer(seed)), c = camera(view, seed), f = film(s, c, seed, { faults: REAL, every: () => 1 }), over = f.frames.map(q => ({ ...q, image: q.image && q.image.map(p => ({ ...p, y: c.h - p.y })) }));
    expect(handsPeak(planPose(f.times, {}).map(i => over[i]))).toBeNull(); const b = analyseBody(over, { view, handedness: s.g.hand, width: c.w, height: c.h, times: f.times }); expect(b.events).toEqual([]); for (const k in b.metrics) { expect(b.metrics[k].value, k).toBeNull(); expect(b.metrics[k].reason).toBeTruthy(); } expect(b.warnings).toContain('body_often_lost');
  }
});
