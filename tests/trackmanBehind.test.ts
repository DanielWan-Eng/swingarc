// Real shots filmed from behind next to a TrackMan (youtube.com/watch?v=MTbHPLz4dWc, 60 fps, 1080p). Only ball centres read off the picture are kept here.
// Lens, camera height and ball width are not known, so they go in as wide guesses and the ranges must stay wide.
import { expect, test } from 'vitest';
import { analyseBehind } from '../engine/dtl/behind';
import { MPH } from '../engine/flight/fly';
import { SETUP_N } from '../engine/dtl/setup';
const at = (t0: number, uv: [number, number][]) => uv.map(([u, v], i) => ({ t: t0 + i / 60, u, v, sdPx: 1.5 }));
const SHOTS = [
  { name: '8 iron', club: '8-iron' as const, rest: [983, 960], ball: 92, launch: 22.4, balls: at(211.902, [[985, 849], [989, 723], [987, 627], [988, 554], [988, 496], [988, 451], [989, 411], [989, 379], [989, 352], [989, 329], [989, 309], [988, 291], [988, 275], [988, 261], [988, 249], [987, 238], [987, 228]]) },
  { name: '6 iron', club: '6-iron' as const, rest: [1001, 979], ball: 104, launch: 17.3, balls: at(251.365, [[999, 870], [997, 735], [997, 645], [996, 575], [995, 523], [995, 480], [994, 445], [993, 418], [993, 394], [992, 375], [991, 357], [991, 342], [990, 329], [990, 318], [990, 307], [989, 297], [988, 289], [988, 282], [987, 275]]) },
  { name: 'wood', club: 'driver' as const, rest: [1090, 925], ball: 119, launch: 8.2, balls: at(659.388, [[1077, 855], [1058, 746], [1047, 677], [1038, 625], [1031, 588], [1026, 557], [1022, 534], [1019, 515], [1017, 500], [1014, 486], [1012, 476], [1010, 466], [1008, 458], [1007, 451], [1006, 445]]) },
];
test.each(SHOTS)('$name: the flight model follows the real ball, the truth is in range, and nothing vague is shown', s => {
  const r = analyseBehind({ setup: { width: 1920, height: 1080, focalPx: 1500, focalSdFrac: 0.15, rest: { u: s.rest[0], v: s.rest[1], diameterPx: 16, diameterSdPx: 3 }, lensHeightM: { m: 1.2, sd: 0.3 }, target: { u: 990, sdPx: 40 } }, balls: s.balls, heads: [], club: s.club });
  const F = r.flight!, [v, launch] = F.solved.q.slice(SETUP_N), sd = (k: number) => Math.sqrt(F.solved.cov[SETUP_N + k][SETUP_N + k]), deg = 180 / Math.PI;
  expect(F.scatter).toBeLessThan(1); expect(F.used).toBeGreaterThanOrEqual(s.balls.length - 1);
  expect(Math.abs(v / MPH - s.ball)).toBeLessThan(1.96 * sd(0) / MPH); expect(Math.abs(v / MPH / s.ball - 1)).toBeLessThan(0.15); expect(Math.abs(launch * deg - s.launch)).toBeLessThan(1.96 * sd(1) * deg);
  expect(r.metrics.ballSpeed.value).toBeNull(); expect(r.metrics.ballSpeed.reason).toMatch(/followed for only/);
});
