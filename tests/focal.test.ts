import { expect, test } from 'vitest';
import { focalFor } from '../engine/calibrate/focal';
test('the lens angle belongs to the long side, so turning the phone does not change the focal length', () => {
  expect(focalFor(1920, 1080, 69)).toBeCloseTo(1396.8, 0);
  expect(focalFor(1080, 1920, 69)).toBeCloseTo(focalFor(1920, 1080, 69), 6);
});
