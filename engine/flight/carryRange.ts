import { fly } from './fly';
/** Carry with a 95% range. Uncertainty in ball speed, launch and assumed spin (±25%, spec 7.4) is pushed through the flight model. */
export function carryRange(i: { ballMph: number; launchDeg: number; spinRpm: number; ballSd: number; launchSd: number; spinSdFrac?: number; modelSdYd?: number }) {
  const { spinSdFrac = 0.25, modelSdYd = 4.1 } = i;
  const mid = fly(i);
  if (!mid) throw new Error('Flight model rejected these launch values');
  let a = 12345;
  const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const n = () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());
  const c: number[] = [];
  for (let k = 0; k < 600; k++) {
    const f = fly({ ballMph: i.ballMph + i.ballSd * n(), launchDeg: i.launchDeg + i.launchSd * n(), spinRpm: Math.max(300, i.spinRpm * (1 + spinSdFrac * n())), dt: 0.02 });
    const e = modelSdYd * n();
    if (f) c.push(f.carryYd + e);
  }
  c.sort((x, y) => x - y);
  return { valueYd: mid.carryYd, lowYd: Math.min(mid.carryYd, c[Math.floor(c.length * 0.025)]), highYd: Math.max(mid.carryYd, c[Math.floor(c.length * 0.975)]), flight: mid };
}
