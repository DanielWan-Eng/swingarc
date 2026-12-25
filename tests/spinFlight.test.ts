// Spin from the curve of the flight, on made-up flights with known spin. The camera and the noise are known here, so this is the best case.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { fly, makeAccel, RHO, type Vec3 } from '../engine/flight/fly';
import { fitFlightSpin, joinSpin, LIFT_SD, spinKnownFrom, type SpinView } from '../engine/spin/flightSpin';
import { estimateSpin } from '../engine/spin/impact';
export const pinhole = (pos: Vec3, look: Vec3, f: number): SpinView['project'] => { // plain camera, level sideways, that may point `lean` radians too high
  const n = (v: Vec3): Vec3 => { const d = Math.hypot(...v); return [v[0] / d, v[1] / d, v[2] / d]; }, base = n([look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]]), flat = Math.hypot(base[0], base[2]);
  return (p, lean) => { const e = Math.asin(base[1]) - lean, F: Vec3 = [base[0] / flat * Math.cos(e), Math.sin(e), base[2] / flat * Math.cos(e)], R: Vec3 = [-base[2] / flat, 0, base[0] / flat], U: Vec3 = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]].map(x => -x) as Vec3;
    const d: Vec3 = [p[0] - pos[0], p[1] - pos[1], p[2] - pos[2]], z = d[0] * F[0] + d[1] * F[1] + d[2] * F[2]; return { u: f * (d[0] * R[0] + d[1] * R[1] + d[2] * R[2]) / z, v: -f * (d[0] * U[0] + d[1] * U[1] + d[2] * U[2]) / z }; };
};
const gauss = (seed: number) => { let a = seed >>> 0; const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); };
/** Positions from the real flight model, stepped finely. */
export function truePath(mph: number, launch: number, start: number, spinRpm: number, axisDeg: number, wind: [number, number], times: number[]): Vec3[] {
  const R = Math.PI / 180, v = mph * 0.44704, acc = makeAccel({ spinRpm, startDeg: start, axisDeg, windTail: wind[0], windRight: wind[1] }); let p: Vec3 = [0, 0, 0], u: Vec3 = [v * Math.cos(launch * R) * Math.cos(start * R), v * Math.sin(launch * R), v * Math.cos(launch * R) * Math.sin(start * R)], t = 0; const h = 5e-4, out: Vec3[] = [];
  for (const want of times) { while (t < want - 1e-9) { const s = Math.min(h, want - t), a = acc(u, t); p = p.map((x, j) => x + s * u[j] + s * s * a[j] / 2) as Vec3; u = u.map((x, j) => x + s * a[j]) as Vec3; t += s; } out.push(p); } return out;
}
const side: SpinView = { project: pinhole([40, 1.5, -45], [40, 8, 0], 1500), leanSd: 0.002 }, behind: SpinView = { project: pinhole([-4, 1.3, 0], [30, 5, 0], 1500), leanSd: 0.002 };

