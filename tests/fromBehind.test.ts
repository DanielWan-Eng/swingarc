import { expect, test } from 'vitest';
import { analyseClip } from '../engine/analyseClip';
import { fakeClip } from './fakeClip';
test('filmed from behind: no ball or club speed, a plain reason, and the view is kept with the numbers', async () => {
  const times = Array.from({ length: 60 }, (_, i) => i / 240), clip = fakeClip({ times, width: 320, height: 180, grey: (_, q) => new Uint8Array(q.w * q.h).fill(90) });
  const r = await analyseClip(clip, { club: 'driver', view: 'down_the_line' }), m = r.analysis.metrics;
  expect(r.analysis.clip.view).toBe('down_the_line');
  for (const k of ['ballSpeed', 'launchAngle', 'clubSpeed']) { expect(m[k].value, k).toBeNull(); expect(m[k].reason, k).toMatch(/behind/); }
  expect((await analyseClip(clip, { club: 'driver' })).analysis.clip.view).toBe('face_on');
});
