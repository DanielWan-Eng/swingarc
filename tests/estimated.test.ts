import { expect, test } from 'vitest';
import { buildAnalysis } from '../engine/analysis';
import { MPH } from '../engine/flight/fly';
const go = (sdMph: number, more = {}) => buildAnalysis({ clip: { id: 'x', view: 'face_on', width: 1920, height: 1080, frameCount: 300, medianFps: 240, timeScale: 1, rateFrom: 'file', captureFps: 240, handedness: 'right', club: 'driver' }, calibration: null, launch: { speedMps: 150 * MPH, speedSd: sdMph * MPH, launchDeg: 12, launchSdDeg: 0.5, startDeg: 0, impactTimeS: 0.5, impactSdS: 0.0005, used: 8 }, clubSpeed: { speedMps: 103 * MPH, sd: 1 * MPH, used: 9 }, ...more });
test('a speed known to better than 15% is measured; a wider one is only an estimate', () => { expect(go(2).metrics.ballSpeed.label).toBe('measured'); expect(go(20).metrics.ballSpeed.label).toBe('estimated'); expect(go(20).metrics.clubSpeed.label).toBe('measured'); });
test('what is worked out from an estimate is an estimate too', () => { for (const k of ['smash', 'carry', 'peakHeight']) { expect(go(20).metrics[k].label, k).toBe('estimated'); expect(go(2).metrics[k].label, k).toBe('calculated'); } });
test('spin is shown with a wide range and never as measured', () => { const s = go(2).metrics.spin; expect(s.label).toBe('estimated'); expect(s.value!).toBeGreaterThan(1500); expect(s.value!).toBeLessThan(4000); expect((s.high! - s.low!) / s.value!).toBeGreaterThan(0.4); expect(go(2, { launch: null }).metrics.spin.reason).toBe('needs ball speed'); });
test('weather and wind move the carry the right way', () => { const c = (m: object) => go(2, m).metrics.carry.value!, base = c({}); expect(c({ windTail: 5 })).toBeGreaterThan(base); expect(c({ windTail: -5 })).toBeLessThan(base); expect(c({ weather: { tempC: 35, altitudeM: 1500 } })).toBeGreaterThan(base + 3); });
test('a ball that leaves at a fraction of the club speed was not the ball: no speed and no carry, with the reason', () => {
  const m = go(2, { launch: { speedMps: 24 * MPH, speedSd: 3 * MPH, launchDeg: 3, launchSdDeg: 1, startDeg: 0, impactTimeS: 0.5, impactSdS: 0.0005, used: 4 } }).metrics;
  for (const k of ['ballSpeed', 'launchAngle', 'carry', 'smash']) expect(m[k].value, k).toBeNull();
  expect(m.ballSpeed.reason).toMatch(/slower than the club/); expect(m.clubSpeed.value).not.toBeNull();
  expect(go(2).metrics.ballSpeed.value).not.toBeNull();
});
