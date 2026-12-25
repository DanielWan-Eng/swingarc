import { describe, expect, test } from 'vitest';
import { analyseTiming } from '../engine/decode/timing';
import { applyRate, looksSlowed, readScan } from '../engine/decode/slowed';
const at = (n: number, fps: number) => Array.from({ length: n }, (_, i) => i / fps), flat = () => new Float32Array(4);
const twice = at(600, 60), diff: number[] = twice.map((_, i) => i % 2 ? 0.05 : 3), scan = (d = diff) => readScan(twice, d, d.map(flat));
describe('using the rate a person gave', () => {
  test('60 fps file, pictures shown twice, filmed at 240: high speed, but marked as stated', () => {
    const r = applyRate(scan(), 240, 'stated'), T = r.timing;
    expect(T.medianFps).toBeCloseTo(240, 6); expect(T.captureFps).toBe(240); expect(T.timeScale).toBeCloseTo(1 / 8, 6); expect(T.ballSpeedPossible).toBe(true); expect(T.rateFrom).toBe('stated'); expect(T.frameCount).toBe(300); expect(r.slowed!.repeats).toBe(300);
  });
  test('unclear repeats: the stated rate is not used, and it says why', () => {
    const r = applyRate(scan(diff.map(() => 0.02)), 240, 'stated'); expect(r.timing.ballSpeedPossible).toBe(false); expect(r.timing.rateFrom).toBe('file'); expect(r.timing.refused).toMatch(/repeat/); expect(r.timesS).toEqual(twice); expect(r.slowed).toBeNull();
  });
  test('a rate below what the file shows is refused', () => { const r = applyRate(scan(), 20, 'stated'); expect(r.timing.refused).toMatch(/30 new pictures/); expect(r.timing.ballSpeedPossible).toBe(false); });
  test('a stated rate that disagrees with the video itself is called out', () => {
    const s = scan(); s.fps = 240; expect(applyRate(s, 120, 'stated').slowed!.notes.join()).toMatch(/240/); expect(applyRate(s, 240, 'stated').slowed!.notes.join()).not.toMatch(/looks like/);
  });
  test('the question is asked for 25, 30 and 60 fps files, not for real slow motion', () => {
    expect([25, 30, 59.94, 60].map(f => looksSlowed(analyseTiming(at(300, f))))).toEqual([true, true, true, true]); expect([120, 240].map(f => looksSlowed(analyseTiming(at(300, f))))).toEqual([false, false]);
  });
});
