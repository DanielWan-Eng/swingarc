// Real TrackMan numbers against our flight model. Rows marked "fit" set the constants; every check below uses only "held-out" rows.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fly, MPH } from '../engine/flight/fly';
interface Row { set: string; source: string; ballMph: number; launchDeg: number | null; spinRpm: number; carryYd: number; heightFt: number | null; landDeg: number | null; club: string; windTailMph?: number; use: 'fit' | 'held-out' }
const rows: Row[] = JSON.parse(readFileSync(new URL('./data/trackman-shots.json', import.meta.url), 'utf8')), held = rows.filter(r => r.use === 'held-out');
const shot = (r: Row, launchDeg: number) => fly({ ballMph: r.ballMph, launchDeg, spinRpm: r.spinRpm, windTail: (r.windTailMph ?? 0) * MPH, dt: 0.02 })!;
/** Some screens show height but no launch angle: find the launch that gives that height, then only carry is tested. */
const launch = (r: Row) => { let a = 2, b = 40; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (shot(r, m).apexYd * 3 < r.heightFt!) a = m; else b = m; } return a; };
const carryErr = (r: Row) => 100 * (shot(r, r.launchDeg ?? launch(r)).carryYd / r.carryYd - 1), apexErr = (r: Row) => 100 * (shot(r, r.launchDeg!).apexYd * 3 / r.heightFt! - 1);
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length, size = (a: number[]) => mean(a.map(Math.abs)), worst = (a: number[]) => Math.max(...a.map(Math.abs));
const real = held.filter(r => r.set === 'shot' || r.set === 'official'), iron = (r: Row) => /iron|wedge/.test(r.club), apexKnown = (r: Row) => r.heightFt !== null && r.launchDeg !== null;

describe('flight model against real TrackMan shots it was not fitted to', () => {
  test('the two official drives are held out', () => expect(rows.filter(r => r.set === 'official').map(r => r.use)).toEqual(['held-out', 'held-out']));
  test('carry on real shots has no lean and a small error', () => {
    const e = real.map(carryErr);
    expect(e.length).toBe(12); expect(Math.abs(mean(e))).toBeLessThan(1.5); expect(size(e)).toBeLessThan(2.5); expect(worst(e)).toBeLessThan(5);
  });
  test('drives over 180 mph: carry within 2%, height within 4%', () => {
    const r = held.filter(q => q.set === 'official');
    expect(worst(r.map(carryErr))).toBeLessThan(2); expect(worst(r.map(apexErr))).toBeLessThan(4);
  });
  test('irons, including TrackMan\'s own wind table', () => {
    const r = held.filter(q => iron(q) && q.set !== 'tour-average');
    expect(size(r.map(carryErr))).toBeLessThan(2.5); expect(worst(r.map(carryErr))).toBeLessThan(5); expect(size(r.filter(apexKnown).map(apexErr))).toBeLessThan(4);
  });
  test('2023 tour averages, driver to wedge', () => {
    const r = held.filter(q => q.set === 'tour-average');
    expect(Math.abs(mean(r.map(carryErr)))).toBeLessThan(1); expect(size(r.map(carryErr))).toBeLessThan(2.5); expect(size(r.map(apexErr))).toBeLessThan(6);
  });
});
