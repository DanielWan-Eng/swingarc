import { expect, test } from 'vitest';
import { fitBothClub, fitBothFlight } from '../engine/dtl/both';
import { fitBehindFlight } from '../engine/dtl/flightFit';
import { CLUBS } from '../engine/quality/clubs';
import { benchView } from './dtlBench';
import { rng } from './synth';
/** The same golfer and shot filmed by two phones, each with its own clock and frame times. */
export function pair(seed: number, other = seed) {
  const a = benchView(seed, 'down_the_line'), b = benchView(other, 'face_on'), g = rng(seed + 77), late = 7.3 + g.u(), spinRpm = CLUBS[a.club].spinRpm, move = <T extends { t: number }>(p: T[]) => p.map(x => ({ ...x, t: x.t + late })), side = a.shot.o.hand;
  return { a, b, spinRpm, flight: () => fitBothFlight({ setup: a.setup, seen: a.balls }, { setup: b.setup, seen: move(b.balls) }, { spinRpm }), alone: () => fitBehindFlight(a.setup, a.balls, { spinRpm }),
    club: () => fitBothClub({ setup: a.setup, seen: a.heads, hitS: a.impactS + 1e-4 * g.n(), hitSd: 1.5e-4 }, { setup: b.setup, seen: move(b.heads), hitS: b.impactS + late + 1e-4 * g.n(), hitSd: 1.5e-4 }, { hand: side, club: a.club }) };
}
const MPS = 0.44704, mid = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];
test('two views of one shot: closer than from behind alone, and the ranges hold the truth', () => {
  const both: number[] = [], alone: number[] = []; let held = 0, all = 0;
  for (let s = 900; s < 910; s++) {
    const p = pair(s), T = p.a.shot.truth, f = p.flight(), one = p.alone(); if (!f.ok) throw new Error(f.reason);
    for (const [m, t] of [[f.ballSpeed, T.ballMph * MPS], [f.launchAngle, T.launchDeg], [f.startDirection, T.startDeg], [f.spinAxis, T.axisDeg]] as const) if (m.value !== null) { all++; if (t >= m.low! && t <= m.high!) held++; }
    both.push(Math.abs(f.ballSpeed.value! / T.ballMph / MPS - 1)); alone.push(Math.abs(one!.ballSpeed.value! / T.ballMph / MPS - 1)); expect((f.ballSpeed.high! - f.ballSpeed.low!)).toBeLessThan(one!.ballSpeed.high! - one!.ballSpeed.low!);
  }
  expect(held / all).toBeGreaterThan(0.88); expect(mid(both)).toBeLessThan(0.006);
}, 60000);
test('two views of the clubhead give club speed, which one view from behind cannot', () => {
  let held = 0, all = 0; const miss: number[] = [];
  for (let s = 900; s < 908; s++) { const p = pair(s), T = p.a.shot.truth, c = p.club(); expect(c).not.toBeNull(); if (!c) continue; if (c.clubSpeed.value !== null) miss.push(Math.abs(c.clubSpeed.value / T.clubMph / MPS - 1));
    for (const [m, t] of [[c.clubSpeed, T.clubMph * MPS], [c.clubPath, T.pathDeg], [c.attackAngle, T.attackDeg]] as const) if (m.value !== null) { all++; if (t >= m.low! && t <= m.high!) held++; } }
  expect(miss.length).toBeGreaterThan(6); expect(mid(miss)).toBeLessThan(0.03); expect(held / all).toBeGreaterThan(0.88);
}, 60000);
test('clips of two different shots are refused, with the reason', () => { const f = pair(900, 901).flight(); expect(f.ok).toBe(false); if (!f.ok) expect(f.reason).toMatch(/same shot/); });
test('too little ball in one clip: refused with the reason', () => { const p = pair(903), f = fitBothFlight({ setup: p.a.setup, seen: p.a.balls }, { setup: p.b.setup, seen: p.b.balls.slice(0, 2) }, { spinRpm: 2600 }); expect(f.ok).toBe(false); });
