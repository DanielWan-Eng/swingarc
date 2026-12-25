// Ball flight model from spec 7.4, refitted to TrackMan tables and real shots (tests/data/trackman-shots.json, rows marked "fit").
// Inputs: mph, degrees, rpm, m/s wind. Outputs: yards, seconds; path in metres.
export type Vec3 = [number, number, number]; // x downrange, y up, z right
export interface FlightInput {
  ballMph: number; launchDeg: number; spinRpm: number; startDeg?: number; axisDeg?: number;
  windTail?: number; windRight?: number; rho?: number; dt?: number;
}
export interface Flight { carryYd: number; sideYd: number; apexYd: number; timeS: number; landDeg: number; path: { t: number; p: Vec3 }[] }
export const MPH = 0.44704, YD = 0.9144, BALL_DIAMETER_M = 0.04267;
const M = 0.04593, R = 0.021335, G = 9.81, RAD = Math.PI / 180;
/** Air in TrackMan's normalized conditions: 25 °C, sea level. The constants below were fitted at this density. */
export const RHO = 1.184;
const C = { a: 0.1526, b: 0.7992, b2: 0.5958, c: 0.0749, v0: 24.7712, w: 1.5, l1: 0.6159, p: 0.5609, tau: 24.6 };
const add = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];

/** Acceleration of a spinning ball (m/s²) for a shot starting at startDeg with a tilted spin axis. */
export function makeAccel(i: { spinRpm: number; startDeg?: number; axisDeg?: number; windTail?: number; windRight?: number; rho?: number }) {
  const { spinRpm, startDeg = 0, axisDeg = 0, windTail = 0, windRight = 0, rho = RHO } = i;
  const area = Math.PI * R * R, az = startDeg * RAD, ax = axisDeg * RAD, w0 = spinRpm * 2 * Math.PI / 60;
  const W: Vec3 = [-Math.sin(az) * Math.cos(ax), -Math.sin(ax), Math.cos(az) * Math.cos(ax)];
  return (u: Vec3, t: number): Vec3 => {
    const r: Vec3 = [u[0] - windTail, u[1], u[2] - windRight], s = Math.hypot(...r);
    const S = R * w0 * Math.exp(-t / C.tau) / s;                       // spin ratio
    const Sd = Math.min(S, C.b / (2 * C.b2));                          // the drag curve is flat past its top
    const cd = C.a + C.b * Sd - C.b2 * Sd * Sd + C.c / (1 + Math.exp((s - C.v0) / C.w)); // drag: low for low spin, rises at low speed
    const cl = C.l1 * S ** C.p;                                        // lift, grows more slowly with more spin
    const q = 0.5 * rho * area * s * s / M, d: Vec3 = [r[0] / s, r[1] / s, r[2] / s];
    const L: Vec3 = [W[1] * d[2] - W[2] * d[1], W[2] * d[0] - W[0] * d[2], W[0] * d[1] - W[1] * d[0]];
    const n = Math.hypot(...L) || 1;
    return [-cd * q * d[0] + cl * q * L[0] / n, -cd * q * d[1] + cl * q * L[1] / n - G, -cd * q * d[2] + cl * q * L[2] / n];
  };
}

export function fly(i: FlightInput): Flight | null {
  const { ballMph, launchDeg, startDeg = 0, dt = 0.01 } = i;
  const v = ballMph * MPH, la = launchDeg * RAD, az = startDeg * RAD, acc = makeAccel(i);
  let p: Vec3 = [0, 0, 0];
  let u: Vec3 = [v * Math.cos(la) * Math.cos(az), v * Math.sin(la), v * Math.cos(la) * Math.sin(az)];
  const path = [{ t: 0, p }];
  let apex = 0;
  for (let n = 0, t = 0; t < 12; n++, t = n * dt) {
    const k1 = acc(u, t), k2 = acc(add(u, k1, dt / 2), t + dt / 2);
    const k3 = acc(add(u, k2, dt / 2), t + dt / 2), k4 = acc(add(u, k3, dt), t + dt);
    const un = u.map((x, j) => x + dt / 6 * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j])) as Vec3;
    const pn = p.map((x, j) => x + dt * u[j] + dt * dt / 6 * (k1[j] + k2[j] + k3[j])) as Vec3;
    if (pn[1] < 0) {
      const f = p[1] / (p[1] - pn[1]), q = add(p, add(pn, p, -1), f);
      path.push({ t: t + f * dt, p: q });
      return { carryYd: q[0] / YD, sideYd: q[2] / YD, apexYd: apex / YD, timeS: t + f * dt,
        landDeg: Math.atan2(-un[1], Math.hypot(un[0], un[2])) / RAD, path };
    }
    p = pn; u = un; apex = Math.max(apex, p[1]); path.push({ t: t + dt, p });
  }
  return null; // never landed: reject the inputs
}