describe('spin from the curve of the flight', () => {
  // "all known": lens calibrated and air measured, which has to be said now that both are doubted unless told. "usual": neither is.
  test.each([['all known', { ...side, lensSd: 0 }, { rho: RHO, rhoSd: 0 }, 0.05], ['usual', side, {}, 0.15]] as [string, SpinView, { rho?: number; rhoSd?: number }, number][])('a long flight seen from the side gives spin back, and its range holds the truth: %s', (name, side, air, most) => {
    let inside = 0; const N = 40, miss: number[] = [];
    for (let k = 0; k < N; k++) {
      const n = gauss(900 + k), spin = 2600 * Math.exp(0.25 * n()), mph = 140 + 12 * n(), t = Array.from({ length: 80 }, (_, i) => 0.005 + i / 60), P = truePath(mph, 12 + 2 * n(), 1.5 * n(), spin, 4 * n(), [0, 0], t), lean = 0.002 * n(), bow = [0.5 * n(), 0.5 * n()], hump = (i: number) => 4 * (i / 79) * (1 - i / 79);
      const r = fitFlightSpin(P.map((p, i) => { const q = side.project(p, lean); return { t: t[i], u: q.u + bow[0] * hump(i) + 0.4 * n(), v: q.v + bow[1] * hump(i) + 0.4 * n(), sdPx: 0.4 }; }), side, { prior: { rpm: 2600, sdLog: 0.32 }, ballMph: 140, launchDeg: 12, impact: { t: 0, sd: 0.001 }, windSd: 0, liftSd: 0, ...air })!;
      const e = Math.log(r.rpm / spin); miss.push(Math.abs(e)); if (Math.abs(e) < 1.96 * r.sdLog) inside++;
    }
    console.log(`side view, 1.3 s, ${name}: usual miss ${(100 * miss.sort((a, b) => a - b)[N >> 1]).toFixed(1)}%, worst ${(100 * miss[N - 1]).toFixed(1)}%, inside range ${inside}/${N}`);
    expect(inside).toBeGreaterThanOrEqual(36); expect(miss[N >> 1]).toBeLessThan(most);
  });
  test('three metres of flight say nothing: the estimate stays where it was', () => {
    const n = gauss(5), view: SpinView = { project: pinhole([0.5, 1, -4], [1.2, 0.6, 0], 1500), leanSd: 0.01 }, t = Array.from({ length: 10 }, (_, i) => 0.002 + i / 240), P = truePath(150, 12, 0, 4500, 0, [0, 0], t);
    const r = fitFlightSpin(P.map((p, i) => { const q = view.project(p, 0); return { t: t[i], u: q.u + 0.3 * n(), v: q.v + 0.3 * n(), sdPx: 0.3 }; }), view, { prior: { rpm: 2700, sdLog: 0.32 }, ballMph: 150, launchDeg: 12 })!;
    expect(r.sdLog).toBeGreaterThan(0.28); expect(r.better).toBe(false);
  });
  test('the lift part of the flight model is itself uncertain, so spin from flight never claims better than that', () => expect(joinSpin({ rpm: 2700, sdLog: 0.32 }, { rpm: 3000, sdLog: 0.01 }).sdLog).toBeGreaterThan(0.8 * (0.32 * LIFT_SD) / Math.hypot(0.32, LIFT_SD)));
  test('joining weighs the two by how good they are', () => { const a = joinSpin({ rpm: 2500, sdLog: 0.3 }, { rpm: 3500, sdLog: 0.05 }), b = joinSpin({ rpm: 2500, sdLog: 0.3 }, { rpm: 3500, sdLog: 2 }); expect(a.rpm).toBeGreaterThan(3100); expect(b.rpm).toBeLessThan(2550); expect(a.sdLog).toBeLessThan(0.3); });
  /** made-up drives with wind, a lens and camera distance that are both off, and four spots that are not the ball */
  const messy = (pos: Vec3, look: Vec3, seed: number, given: Partial<SpinView>, distanceToo: boolean) => {
    const N = 40, hit = { spin: 0, axis: 0, side: 0, dropped: 0 }, R = Math.PI / 180; for (let k = 0; k < N; k++) {
      const n = gauss(seed + k), spin = 2700 * Math.exp(0.3 * n()), axis = 6 * n(), st = 1.5 * n(), t = Array.from({ length: 80 }, (_, i) => 0.03 + i / 60), P = truePath(150 + 5 * n(), 12 + 1.5 * n(), st, spin, axis, [2.5 * n(), 2.5 * n()], t), z = 1 + 0.03 * n(), D = distanceToo ? z : 1, by = (v: Vec3): Vec3 => v.map(x => x * D) as Vec3, real = pinhole(by(pos), [by(pos)[0] + look[0] - pos[0], by(pos)[1] + look[1] - pos[1], by(pos)[2] + look[2] - pos[2]], 1500 * z), lean = 0.002 * n();
      const seen = P.map((p, i) => { const q = real(p, lean); return { t: t[i], u: q.u + 0.4 * n(), v: q.v + 0.4 * n(), sdPx: 0.4 }; }), wrong = [3 + k, 79 - k % 5, 50].map(i => { seen[i].u += 25 + 10 * n(); seen[i].v -= 25 + 10 * n(); return i; }); seen[20].u = NaN;
      const r = fitFlightSpin(seen, { project: pinhole(pos, look, 1500), leanSd: 0.002, ...given }, { prior: { rpm: 2700, sdLog: 0.32 }, ballMph: 150, launchDeg: 12, impact: { t: 0, sd: 0.001 }, windSd: 2.5 })!, e = P[79];
      if (spin > r.low && spin < r.high) hit.spin++; if (Math.abs(r.axisDeg - axis) < 1.96 * r.axisSd) hit.axis++; if (Math.abs(r.sidewaysM - (e[2] * Math.cos(st * R) - e[0] * Math.sin(st * R))) < 1.96 * r.sidewaysSd) hit.side++; if ([20, ...wrong].every(i => r.dropped.includes(i))) hit.dropped++;
    } console.log(`wind, lens 3% off, four wrong spots, camera at ${pos}: inside ${JSON.stringify(hit)} of ${N}`); return hit;
  };
  test('wrong spots are dropped and named, and every range still holds with wind and a doubtful lens', () => {
    for (const h of [messy([40, 1.5, -45], [40, 8, 0], 21000, {}, false), messy([-4, 1.3, 0], [30, 5, 0], 22000, { pos: [-4, 1.3, 0] }, true)]) { expect(h.dropped).toBe(40); expect(Math.min(h.spin, h.axis, h.side)).toBeGreaterThanOrEqual(36); }
  }, 90000);
  test('metres of flight before the curve beats the club estimate', () => {
    const prior = estimateSpin({ club: 'driver', ballMph: 150, launchDeg: 12 }), shot = { ballMph: 150, launchDeg: 12, spinRpm: prior.rpm, priorSd: prior.sdLog }, show = (n: string, r: ReturnType<typeof spinKnownFrom>) => { console.log(`${n}: ${r.metres === null ? 'never in 3 s' : r.metres.toFixed(0) + ' m'} | ` + r.table.filter((_, i) => i % 2 === 0).map(x => `${x.metres.toFixed(0)}m ${(100 * x.sdLog).toFixed(0)}%`).join(' ')); return r; };
    const calm = show('side, no wind', spinKnownFrom(side, { ...shot, windSd: 0 })), windy = show('side, wind unknown', spinKnownFrom(side, { ...shot, windSd: 2.5 })), back = show('behind, no wind', spinKnownFrom(behind, { ...shot, windSd: 0 })), backWind = show('behind, wind unknown', spinKnownFrom(behind, { ...shot, windSd: 2.5 })); show('side, no wind, lens and air known', spinKnownFrom({ ...side, lensSd: 0 }, { ...shot, windSd: 0, rhoSd: 0 })); show('behind, no wind, lens and air known', spinKnownFrom({ ...behind, lensSd: 0 }, { ...shot, windSd: 0, rhoSd: 0 })); show('behind, wind and tilt (0.6 deg) unknown', spinKnownFrom({ ...behind, leanSd: 0.01 }, { ...shot, windSd: 2.5 })); show('iron, side, no wind', spinKnownFrom(side, { ballMph: 115, launchDeg: 17, spinRpm: 5500, priorSd: 0.2, windSd: 0 }));
    expect(calm.metres!).toBeGreaterThan(10); expect(windy.metres ?? 1e9).toBeGreaterThanOrEqual(calm.metres!); expect(backWind.metres ?? 1e9).toBeGreaterThanOrEqual(back.metres ?? 1e9);
  });
  test('spin axis from behind: the range holds the truth, also when a side wind bends the ball', () => {
    let inside = 0; const N = 40, miss: number[] = [];
    for (let k = 0; k < N; k++) {
      const n = gauss(4000 + k), axis = 8 * n(), lean = 0.002 * n(), wind: [number, number] = [2.5 * n(), 2.5 * n()], t = Array.from({ length: 90 }, (_, i) => 0.03 + i / 60), P = truePath(145 + 8 * n(), 12 + 2 * n(), 2 * n(), 2700 * Math.exp(0.3 * n()), axis, wind, t);
      const r = fitFlightSpin(P.map((p, i) => { const q = behind.project(p, lean); return { t: t[i], u: q.u + 0.4 * n(), v: q.v + 0.4 * n(), sdPx: 0.4 }; }), behind, { prior: { rpm: 2700, sdLog: 0.32 }, ballMph: 145, launchDeg: 12, impact: { t: 0, sd: 0.001 }, windSd: 2.5 })!;
      miss.push(Math.abs(r.axisDeg - axis)); if (Math.abs(r.axisDeg - axis) < 1.96 * r.axisSd) inside++;
    }
    miss.sort((a, b) => a - b); console.log(`axis from behind, wind unknown, 1.5 s: usual miss ${miss[N >> 1].toFixed(1)} deg, 95% ${miss[37].toFixed(1)}, inside range ${inside}/${N}`); expect(inside).toBeGreaterThanOrEqual(36);
  });
});
test('real shots: spin worked back from the height they reached, which is what LIFT_SD stands for', () => {
  const read = (f: string) => JSON.parse(readFileSync(new URL(`./data/${f}`, import.meta.url), 'utf8')) as { set?: string; use?: string; kind?: string; club: string; ballMph: number; launchDeg?: number | null; spinRpm: number; heightFt?: number | null; heightYd?: number }[];
  const back = (r: ReturnType<typeof read>[number], yd: number) => { let a = Math.log(200), b = Math.log(20000); for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (fly({ ballMph: r.ballMph, launchDeg: r.launchDeg!, spinRpm: Math.exp(m), dt: 0.02 })!.apexYd < yd) a = m; else b = m; } return a - Math.log(r.spinRpm); };
  const old = read('spin-launch.json').filter(r => r.kind === 'shot'), sets = [read('trackman-shots.json').filter(r => (r.set === 'shot' || r.set === 'official') && r.use === 'held-out' && r.launchDeg && r.heightFt).map(r => back(r, r.heightFt! / 3)), old.filter(r => r.club === 'driver').map(r => back(r, r.heightYd!)), old.filter(r => r.club !== 'driver').map(r => back(r, r.heightYd!))];
  const size = sets.map(e => Math.sqrt(e.reduce((t, x) => t + x * x, 0) / e.length)); console.log(`spin from real heights, rms: ${size.map((x, i) => `${(100 * x).toFixed(0)}% (${sets[i].length} shots)`).join(', ')}`);
  expect(Math.sqrt(size.reduce((t, x) => t + x * x, 0) / 3)).toBeLessThan(1.1 * LIFT_SD);
});
