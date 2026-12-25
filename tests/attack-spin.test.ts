// Faults found by the attacker. A test that fails here is a fault that still stands.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { estimateSpin } from '../engine/spin/impact';
import { carryWithSpin, whatHelps } from '../engine/spin/carry';
import { CLUBS, type Club } from '../engine/quality/clubs';
import { fly, makeAccel, type Vec3 } from '../engine/flight/fly';
import { fitFlightSpin, type SpinView, type Spot } from '../engine/spin/flightSpin';
const L = (...a: any[]) => console.log(...a), R = Math.PI / 180;
const rnd = (seed: number) => { let a = seed >>> 0; const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); };
/** level camera at `pos`, turned `yaw` from the target line and up by `pitch` */
const cam = (pos: Vec3, yaw: number, pitch: number, f: number): SpinView['project'] => (p, lean) => { const e = pitch + lean, F = [Math.cos(yaw) * Math.cos(e), Math.sin(e), Math.sin(yaw) * Math.cos(e)], Rt = [-Math.sin(yaw), 0, Math.cos(yaw)], U = [-Math.cos(yaw) * Math.sin(e), Math.cos(e), -Math.sin(yaw) * Math.sin(e)], d = p.map((x, i) => x - pos[i]), dot = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], z = dot(F); return { u: f * dot(Rt) / z, v: -f * dot(U) / z }; };
function path(o: { mph: number; la: number; st?: number; rpm: number; ax?: number; wt?: number; wr?: number; rho?: number }, times: number[]) {
  const v = o.mph * .44704, st = (o.st ?? 0) * R, acc = makeAccel({ spinRpm: o.rpm, startDeg: o.st ?? 0, axisDeg: o.ax ?? 0, windTail: o.wt ?? 0, windRight: o.wr ?? 0, rho: o.rho }); let p: Vec3 = [0, 0, 0], u: Vec3 = [v * Math.cos(o.la * R) * Math.cos(st), v * Math.sin(o.la * R), v * Math.cos(o.la * R) * Math.sin(st)], t = 0; const out: Vec3[] = [];
  for (const w of times) { while (t < w - 1e-9) { const h = Math.min(1e-3, w - t), a = acc(u, t); p = p.map((x, j) => x + h * u[j] + h * h * a[j] / 2) as Vec3; u = u.map((x, j) => x + h * a[j]) as Vec3; t += h; } out.push(p); } return out;
}
const side: SpinView = { project: cam([40, 1.5, -45], Math.PI / 2, .15, 1500), leanSd: .002 }, behind: SpinView = { project: cam([-4, 1.3, 0], 0, .1, 1500), leanSd: .002 };
const T = (n: number, fps = 60, t0 = .03) => Array.from({ length: n }, (_, i) => t0 + i / fps);
const see = (P: Vec3[], t: number[], v: SpinView, n: () => number, sd = .4, off = 0, lean = 0): Spot[] => P.map((p, i) => { const q = v.project(p, lean); return { t: t[i] + off, u: q.u + sd * n(), v: q.v + sd * n(), sdPx: sd }; });
/** Many made-up drives through fitFlightSpin with one thing about the picture a little wrong. Counts how often each 95% range holds the truth. */
function tryFlights(v: SpinView, frames: number, seed: number, f: { rho?: number; focal?: number; badPx?: number }) {
  const N = 80, miss: number[] = [], side: number[] = []; let spin = 0, axis = 0, better = 0;
  for (let k = 0; k < N; k++) {
    const n = rnd(seed + k), rpm = 2700 * Math.exp(.32 * n()), ax = 5 * n(), t = T(frames), o = { mph: 150 * (1 + .03 * n()), la: 12 + 1.5 * n(), st: 1.5 * n(), rpm, ax, rho: f.rho }, P = path(o, t), s = see(P, t, v, n, .4, 0, .002 * n());
    if (f.focal) for (const q of s) { q.u *= f.focal; q.v *= f.focal; } if (f.badPx) { const g = 7 * Math.abs(n()), l = s[s.length - 1]; l.u += f.badPx * Math.cos(g); l.v += f.badPx * Math.sin(g); }
    const r = fitFlightSpin(s, v, { prior: { rpm: 2700, sdLog: .32 }, ballMph: 150, launchDeg: 12, launchSd: 2, windSd: 0, impact: { t: 0, sd: .001 } })!, e = P[P.length - 1], S = o.st * R;
    if (r.low < rpm && rpm < r.high) spin++; if (Math.abs(r.axisDeg - ax) < 1.96 * r.axisSd) axis++; if (r.better) better++; miss.push(Math.log(r.rpm / rpm)); side.push(Math.abs(r.sidewaysM - (e[2] * Math.cos(S) - e[0] * Math.sin(S))));
  }
  side.sort((a, b) => a - b); const out = { N, spin: spin / N, axis: axis / N, better: better / N, bias: miss.reduce((a, b) => a + b, 0) / N, sidewaysMiss: side[N >> 1] }; L(JSON.stringify(f), v === behind ? 'behind' : 'side', JSON.stringify(out)); return out;
}
describe('attack: spin from the flight', () => {
  test('control: with everything known the axis range is honest', () => { expect(tryFlights(behind, 80, 91000, {}).axis).toBeGreaterThan(.9); expect(tryFlights(side, 80, 91000, {}).axis).toBeGreaterThan(.9); }, 60000);
  test('a lens guess 3 to 5% off: the axis range from behind still holds the truth', () => { const a = [.95, .97, 1.03, 1.05].map(focal => tryFlights(behind, 80, 92000, { focal }).axis); expect(Math.min(...a)).toBeGreaterThan(.9); }, 90000);
  test('one wrong last spot is dropped, or the axis range covers it', () => { const a = [8, 20, 60].map(badPx => tryFlights(side, 80, 93000, { badPx }).axis); expect(Math.min(...a)).toBeGreaterThan(.9); }, 90000);
  test('thin mountain air (1,600 m) that nobody entered', () => { const r = tryFlights(side, 80, 94000, { rho: .98 }); expect(Math.abs(r.bias)).toBeLessThan(.1); }, 60000);
});
describe('attack: spin from club, speed and launch', () => {
  const rd = (f: string) => JSON.parse(readFileSync(new URL(`./data/${f}`, import.meta.url), 'utf8')) as any[];
  test('irons are not all read low', () => {
    const rows = rd('trackman-shots.json').filter(r => r.set === 'tour-average' && r.use === 'held-out' && /iron|wedge/.test(r.club) && r.club in CLUBS), e = rows.map(r => estimateSpin(r).rpm / r.spinRpm - 1), lpga = rows.filter(r => /LPGA/.test(r.tour)), rms = (a: number[]) => Math.sqrt(a.reduce((t, x) => t + x * x, 0) / a.length);
    L('irons', e.length, 'low', e.filter(x => x < 0).length, 'ours LPGA rms', rms(lpga.map(r => estimateSpin(r).rpm / r.spinRpm - 1)), 'tour table LPGA rms', rms(lpga.map(r => CLUBS[r.club as Club].spinRpm / r.spinRpm - 1)));
    for (const r of rd('spin-launch.json').filter(r => r.kind === 'standard')) L(r.group, r.club, r.spinRpm, estimateSpin(r).rpm.toFixed(0));
    expect(e.filter(x => x < 0).length).toBeLessThan(e.length); expect(Math.abs(e.reduce((a, b) => a + b, 0) / e.length)).toBeLessThan(.08);
  });
  test('an entered average is checked: the value never sits outside its own range', () => { const c = carryWithSpin({ club: 'driver', ballMph: 150, ballSd: 1.5, launchDeg: 12, launchSd: .5, ownSpinRpm: 25 }); L('typed 25', JSON.stringify(c.spin)); expect(c.spin.rpm).toBeGreaterThanOrEqual(c.spin.low); });
});
describe('attack: carry of thin and topped shots', () => {
  const inside = (club: Club, mph: number, la: number, sd: number) => { const n = rnd(95000), N = 100; let ok = 0; const truth = fly({ ballMph: mph, launchDeg: la, spinRpm: estimateSpin({ club, ballMph: mph, launchDeg: la }).rpm })!.carryYd; for (let k = 0; k < N; k++) { const c = carryWithSpin({ club, ballMph: mph, ballSd: 1, launchDeg: la + sd * n(), launchSd: sd }, 200); if (truth >= c.lowYd && truth <= c.highYd) ok++; } L('thin', club, la, sd, 'true carry', truth.toFixed(0), 'inside', ok / N); return ok / N; };
  test('a ball that leaves just below level, launch read to 1 deg', () => { expect(Math.min(inside('driver', 150, -.3, 1), inside('7-iron', 115, -.3, 1), inside('7-iron', 115, -.3, .5))).toBeGreaterThan(.9); }, 60000);
  test('a topped ball going 5 deg down cannot have carried 190 yards', () => { const c = carryWithSpin({ club: 'driver', ballMph: 150, ballSd: 1.5, launchDeg: -5, launchSd: 1 }); L('topped', c.valueYd, c.lowYd, c.highYd); expect(c.highYd).toBeLessThan(30); });
  test('what helps: the promised yards match what typing it in really does, in the right order', () => {
    const real: Record<string, number[]> = {};
    for (const [club, ballMph, launchDeg] of [['driver', 150, 12], ['driver', 130, 13], ['driver', 165, 11], ['7-iron', 110, 17]] as [Club, number, number][]) {
      const b = { club, ballMph, ballSd: .01 * ballMph, launchDeg, launchSd: .5, outdoors: true }, half = (o: object) => { const c = carryWithSpin({ ...b, ...o }, 6000); return (c.highYd - c.lowYd) / 2; }, h = whatHelps(b), said = (re: RegExp) => h.items.find(x => re.test(x.enter))!.narrowsYd, now = half({}), own = now - half({ ownSpinRpm: estimateSpin({ club, ballMph, launchDeg }).rpm }), wind = now - half({ windTail: 0 });
      L(club, ballMph, `now said ${h.nowYd.toFixed(1)} real ${now.toFixed(1)} | own spin said ${said(/average spin/).toFixed(1)} real ${own.toFixed(1)} | wind said ${said(/^wind/).toFixed(1)} real ${wind.toFixed(1)}`); real[`${club} ${ballMph}`] = [said(/average spin/), own, said(/^wind/), wind];
    }
    const [saidOwn, own, saidWind, wind] = real['driver 150']; expect(saidOwn).toBeGreaterThan(.7 * own); expect(saidOwn > saidWind).toBe(own > wind);
  }, 60000);
});
