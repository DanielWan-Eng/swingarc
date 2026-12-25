import { describe, expect, test } from 'vitest';
import { airDensity } from '../engine/spin/air';
import { fly, RHO } from '../engine/flight/fly';
// Textbook values: standard atmosphere tables (dry air), and saturated air at 30 °C from the ideal gas law with 42.5 hPa of water vapour.
describe('air density', () => {
  test.each([[15, 0, 0, 1.225], [25, 0, 0, 1.184], [8.5, 1000, 0, 1.1117], [2, 2000, 0, 1.0066], [30, 0, 1, 1.1459]])('%d °C, %d m, humidity %d', (tempC, altitudeM, humidity, want) =>
    expect(Math.abs(airDensity({ tempC, altitudeM, humidity }).rho / want - 1)).toBeLessThan(0.002));
  test('nothing entered gives the density the flight model was fitted at, within 1%', () => expect(Math.abs(airDensity({}).rho / RHO - 1)).toBeLessThan(0.01));
  test('unknown weather is less certain than known weather', () => {
    const known = airDensity({ tempC: 20, altitudeM: 100, humidity: 0.5 }), open = airDensity({}, true);
    expect(known.sd).toBeLessThan(0.012); expect(open.sd).toBeGreaterThan(3 * known.sd);
  });
  test('a pressure read at the course replaces the altitude', () => expect(airDensity({ tempC: 20, humidity: 0.5, pressureHpa: 840 }).rho).toBeCloseTo(airDensity({ tempC: 20, humidity: 0.5, pressureHpa: 840, altitudeM: 1500 }).rho, 9));
  test('thin mountain air carries a drive further', () => expect(fly({ ballMph: 167, launchDeg: 11, spinRpm: 2700, rho: airDensity({ tempC: 20, altitudeM: 1600 }).rho })!.carryYd).toBeGreaterThan(fly({ ballMph: 167, launchDeg: 11, spinRpm: 2700 })!.carryYd + 5));
});
