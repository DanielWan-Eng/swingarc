// Air density from what a golfer can look up: temperature, altitude, humidity or pressure. Ideal gas law for damp air.
export interface Weather { tempC?: number; altitudeM?: number; /** 0 to 1 */ humidity?: number; /** read at the course, not "corrected to sea level" */ pressureHpa?: number }
/** What is assumed for anything not entered, and how far a day outdoors usually is from it (1 sd). Assumptions, not measurements. */
export const USUAL = { tempC: 25, altitudeM: 0, humidity: 0.5 }, OPEN_SD = { tempC: 8, altitudeM: 250, humidity: 0.2, pressureHpa: 8, wind: 2.5 };
/** Pressure of the standard atmosphere, hPa. */
export const pressureAt = (altitudeM: number) => 1013.25 * (1 - 2.25577e-5 * altitudeM) ** 5.25588;
/** Density of damp air, kg/m³. Water vapour is lighter than dry air. Vapour pressure is Buck's formula. */
export function density(tempC: number, pressureHpa: number, humidity: number) {
  const wet = humidity * 6.1121 * Math.exp((18.678 - tempC / 234.5) * tempC / (257.14 + tempC)), K = tempC + 273.15;
  return 100 * ((pressureHpa - wet) / (287.058 * K) + wet / (461.495 * K));
}
/** A typed value that cannot be right (or is not a number) counts as not entered, and the golfer is told. */
export function believable(x: number | null | undefined, low: number, high: number, name: string, notes: string[]) { if (x === undefined || x === null) return undefined; if (x >= low && x <= high) return x; notes.push(`the ${name} entered (${x}) cannot be right, so it was not used`); return undefined; }
export function checkWeather(w: Weather, notes: string[]): Weather { return { tempC: believable(w.tempC, -40, 60, 'temperature in °C', notes), altitudeM: believable(w.altitudeM, -500, 6000, 'altitude in metres', notes), humidity: believable(w.humidity, 0, 1, 'humidity from 0 to 1', notes), pressureHpa: believable(w.pressureHpa, 450, 1090, 'pressure in hPa', notes) }; }
/** Density with its 1 sd. `open`: outdoors with unknown weather, so whatever is missing may be well off the usual values. */
export function airDensity(w: Weather, open = false): { rho: number; sd: number; assumed: string[] } {
  const notes: string[] = []; w = checkWeather(w, notes);
  const t = w.tempC ?? USUAL.tempC, h = w.humidity ?? USUAL.humidity, alt = w.altitudeM ?? USUAL.altitudeM, p = w.pressureHpa ?? pressureAt(alt), rho = density(t, p, h), S = OPEN_SD, off = (x: number) => x - rho, un = open ? 1 : 0;
  const parts = [off(density(t + (w.tempC === undefined ? un * S.tempC : 1), p, h)), off(density(t, p, h + (w.humidity === undefined ? un * S.humidity : 0.05))), // an entered value is still only good to 1 °C and 5%
    w.pressureHpa !== undefined ? off(density(t, p + 1, h)) : off(density(t, p + (open || w.altitudeM !== undefined ? S.pressureHpa : 0), h)), w.pressureHpa === undefined && w.altitudeM === undefined ? off(density(t, pressureAt(alt + un * S.altitudeM), h)) : 0];
  const assumed = [...notes, ...(w.tempC === undefined ? [`${USUAL.tempC} °C`] : []), ...(w.altitudeM === undefined && w.pressureHpa === undefined ? ['sea level'] : [])];
  return { rho, sd: Math.hypot(...parts), assumed };
}
