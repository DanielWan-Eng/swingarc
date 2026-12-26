import { describe, expect, test } from 'vitest';
import { analyseTiming } from '../engine/decode/timing';
import { checkClip } from '../engine/quality/clipCheck';
import { applyRate, dropRepeats, looksSlowed, readScan } from '../engine/decode/slowed';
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
describe('no rate given, but the file shows pictures twice (TV and YouTube copies do)', () => {
  test('repeats are dropped, real time is kept, and the true picture rate is told', () => {
    const r = dropRepeats(scan())!; expect(r.timesS.length).toBe(300); expect(r.timing.medianFps).toBeCloseTo(30, 6); expect(r.timing.captureFps).toBeCloseTo(30, 6); expect(r.timing.rateFrom).toBe('file'); expect(r.timing.timeScale).toBeCloseTo(1, 6);
    r.timesS.forEach((t, i) => expect(t).toBeCloseTo(r.fileTimesS[i], 6)); expect(r.timing.ballSpeedPossible).toBe(false);
    const said = checkClip({ timing: r.timing, codec: 'avc', width: 1920, height: 1080, shown: r.slowed.repeats / r.timesS.length + 1 }); expect(said[0].title).toMatch(/30 different pictures/);
  });
  test('an ordinary clip, an unclear one, and one that mixes speeds are left alone', () => {
    expect(dropRepeats(scan(twice.map(() => 3)))).toBeNull(); expect(dropRepeats(scan(twice.map(() => 0.02)))).toBeNull();
    expect(dropRepeats(scan(twice.map((_, i) => i < 360 ? (i % 2 ? 0.05 : 3) : 3)))).toBeNull();
  });
});
describe('TV slow motion: each picture held for 6 or 8 frames', () => {
  const holds = [6, 6, 6, 6, 8], d: number[] = []; for (let i = 0; i < 90; i++) d.push(0.02, 0.01, 0, 0, 0.02, 0.01); const still = d.length; for (let k = 0; d.length < still + 260; k++) { d.push(2); for (let j = 1; j < holds[k % 5]; j++) d.push(j % 2 ? 0 : 0.03); }
  const s = readScan(at(d.length, 60), d, d.map(flat));
  test('uneven repeats are dropped, and it is known to be slowed by an unknown amount', () => {
    const r = dropRepeats(s)!; expect(r.slowed.newFps).toBeCloseTo(60 / 6.4, 0); expect(r.slowed.unknown).toBe(true); expect(r.timing.ballSpeedPossible).toBe(false);
    const move = r.fileTimesS.filter(t => t > (still + 5) / 60 && t < (still + 250) / 60).map(t => Math.round(t * 60)); expect(move.every(i => d[i] === 2)).toBe(true); r.timesS.forEach((t, i) => expect(Math.abs(t - r.fileTimesS[i])).toBeLessThan(0.1));
    expect(checkClip({ timing: r.timing, codec: 'avc', width: 1920, height: 1080, shown: 6.4 })[0].title).toMatch(/slow motion/);
  });
  test('told it was filmed at 30, it goes back to real time', () => { const r = applyRate(s, 30, 'stated'); expect(r.slowed!.slowdown).toBeCloseTo(3.2, 1); expect(r.timing.captureFps).toBe(30); });
  test('uneven repeats are not trusted for ball speed', () => expect(applyRate(s, 240, 'stated').timing.refused).toMatch(/uneven/));
});
