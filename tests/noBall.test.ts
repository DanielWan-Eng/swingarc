import { expect, test } from 'vitest';
import { analyseClip } from '../engine/analyseClip';
import { planPose } from '../engine/body';
import { fakeClip } from './fakeClip';
// A dark arm sweeping across a plain lawn, quickest at 1.2 s, and no ball anywhere.
test('with no ball to be seen, the body is still looked at closely around the quickest moment', async () => {
  const W = 320, H = 180, times = Array.from({ length: 60 }, (_, i) => i / 30), at = (t: number) => 160 + 120 * Math.tanh((t - 1.2) * 6);
  const clip = fakeClip({ times, width: W, height: H, grey: (i, q) => { const o = new Uint8Array(q.w * q.h).fill(140), x = at(times[i]); for (let y = 0; y < q.h; y++) for (let u = 0; u < q.w; u++) if (Math.abs(u + q.x - x) < 14 && y + q.y > 40 && y + q.y < 120) o[y * q.w + u] = 20; return o; } });
  let asked: { impactS: number; uncertainS: number } | null = null; const r = await analyseClip(clip, { club: 'driver', view: 'down_the_line', pose: async h => { asked = h; return []; } });
  expect(r.fit).toBeNull(); expect(asked).not.toBeNull(); expect(asked!.impactS).toBeGreaterThan(1); expect(asked!.impactS).toBeLessThan(1.4);
  const picks = planPose(times, asked!), swing = times.flatMap((t, i) => t > 0.7 && t < 1.5 ? [i] : []); expect(swing.every(i => picks.includes(i))).toBe(true);
});
