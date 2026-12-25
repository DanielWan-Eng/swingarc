// Carry with its range against real shots that were not used in any fit: only ball speed, launch and club go in, the way video gives them.
import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { carryProblem, carryWithSpin, whatHelps } from '../engine/spin/carry';
import { CLUBS, type Club } from '../engine/quality/clubs';
import { fly } from '../engine/flight/fly';
const drive = { club: 'driver' as Club, ballMph: 150, ballSd: 1.5, launchDeg: 12, launchSd: 0.5 };
interface Real { set: string; club: string; use: string; ballMph: number; launchDeg: number | null; spinRpm: number; heightFt: number | null; carryYd: number; tour?: string }
const rows: Real[] = JSON.parse(readFileSync(new URL('./data/trackman-shots.json', import.meta.url), 'utf8'));
const launchOf = (r: Real) => { if (r.launchDeg !== null) return r.launchDeg; let a = 2, b = 40; for (let k = 0; k < 22; k++) { const m = (a + b) / 2; if (fly({ ballMph: r.ballMph, launchDeg: m, spinRpm: r.spinRpm, dt: 0.02 })!.apexYd * 3 < r.heightFt!) a = m; else b = m; } return a; };
describe('carry with an honest range', () => {
  test('held-out real shots: the true carry is inside the range', () => {
    const held = rows.filter(r => (r.set === 'shot' || r.set === 'official') && r.use === 'held-out' && r.club in CLUBS); let inside = 0; const miss: number[] = [];
    for (const r of held) {
      const c = carryWithSpin({ club: r.club as Club, ballMph: r.ballMph, ballSd: 0.01 * r.ballMph, launchDeg: launchOf(r), launchSd: 0.5 }), old = fly({ ballMph: r.ballMph, launchDeg: launchOf(r), spinRpm: CLUBS[r.club as Club].spinRpm })!.carryYd;
      const ok = r.carryYd >= c.lowYd && r.carryYd <= c.highYd; if (ok) inside++; miss.push(100 * Math.abs(c.valueYd / r.carryYd - 1)); console.log(`${r.club} ${r.ballMph}: true ${r.carryYd}, ours ${c.valueYd.toFixed(0)} (${c.lowYd.toFixed(0)} to ${c.highYd.toFixed(0)}), with the tour spin table ${old.toFixed(0)}${ok ? '' : ' OUTSIDE'}`);
    }
    miss.sort((a, b) => a - b); console.log(`carry, ${held.length} held-out shots: usual miss ${miss[miss.length >> 1].toFixed(1)}%, worst ${miss[miss.length - 1].toFixed(1)}%, inside ${inside}`);
    expect(inside / held.length).toBeGreaterThanOrEqual(0.9); expect(miss[miss.length >> 1]).toBeLessThan(4);
  });
  test('the middle of the range is the answer, and typing your spin narrows it', () => {
    const a = carryWithSpin(drive), b = carryWithSpin({ ...drive, ownSpinRpm: 2800 }); expect(a.valueYd).toBeGreaterThan(a.lowYd); expect(a.valueYd).toBeLessThan(a.highYd); expect(b.highYd - b.lowYd).toBeLessThan(0.85 * (a.highYd - a.lowYd));
  });
  test('unknown weather outdoors widens the range, entering it narrows it', () => {
    const w = (o: object) => { const c = carryWithSpin({ ...drive, ownSpinRpm: 2800, ...o }); return c.highYd - c.lowYd; }, open = w({ outdoors: true }), wind = w({ outdoors: true, windTail: 0, windRight: 0 }), all = w({ outdoors: true, windTail: 0, windRight: 0, weather: { tempC: 25, altitudeM: 0, humidity: 0.5 } });
    expect(wind).toBeLessThan(open); expect(all).toBeLessThan(wind);
  });
  test('cold air shortens the shot, wind behind lengthens it', () => { const c = (o: object) => carryWithSpin({ ...drive, ...o }).valueYd; expect(c({ weather: { tempC: 0 } })).toBeLessThan(c({ weather: { tempC: 30 } }) - 3); expect(c({ windTail: 4 })).toBeGreaterThan(c({}) + 4); });
  test('still-air assumptions are written down', () => { const a = carryWithSpin(drive).assumptions.join(', '); expect(a).toMatch(/no wind/); expect(a).toMatch(/25 °C/); expect(a).toMatch(/sea level/); });
  test('what a golfer can type in, and how many yards each takes off the range', () => {
    for (const [name, s] of Object.entries({ drive, '7-iron': { club: '7-iron' as Club, ballMph: 110, ballSd: 1.1, launchDeg: 17, launchSd: 0.5 }, wedge: { club: 'pitching-wedge' as Club, ballMph: 88, ballSd: 0.9, launchDeg: 25, launchSd: 0.5 } })) {
      const h = whatHelps({ ...s, outdoors: true }); console.log(`${name}, outdoors, nothing entered: +/- ${h.nowYd.toFixed(1)} yd | ` + h.items.map(x => `${x.enter} -${x.narrowsYd.toFixed(1)}`).join(', '));
      expect(h.items.map(x => x.narrowsYd)).toEqual([...h.items.map(x => x.narrowsYd)].sort((a, b) => b - a)); expect(h.items.every(x => x.narrowsYd >= 0 && x.narrowsYd < h.nowYd)).toBe(true);
    }
  });
  test('fast enough for a phone', () => { // best of 6: other work on a shared machine can only make a run slower, never faster
    const best = (f: () => void) => Math.min(...Array.from({ length: 6 }, () => { const t = performance.now(); f(); return performance.now() - t; })), a = best(() => carryWithSpin({ ...drive, outdoors: true })), b = best(() => whatHelps({ ...drive, outdoors: true }));
    console.log(`carry ${a.toFixed(0)} ms, what helps ${b.toFixed(0)} ms`); expect(a).toBeLessThan(400); expect(b).toBeLessThan(400);
  }, 30000);
  test('typed values that cannot be right are left out and said so, never thrown', () => {
    const usual = carryWithSpin(drive); for (const o of [{ ownSpinRpm: 25 }, { ownSpinRpm: 100000 }, { ownSpinRpm: -2500 }, { ownSpinRpm: NaN }, { weather: { humidity: 50 } }, { weather: { tempC: NaN } }, { weather: { pressureHpa: 30 } }, { windTail: NaN }, { windTail: 400 }]) { const c = carryWithSpin({ ...drive, ...o }); expect([c.valueYd, c.lowYd, c.highYd], JSON.stringify(o)).toEqual([usual.valueYd, usual.lowYd, usual.highYd]); expect(c.assumptions.join(), JSON.stringify(o)).toMatch(/cannot be right, so it was not used|cannot be right for this club/); }
    expect(carryWithSpin({ ...drive, attackDeg: NaN }).valueYd).toBe(usual.valueYd); expect(whatHelps({ ...drive, ownSpinRpm: 25 }).items.some(x => /average spin/.test(x.enter))).toBe(true);
  });
  test('measured numbers that cannot be used give a reason that can be asked for first', () => {
    expect(carryProblem(drive)).toBeNull(); for (const o of [{ ballMph: NaN }, { ballMph: 0 }, { launchDeg: NaN }, { launchSd: NaN }, { ballSd: Infinity }]) { expect(carryProblem({ ...drive, ...o }), JSON.stringify(o)).toMatch(/^needs /); expect(() => carryWithSpin({ ...drive, ...o })).toThrow(/needs/); }
  });
  test('a ball that may have started downwards says so', () => { expect(carryWithSpin({ ...drive, launchDeg: -5 }).assumptions[0]).toMatch(/no carry/); expect(carryWithSpin({ ...drive, launchDeg: 0.5 }).lowYd).toBe(0); });
});
