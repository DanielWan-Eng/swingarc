import { describe, expect, test } from 'vitest';
import { fly, MPH } from '../engine/flight/fly';
// Pinned outputs of our own model, so a change cannot slip in unseen. The check against real shots is flightReal.test.ts.
describe('flight model, spec 7.4', () => {
  test.each([
    [171, 10.4, 2545, 285.0, 33.8, 37.9, 6.90], [123, 16.1, 7124, 170.3, 34.0, 48.7, 6.60],
    [140, 12.0, 2900, 220.2, 24.7, 34.7, 5.86], [110, 17.0, 6700, 150.5, 26.9, 45.5, 5.86],
    [90, 25.0, 8800, 115.7, 27.5, 48.3, 5.64],
  ])('%d mph %d deg %d rpm', (ballMph, launchDeg, spinRpm, carry, apex, land, time) => {
    const r = fly({ ballMph, launchDeg, spinRpm })!;
    expect(Math.abs(r.carryYd - carry)).toBeLessThan(0.06);
    expect(Math.abs(r.apexYd - apex)).toBeLessThan(0.06);
    expect(Math.abs(r.landDeg - land)).toBeLessThan(0.06);
    expect(Math.abs(r.timeS - time)).toBeLessThan(0.006);
  });
  // TrackMan's own table: a 10 or 20 mph wind on a 6-iron. https://www.trackman.com/blog/golf/normalization-feature-explained
  test.each([[130, 14.7, 6088, [-41, -18, 14, 23]], [110, 18.6, 5950, [-31, -13, 9, 15]]])('wind on a %d mph iron matches TrackMan within 3 yd', (ballMph, launchDeg, spinRpm, want) => {
    const c = (mph: number) => fly({ ballMph, launchDeg, spinRpm, windTail: mph * MPH })!.carryYd;
    [-20, -10, 10, 20].forEach((mph, i) => expect(Math.abs(c(mph) - c(0) - want[i])).toBeLessThan(3));
  });
  test('thicker air shortens a drive, and no spin still lands', () => {
    const d = { ballMph: 171, launchDeg: 10.4, spinRpm: 2545 };
    expect(fly({ ...d, rho: 1.225 })!.carryYd).toBeLessThan(fly(d)!.carryYd);
    expect(fly({ ballMph: 100, launchDeg: 12, spinRpm: 0 })!.carryYd).toBeGreaterThan(50);
  });
});
