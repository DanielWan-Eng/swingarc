import { describe, expect, test } from 'vitest';
import { analyseTiming } from '../engine/decode/timing';
import { checkClip, estimateAnalysis } from '../engine/quality/clipCheck';
const clip = (fps: number, o: Partial<{ codec: string; width: number; height: number }> = {}) =>
  ({ timing: analyseTiming(Array.from({ length: Math.round(fps * 4) }, (_, i) => i / fps)), codec: 'hevc', width: 1920, height: 1080, ...o });
const ids = (c: ReturnType<typeof clip>) => checkClip(c).map(x => x.id);
describe('clip check', () => {
  test('an original 240 fps HEVC landscape clip has no complaints', () => expect(ids(clip(240))).toEqual([]));
  test('a 30 fps file is called out and says how to pick the original', () => {
    const r = checkClip(clip(30, { codec: 'avc' }));
    expect(r[0].level).toBe('warn'); expect(r[0].fix).toMatch(/Options/);
  });
  test('60 fps still allows swing data', () => { const r = checkClip(clip(60)); expect(r[0].id).toBe('no_ball_speed'); expect(r[0].level).toBe('warn'); });
  test('portrait and low resolution are flagged', () => expect(ids(clip(240, { width: 720, height: 1280 }))).toEqual(['low_resolution', 'portrait']));
  test('upright: says the speeds can be wrong, not just that less flight is seen', () => { const r = checkClip(clip(240, { width: 1080, height: 1920 })); expect(r).toHaveLength(1); expect(r[0].level).toBe('warn'); expect(r[0].title).toMatch(/speed/i); expect(r[0].fix).toMatch(/sideways/); });
  test('H.264 at 1080p 240 means the phone converted it', () => expect(ids(clip(240, { codec: 'avc' }))).toEqual(['converted']));
  test('dropped frames are reported', () => {
    const t = Array.from({ length: 900 }, (_, i) => i / 240); t.splice(400, 3);
    expect(checkClip({ timing: analyseTiming(t), codec: 'hevc', width: 1920, height: 1080 })[0].id).toBe('dropped_frames');
  });
});
test('time estimate counts decoding, reading pixels during the swing, body tracking and model start-up', () => {
  // 1,200 frames decoded at 5 ms = 6 s. Pixels read for 1.5 s of swing = 360 frames at 10 ms = 3.6 s.
  // Body tracking: 60 scan + 84 every-frame + 69 every-fourth = 213 runs at 40 ms = 8.52 s. Start-up 2 s.
  const e = estimateAnalysis({ decodeMsPerFrame: 5, pixelMsPerFrame: 10, poseMsPerRun: 40, startupS: 2, fps: 240, clipS: 5 });
  expect(e.poseRuns).toBe(213); expect(e.totalS).toBeCloseTo(20.12, 2); expect(e.withinBudget).toBe(true);
  expect(estimateAnalysis({ decodeMsPerFrame: 5, pixelMsPerFrame: 40, poseMsPerRun: 40, startupS: 2, fps: 240, clipS: 5 }).withinBudget).toBe(false);
});
test('a 30 fps file may be slow motion that was slowed already, so it asks instead of saying the slow motion is gone', () => {
  const t = analyseTiming(Array.from({ length: 300 }, (_, i) => i / 30)), c = checkClip({ timing: t, codec: 'hevc', width: 1920, height: 1080 }).find(q => q.id === 'flattened')!;
  expect(c.level).toBe('warn'); expect(c.title).not.toMatch(/gone/); expect(c.title).toMatch(/30 frames per second/); expect(c.fix).toMatch(/filmed/i);
});
test('a long or very big video: says to trim it before starting, a normal one does not', () => {
  const ids = (n: number, fps: number, width: number, height: number) => checkClip({ timing: analyseTiming(Array.from({ length: n }, (_, i) => i / fps)), codec: 'hevc', width, height, pictures: n }).filter(q => q.id === 'long_video');
  expect(ids(3625, 30, 3840, 2160)).toHaveLength(1); expect(ids(7200, 240, 1920, 1080)[0].fix).toMatch(/Trim/); expect(ids(2400, 240, 1920, 1080)).toEqual([]); expect(ids(600, 60, 3840, 2160)).toEqual([]);
});
