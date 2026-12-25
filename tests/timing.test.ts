import { describe, expect, test } from 'vitest';
import { analyseTiming } from '../engine/decode/timing';
const at = (n: number, fps: number, t0 = 0) => Array.from({ length: n }, (_, i) => t0 + i / fps);
describe('frame timing, spec stage 1', () => {
  test('a true 240 fps clip', () => {
    const r = analyseTiming(at(1200, 240));
    expect(r.medianFps).toBeCloseTo(240, 3); expect(r.verdict).toBe('high_speed'); expect(r.dropped).toEqual([]);
  });
  test('a flattened clip is called out', () => {
    const r = analyseTiming(at(150, 30));
    expect(r.verdict).toBe('flattened'); expect(r.ballSpeedPossible).toBe(false);
  });
  test('60 fps is enough for swing but not ball speed', () => {
    const r = analyseTiming(at(300, 59.94));
    expect(r.verdict).toBe('swing_only'); expect(r.ballSpeedPossible).toBe(false);
  });
  test('finds dropped frames and says where', () => {
    const t = at(600, 240); t.splice(300, 2);
    const r = analyseTiming(t);
    expect(r.dropped).toEqual([{ afterFrame: 299, timeS: 299 / 240, missing: 2 }]);
  });
  test('variable rate: slow start then 240', () => {
    const a = at(30, 30), r = analyseTiming([...a, ...at(960, 240, 1)]);
    expect(r.variable).toBe(true); expect(r.medianFps).toBeCloseTo(240, 0);
    expect(r.segments.map(s => Math.round(s.fps))).toEqual([30, 240]);
  });
  test('timestamps out of decode order are sorted, repeats are counted', () => {
    const r = analyseTiming([0, 2 / 240, 1 / 240, 3 / 240, 3 / 240, 4 / 240]);
    expect(r.duplicates).toBe(1); expect(r.frameCount).toBe(6); expect(r.medianFps).toBeCloseTo(240, 0);
  });
  test('an already slowed file is fixed by timeScale', () => {
    const r = analyseTiming(at(1200, 30), { captureFps: 240 });
    expect(r.timeScale).toBeCloseTo(1 / 8, 6); expect(r.captureFps).toBeCloseTo(240, 6);
    expect(r.verdict).toBe('high_speed');
  });
  test('says whether the rate came from the file or from a person', () => {
    expect(analyseTiming(at(300, 240)).rateFrom).toBe('file'); expect(analyseTiming(at(300, 30), { captureFps: 240 }).rateFrom).toBe('stated');
  });
  test('refuses an empty clip', () => { expect(() => analyseTiming([0])).toThrow(/at least 2 frames/); });
});
