import { expect, test } from 'vitest';
import { smashLimit } from '../engine/quality/smash';
import { carryRange } from '../engine/flight/carryRange';
test('per-club smash limits match spec stage 9', () => {
  expect(smashLimit('driver', 0.039)).toBeCloseTo(1.62, 2);
  expect(smashLimit('7-iron', 0.039)).toBeCloseTo(1.49, 2);
  expect(smashLimit('pitching-wedge', 0.039)).toBeCloseTo(1.38, 2);
});
// Regression values from the flight model refitted to real shots; the proof against real shots is in flightReal.test.ts.
test.each([[140, 12, 2900, 220, 19], [110, 17, 6700, 151, 14], [90, 25, 8800, 116, 12]])(
  'carry range for %d mph is close to spec 7.5', (ballMph, launchDeg, spinRpm, mid, half) => {
    const r = carryRange({ ballMph, launchDeg, spinRpm, ballSd: ballMph * 0.0175, launchSd: 0.5 });
    expect(Math.abs(r.valueYd - mid)).toBeLessThan(1);
    expect(Math.abs((r.highYd - r.lowYd) / 2 - half)).toBeLessThan(5);
    expect(r.lowYd).toBeLessThan(r.valueYd); expect(r.highYd).toBeGreaterThan(r.valueYd);
  });
test('the same shot always gives the same range', () => {
  const i = { ballMph: 140, launchDeg: 12, spinRpm: 2900, ballSd: 2, launchSd: 0.5 };
  expect(carryRange(i)).toEqual(carryRange(i));
});
