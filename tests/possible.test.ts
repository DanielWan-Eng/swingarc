import { expect, test } from 'vitest';
import { possiblePair } from '../engine/quality/possible';
import { rng } from './synth';
test('an impossible pair is brought back to what a club can do, both within their ranges', () => { const p = possiblePair({ ball: 139, ballSd: 22, club: 66, clubSd: 6 }, 1.45); expect(p.changed).toBe(true); expect(p.ball / p.club).toBeLessThan(1.45); expect(p.ball).toBeGreaterThan(139 - 2.2 * 22); expect(p.club).toBeLessThan(66 + 2.2 * 6); expect(p.ballSd).toBeLessThan(22); });
test('a normal pair is left exactly as measured', () => { expect(possiblePair({ ball: 150, ballSd: 3, club: 104, clubSd: 3 }, 1.52)).toMatchObject({ ball: 150, club: 104, ballSd: 3, clubSd: 3, changed: false }); });
test('two sharp readings that contradict each other are not papered over', () => { expect(possiblePair({ ball: 170, ballSd: 1.5, club: 85, clubSd: 1.5 }, 1.5)).toMatchObject({ changed: false, impossible: true }); });
test('on random shots it brings the answers closer to the truth, and the ranges still hold it', () => {
  const g = rng(5); let was = 0, now = 0, held = 0, n = 0; for (let k = 0; k < 3000; k++) { const club = 70 + 45 * g.u(), ball = club * (1.3 + 0.18 * g.u()), m = { ball: ball + 20 * g.n(), ballSd: 20, club: club + 8 * g.n(), clubSd: 8 }, p = possiblePair(m, 1.5); if (!p.changed) continue; n++; was += Math.abs(m.ball - ball); now += Math.abs(p.ball - ball); held += +(Math.abs(p.ball - ball) < 1.96 * p.ballSd); }
  expect(n).toBeGreaterThan(300); expect(now).toBeLessThan(0.85 * was); expect(held / n).toBeGreaterThan(0.93);
});
