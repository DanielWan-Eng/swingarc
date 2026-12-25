import { describe, expect, test } from 'vitest';
import { buildAnalysis } from '../engine/analysis';
import { analyseTiming, type RateFrom } from '../engine/decode/timing';
import { checkClip } from '../engine/quality/clipCheck';
const run = (rateFrom: RateFrom) => buildAnalysis({
  clip: { id: 'a', view: 'face_on', width: 1920, height: 1080, frameCount: 900, medianFps: 240, timeScale: rateFrom === 'file' ? 1 : 1 / 8, rateFrom, captureFps: 240, handedness: 'right', club: 'driver' }, calibration: null,
  launch: { speedMps: 70, speedSd: 0.5, launchDeg: 12, launchSdDeg: 0.3, startDeg: 0, impactTimeS: 1, impactSdS: 1e-4, used: 8 }, clubSpeed: { speedMps: 48, sd: 0.6, used: 9 },
}).metrics;
describe('a speed that rests on a frame rate the file does not hold is never called measured', () => {
  test.each([['stated', 'filmed at 240 fps, as you said'], ['video', 'filmed at 240 fps, worked out from the full-speed part of the video']] as const)('%s rate', (from, why) => {
    const m = run(from);
    for (const k of ['ballSpeed', 'clubSpeed']) { expect(m[k].label).toBe('calculated'); expect(m[k].assumptions).toContain(why); }
    for (const k of ['carry', 'peakHeight', 'flightTime', 'landingAngle']) expect(m[k].assumptions).toContain(why);
    expect(m.launchAngle.label).toBe('measured'); // an angle does not depend on the clock
  });
  test('the file\'s own times stay measured', () => {
    const m = run('file'); expect([m.ballSpeed.label, m.clubSpeed.label]).toEqual(['measured', 'measured']); expect(JSON.stringify(m)).not.toMatch(/filmed at/);
  });
});
test('a slowed clip is not told that all its frames are here', () => {
  const timing = analyseTiming(Array.from({ length: 900 }, (_, i) => i / 240), { captureFps: 240, rateFrom: 'stated' });
  expect(checkClip({ timing, codec: 'avc', width: 1920, height: 1080 }).map(c => c.id)).not.toContain('converted');
});
