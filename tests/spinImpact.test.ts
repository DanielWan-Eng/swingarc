// Spin estimate against real launch monitor shots. The fit used the averages and fitting sessions in spin-launch.json and the
// rows marked "fit" in trackman-shots.json. Everything checked as held-out below was never in the fit.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { estimateSpin } from '../engine/spin/impact';
import { fly } from '../engine/flight/fly';
import { CLUBS, type Club } from '../engine/quality/clubs';
interface Real { set: string; club: string; use: string; ballMph: number; launchDeg: number | null; spinRpm: number; heightFt: number | null; carryYd: number }
interface Known { kind: string; group: string; club: Club; ballMph: number; launchDeg: number; attackDeg?: number; spinRpm: number }
const read = <T>(f: string): T[] => JSON.parse(readFileSync(new URL(`./data/${f}`, import.meta.url), 'utf8'));
const known = read<Known>('spin-launch.json');
/** Some screens show height but no launch angle: the launch that reaches that height with the true spin. */
const launchOf = (r: Real) => { if (r.launchDeg !== null) return r.launchDeg; let a = 2, b = 40; for (let k = 0; k < 22; k++) { const m = (a + b) / 2; if (fly({ ballMph: r.ballMph, launchDeg: m, spinRpm: r.spinRpm, dt: 0.02 })!.apexYd * 3 < r.heightFt!) a = m; else b = m; } return a; };
export const held = read<Real>('trackman-shots.json').filter(r => (r.set === 'shot' || r.set === 'official') && r.use === 'held-out' && r.club in CLUBS).map(r => ({ ...r, club: r.club as Club, launch: launchOf(r) }));
const rms = (a: number[]) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);

describe('spin worked out from ball speed and launch', () => {
  test('held-out real shots from other golfers', () => {
    const rows = held.map(r => ({ r, s: estimateSpin({ club: r.club, ballMph: r.ballMph, launchDeg: r.launch }) })), err = rows.map(({ r, s }) => s.rpm / r.spinRpm - 1), table = rows.map(({ r }) => CLUBS[r.club].spinRpm / r.spinRpm - 1);
    for (const { r, s } of rows) console.log(`${r.club} ${r.ballMph} mph ${r.launch.toFixed(1)} deg: true ${r.spinRpm}, ours ${s.rpm.toFixed(0)} (${s.low.toFixed(0)} to ${s.high.toFixed(0)}), tour table ${CLUBS[r.club].spinRpm}`);
    console.log(`held-out ${rows.length} shots: usual miss ${(100 * [...err.map(Math.abs)].sort((a, b) => a - b)[err.length >> 1]).toFixed(0)}%, rms ${(100 * rms(err)).toFixed(0)}%, worst ${(100 * Math.max(...err.map(Math.abs))).toFixed(0)}%, tour table rms ${(100 * rms(table)).toFixed(0)}%`);
    expect(rows.length).toBeGreaterThanOrEqual(11); expect(rows.filter(({ r, s }) => r.spinRpm >= s.low && r.spinRpm <= s.high).length / rows.length).toBeGreaterThanOrEqual(0.9); expect(rms(err)).toBeLessThan(0.35);
  });
  test('published group averages sit well inside the range, with and without attack angle', () => {
    for (const k of known.filter(q => q.kind !== 'shot' && q.attackDeg !== undefined)) for (const attackDeg of [k.attackDeg, undefined]) {
      const s = estimateSpin({ club: k.club, ballMph: k.ballMph, launchDeg: k.launchDeg, attackDeg }); expect(k.spinRpm, `${k.group} ${k.club}`).toBeGreaterThan(s.low); expect(k.spinRpm).toBeLessThan(s.high);
    }
  });
});
describe('spin follows the physics of a glancing hit', () => {
  const d = { club: 'driver' as Club, ballMph: 150, launchDeg: 12 };
  test('hitting up gives less spin than hitting down for the same launch', () => expect(estimateSpin({ ...d, attackDeg: 4 }).rpm).toBeLessThan(0.85 * estimateSpin({ ...d, attackDeg: -4 }).rpm));
  test('a shorter club spins more', () => { const s = (['driver', '5-iron', '7-iron', '9-iron'] as Club[]).map(club => estimateSpin({ club, ballMph: 115, launchDeg: CLUBS[club].launchDeg }).rpm); expect([...s].sort((a, b) => a - b)).toEqual(s); });
  test('no launch angle still gives an answer, with a wider range', () => { const a = estimateSpin(d), b = estimateSpin({ ...d, launchDeg: null }); expect(b.sdLog).toBeGreaterThan(a.sdLog); });
  test('a poorly measured attack angle helps less than a good one', () => { const sd = (attackSd?: number) => estimateSpin({ ...d, attackDeg: 0, attackSd }).sdLog; expect(sd(3)).toBeGreaterThan(sd(0.3)); expect(sd(3)).toBeLessThan(estimateSpin(d).sdLog + 1e-9); });
  test('a typed launch monitor average is used as given and narrows the range', () => { const s = estimateSpin({ ...d, ownSpinRpm: 3100 }); expect(s.rpm).toBe(3100); expect(s.from).toBe('typed'); expect(s.sdLog).toBeLessThan(0.5 * estimateSpin(d).sdLog); });
  test('the label never says measured, and the assumptions are listed', () => { const s = estimateSpin(d); expect(s.from).toBe('estimated'); expect(s.assumptions.join(' ')).toMatch(/not measured/); });
  test('a swing far slower than any in the data widens the range', () => { const far = estimateSpin({ club: '9-iron', ballMph: 45, launchDeg: 28 }).sdLog, near = estimateSpin({ club: '9-iron', ballMph: 100, launchDeg: 22 }).sdLog; expect(Math.sqrt(far ** 2 - near ** 2)).toBeGreaterThan(0.13); }); // the added doubt itself, 13% of spin, not a share of the usual doubt
});
