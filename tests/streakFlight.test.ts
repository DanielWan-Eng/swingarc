// Speed from one to three looks at the ball, with everything about the camera's shutter unknown.
import { describe, expect, test } from 'vitest';
import { solveShortFlight, type Look, type ShortFlightInput } from '../engine/ball/shortFlight';
import tracks from './clips/quintic/tracks.json';
import truth from './clips/quintic/truth.json';
import { CAM, project, rng } from './synth';
const MPH = 0.44704, T = 1 / 240, D = CAM.f * 0.04267 / CAM.D, WIDE = D * (1 + ((CAM.u0 - CAM.cx) ** 2 + (CAM.v0 - CAM.cy) ** 2) / CAM.f ** 2) ** 0.25, HIDDEN = 40; // WIDE: how wide the ball looks where it sits, away from the middle of the picture. HIDDEN: px: an end whose place is only known from brightness
const NO_SWEEP = { seconds: 0, axis: 'y', dir: 1 } as const; // a camera that reads the whole picture at once
type Ask = { frames: number; hide?: ('tail' | 'head' | null)[]; noise?: number; readout?: { seconds: number; axis: 'x' | 'y'; dir: 1 | -1 }; club?: boolean; bounds?: boolean; other?: boolean };
/** A random shot, filmed with a random shutter time, seen in the first few frames after the hit. */
function shot(seed: number, o: Ask) {
  // other: a phone up to 20 degrees off square, a width up to 3% wrong and any driver or iron spin, all evenly spread. None of these is drawn the way the solver assumes.
  const g = rng(seed), s = o.other ? { ballMph: 60 + 125 * g.u(), launchDeg: 8 + 20 * g.u(), startDeg: 40 * g.u() - 20, spinRpm: 1800 + 5200 * g.u() } : { ballMph: 110 + 75 * g.u(), launchDeg: 8 + 10 * g.u(), startDeg: 3 * g.n(), spinRpm: 2700 * (1 + 0.25 * g.n()) }, E = T * (0.15 + 0.7 * g.u()), at = project(s, CAM), t0 = 1.2345, ph = g.u(), n = o.noise ?? 0.4, looks: Look[] = [];
  const seen = (t: number) => { let q = at(Math.max(0, t)); for (let k = 0; o.readout && k < 30; k++) q = at(Math.max(0, t + o.readout.seconds * (o.readout.axis === 'x' ? (o.readout.dir === 1 ? q.u / CAM.w : 1 - q.u / CAM.w) : q.v / CAM.h))); return q; };
  const first = E / 2 + ph * (T - 0) , ks = Array.from({ length: o.frames }, (_, k) => first + k * T); // middle of each exposure, seconds after impact; the ball is clear of its resting place throughout
  for (const [k, t] of ks.entries()) { const A = seen(t - E / 2), B = seen(t + E / 2), h = o.hide?.[k], sa = h === 'tail' ? HIDDEN : n, sb = h === 'head' ? HIDDEN : n, c = Math.cos(0.2), d = -Math.sin(0.2), ea = sa === HIDDEN ? sa * g.n() : 0, eb = sb === HIDDEN ? sb * g.n() : 0;
    looks.push({ t: t0 + t, tail: { u: A.u + n * g.n() + ea * c, v: A.v + n * g.n() + ea * d }, head: { u: B.u + n * g.n() + eb * c, v: B.v + n * g.n() + eb * d }, cov: [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(b => { const w = [c, d]; return (a === b ? n * n : 0) + (a < 2 && b < 2 && ea ? HIDDEN ** 2 * w[a] * w[b] : 0) + (a > 1 && b > 1 && eb ? HIDDEN ** 2 * w[a - 2] * w[b - 2] : 0); })) }); }
  const e = o.other ? 0.06 * g.u() - 0.03 : 0.017 * g.n(), late = o.readout ? o.readout.seconds * (o.readout.axis === 'x' ? (o.readout.dir === 1 ? CAM.u0 / CAM.w : 1 - CAM.u0 / CAM.w) : CAM.v0 / CAM.h) : 0, // the resting place is read this much after the frame time
    back = first - T - E / 2 + late <= 0 ? 1 : 2, was = first - back * T, prev = t0 + was, input: ShortFlightInput = { looks, rest: { u: CAM.u0, v: CAM.v0, diameterPx: WIDE * (1 + e), diameterSdPx: 0.017 * WIDE }, frameS: T, focalPx: CAM.f, cx: CAM.cx, cy: CAM.cy, width: CAM.w, height: CAM.h, spinRpm: 2700, startPriorSdDeg: o.other ? undefined : 3, readout: o.readout ?? NO_SWEEP }; // these made-up cameras stand square to the shot, and say so
  if (o.bounds !== false) { input.hitBefore = { t: t0 + first, e: -0.5 }; if (was + E / 2 + late <= 0) input.hitAfter = { t: prev, e: 0.5 }; else input.hitAfter = { t: prev, e: -0.5 }; }
  if (o.club) { const sd = 2.5e-4; input.contact = { t: prev, e: 0.5, delayS: -(was + E / 2 + late) + sd * g.n(), sdS: sd }; }
  return { s, E, input, mph: s.ballMph };
}
function tally(name: string, o: Ask, from: number, n: number) {
  const e: number[] = [], w: number[] = [], la: number[] = [], ex: number[] = []; let hit = 0, hitL = 0, no = 0, lowOk = 0;
  for (let k = 0; k < n; k++) { const q = shot(from + k, o), r = solveShortFlight(q.input); if (!r.ok) { no++; lowOk += +(!r.atLeastMps || r.atLeastMps / MPH < q.mph * 1.04); continue; } const v = r.fit.speedMps / MPH; e.push(Math.abs(v / q.mph - 1)); w.push(1.96 * r.fit.speedSd / r.fit.speedMps); hit += +(r.fit.low / MPH < q.mph && q.mph < r.fit.high / MPH); hitL += +(Math.abs(r.fit.launchDeg - q.s.launchDeg) < 1.96 * r.fit.launchSdDeg); la.push(Math.abs(r.fit.launchDeg - q.s.launchDeg)); ex.push(Math.abs(r.fit.exposureS / q.E - 1)); }
  const m = e.length, P = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(p * a.length)] ?? NaN;
  console.log(`${name}: answered ${m}/${n}, speed error median ${(100 * P(e, 0.5)).toFixed(1)}% p95 ${(100 * P(e, 0.95)).toFixed(1)}%, stated 95% range +-${(100 * P(w, 0.5)).toFixed(1)}%, truth inside ${(100 * hit / m).toFixed(0)}%, launch median ${P(la, 0.5).toFixed(2)} p95 ${P(la, 0.95).toFixed(2)} deg inside ${(100 * hitL / m).toFixed(0)}%, exposure median ${(100 * P(ex, 0.5)).toFixed(1)}%`);
  return { m, no, n, hit: hit / m, hitL: hitL / m, med: P(e, 0.5), p95: P(e, 0.95), wide: P(w, 0.5), lowOk };
}
describe('speed from a few looks at the ball', () => {
  test('three, then two whole streaks: within a few percent, and fewer looks never claim more', () => {
    const a = tally('3 looks', { frames: 3 }, 1000, 60), b = tally('2 looks', { frames: 2 }, 2000, 60); for (const x of [a, b]) { expect(x.m).toBe(60); expect(x.hit).toBeGreaterThan(0.88); expect(x.hitL).toBeGreaterThan(0.88); expect(x.p95).toBeLessThan(0.06); } expect(b.wide).toBeGreaterThanOrEqual(0.97 * a.wide);
  }, 240000);
  test('shots drawn unlike anything the solver assumes, and nothing said about where the phone stood: the range still holds', () => { const a = tally('3 looks, other world', { frames: 3, other: true }, 10000, 60); expect(a.m).toBeGreaterThan(50); expect(a.hit).toBeGreaterThan(0.88); expect(a.hitL).toBeGreaterThan(0.85); }, 240000);
  test('one streak and nothing else: no speed, a plain reason, and a speed it must at least have had', () => { const a = tally('1 look', { frames: 1 }, 3000, 40); expect(a.no).toBeGreaterThan(36); expect(a.lowOk).toBe(a.no); });
  test('one streak with a known shutter time gives a speed', () => { let hit = 0; for (let k = 0; k < 30; k++) { const q = shot(4000 + k, { frames: 1 }), r = solveShortFlight({ ...q.input, exposure: { seconds: q.E * (1 + 0.04 * rng(k).n()), sd: 0.04 * q.E } }); if (!r.ok) throw new Error(r.reason); hit += +(r.fit.low / MPH < q.mph && q.mph < r.fit.high / MPH); } expect(hit).toBeGreaterThan(25); });
  test('tail hidden by the club, then running out of the picture: an answer only when the moment of the hit is pinned down', () => { const a = tally('head, then tail', { frames: 2, hide: ['tail', 'head'] }, 5000, 40); expect(a.no).toBeGreaterThan(5); expect(a.hit).toBeGreaterThan(0.85); });
  test('the same with the moment the club arrives: answered with an honest range', () => { const a = tally('head, then tail, with club', { frames: 2, hide: ['tail', 'head'], club: true }, 6000, 60); expect(a.m).toBeGreaterThan(30); expect(a.hit).toBeGreaterThan(0.88); });
  test('the same end twice needs no shutter time', () => { const a = tally('head, head', { frames: 2, hide: ['tail', 'tail'] }, 7000, 40); expect(a.m).toBe(40); expect(a.hit).toBeGreaterThan(0.88); expect(a.p95).toBeLessThan(0.06); });
  test('rolling shutter is put right', () => { for (const dir of [1, -1] as const) { const a = tally(`2 looks, sweep ${dir}`, { frames: 2, readout: { seconds: 0.004, axis: 'x', dir } }, 8000, 25); expect(a.hit).toBeGreaterThan(0.85); expect(a.p95).toBeLessThan(0.06); } });
  test('one look and the club, with a sweep: the moment of the hit is read late too', () => { for (const dir of [1, -1] as const) { const a = tally(`1 look and club, sweep ${dir}`, { frames: 1, club: true, readout: { seconds: 0.0035, axis: 'x', dir } }, 8500, 40); expect(a.m).toBeGreaterThan(8); expect(a.hit).toBeGreaterThan(0.85); } });
  test('nothing said about the sweep is never taken as no sweep', () => {
    const q = shot(9100, { frames: 3 }).input, known = solveShortFlight(q), land = solveShortFlight({ ...q, readout: undefined }), up = solveShortFlight({ ...q, readout: undefined, width: 1080, height: 1920 }); if (!known.ok || !land.ok || !up.ok) throw new Error('no answer');
    const wide = (f: { low: number; high: number }) => f.high - f.low; expect(wide(land.fit)).toBeGreaterThan(1.02 * wide(known.fit)); expect(wide(up.fit)).toBeGreaterThan(1.5 * wide(known.fit)); expect(up.fit.warning).toBe('readout_unknown'); expect(known.fit.warning).toBeUndefined();
  });
  test('the ball is still being pushed when the shutter opens: "already gone" must not make the shot slow', () => { // it seems to leave about 0.2 ms after the first touch
    const e: number[] = []; for (let k = 0; k < 8; k++) { const q = shot(9200 + k, { frames: 3, noise: 0.1 }), r = solveShortFlight({ ...q.input, rest: { u: CAM.u0, v: CAM.v0, diameterPx: WIDE, diameterSdPx: 0.002 * WIDE }, hitAfter: undefined, hitBefore: { t: 1.2345 - 1.5e-4, e: 0 } }); if (!r.ok) throw new Error(r.reason); e.push(r.fit.speedMps / MPH / q.mph - 1); }
    const m = e.reduce((a, b) => a + b, 0) / e.length; console.log(`shutter opens while the ball is pushed: speed bias ${(100 * m).toFixed(1)}%`); expect(Math.abs(m)).toBeLessThan(0.012); // was -2.6%
  });
  test('filmed from behind, and said so: refused with the reason', () => { const r = solveShortFlight({ ...shot(9300, { frames: 3 }).input, view: 'down_the_line' }); expect(r.ok).toBe(false); if (!r.ok) expect(r.reason).toMatch(/behind the golfer/); });
  test('two looks that cannot be the same ball are refused', () => { const q = shot(9001, { frames: 2 }), l = q.input.looks[1]; const r = solveShortFlight({ ...q.input, looks: [q.input.looks[0], { ...l, tail: { u: l.tail.u, v: l.tail.v + 60 }, head: { u: l.head.u, v: l.head.v + 90 } }] }); expect(r.ok).toBe(false); });
});
/** Width of the outline a round ball really leaves in the picture (square root of long times short), traced point by point. */
function outline(x: number, y: number, z: number, f: number) {
  const r = 0.04267 / 2, c = [x, y, z], d = Math.hypot(x, y, z), n = c.map(v => v / d), a = Math.asin(r / d), e = [-n[1], n[0], 0].map(v => v / Math.hypot(n[0], n[1])), g = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]];
  const P = Array.from({ length: 720 }, (_, k) => { const q = k * Math.PI / 360, w = [0, 1, 2].map(j => n[j] * Math.cos(a) + Math.sin(a) * (Math.cos(q) * e[j] + Math.sin(q) * g[j])); return [f * w[0] / w[2], f * w[1] / w[2]]; });
  return 2 * Math.sqrt(Math.abs(P.reduce((s, [u, v], k) => { const [U, V] = P[(k + 1) % 720]; return s + (u * V - U * v) / 2; }, 0)) / Math.PI);
}
test('a ball low in an upright picture looks up to 3% too wide: that must not make the shot look slow', () => {
  const cam = { ...CAM, cx: 540, cy: 960, u0: 300, v0: 1500, w: 1080, h: 1920 }, z = cam.D, e: number[] = [];
  for (let k = 0; k < 6; k++) { const g = rng(70 + k), s = { ballMph: 120 + 50 * g.u(), launchDeg: 8 + 8 * g.u(), startDeg: 0, spinRpm: 2700 }, at = project(s, cam), d = outline((cam.u0 - cam.cx) * z / cam.f, (cam.v0 - cam.cy) * z / cam.f, z, cam.f); expect(d / (cam.f * 0.04267 / z)).toBeGreaterThan(1.03);
    const r = solveShortFlight({ looks: [], points: [0.4, 1.4, 2.4].map(n => ({ t: n * T, u: at(n * T).u, v: at(n * T).v, sdPx: 0.3 })), rest: { u: cam.u0, v: cam.v0, diameterPx: d, diameterSdPx: 0.002 * d }, frameS: T, focalPx: cam.f, cx: cam.cx, cy: cam.cy, width: cam.w, height: cam.h, spinRpm: 2700, startPriorSdDeg: 0.5, pitchDeg: 0, pitchSdDeg: 0.1 }); if (!r.ok) throw new Error(r.reason); e.push(r.fit.speedMps / MPH / s.ballMph - 1); }
  console.log('speed error, ball low in an upright picture:', e.map(x => (100 * x).toFixed(2) + '%').join(' ')); expect(Math.max(...e.map(Math.abs))).toBeLessThan(0.01);
});
test('a shot flying 35 degrees toward the camera: the ball growing in the picture gives it away', () => {
  let near = 0, plain = 0, inside = 0; for (let k = 0; k < 8; k++) {
    const g = rng(300 + k), s = { ballMph: 130 + 20 * g.u(), launchDeg: 12, startDeg: -35, spinRpm: 2700 }, at = project(s, CAM), E = 0.7 * T, d0 = D, looks = [0.8, 1.8, 2.8].map(n => { const A = at(n * T - E / 2), B = at(n * T + E / 2), M = at(n * T), e = () => 0.4 * g.n(); return { t: n * T, tail: { u: A.u + e(), v: A.v + e() }, head: { u: B.u + e(), v: B.v + e() }, cov: [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(b => a === b ? 0.16 : 0)), diameterPx: M.d + 0.7 * g.n(), diameterSdPx: 0.8 }; });
    const input: ShortFlightInput = { looks, rest: { u: CAM.u0, v: CAM.v0, diameterPx: d0 * (1 + ((CAM.u0 - CAM.cx) ** 2 + (CAM.v0 - CAM.cy) ** 2) / CAM.f ** 2) ** 0.25, diameterSdPx: 0.2 }, frameS: T, focalPx: CAM.f, cx: CAM.cx, cy: CAM.cy, width: CAM.w, height: CAM.h, spinRpm: 2700, startPriorSdDeg: 12, pitchDeg: 0, pitchSdDeg: 1, maxErrorFrac: 1 };
    const a = solveShortFlight(input), b = solveShortFlight({ ...input, looks: looks.map(({ diameterPx: _, diameterSdPx: __, ...l }) => { void _; void __; return l; }) }); if (!a.ok || !b.ok) throw new Error('no answer'); near += Math.abs(a.fit.speedMps / MPH / s.ballMph - 1) / 8; plain += Math.abs(b.fit.speedMps / MPH / s.ballMph - 1) / 8; inside += +(a.fit.low / MPH < s.ballMph && s.ballMph < a.fit.high / MPH);
  }
  console.log(`toward the camera: average speed error ${(100 * near).toFixed(1)}% with ball size, ${(100 * plain).toFixed(1)}% without, inside ${inside}/8`); expect(near).toBeLessThan(plain); expect(inside).toBeGreaterThanOrEqual(7);
});
describe('ten real drives, only the first few frames allowed', () => {
  // The ball's measured size drifts by 1 to 3% within each of these videos, so its size cannot be trusted to better than about 1%.
  const rows = (n: number, gap: number) => tracks.shots.map(s => {
    const p = s.points.filter(q => q.whole).filter((_, k) => k % gap === 0).slice(0, n), first = s.points[0], rest = s.rest ?? { u: first.u, v: first.v, diameterPx: 142.9 }, r = solveShortFlight({ looks: [], points: p.map(q => ({ t: q.frame / tracks.captureFps, u: q.u, v: q.v, sdPx: 0.6 })), rest: { ...rest, diameterSdPx: 1.4 }, frameS: gap / tracks.captureFps, focalPx: 1.5 * rest.diameterPx / 0.04267, cx: 427, cy: 240, width: 854, height: 480, spinRpm: 2700, startPriorSdDeg: 4, timeSdS: 1e-7 }), t = truth.shots[String(s.shot) as keyof typeof truth.shots];
    return { shot: s.shot, r, t };
  });
  test.each([[2, 1], [3, 1], [2, 4], [3, 3]])('%d frames, every %d', (n, gap) => {
    const e: number[] = []; let inside = 0, no = 0;
    for (const { shot, r, t } of rows(n, gap)) { if (!r.ok) { no++; console.log(`shot ${shot}: no speed (${r.reason})`); continue; } const v = r.fit.speedMps / MPH, lo = Math.min(t.trackman.ballMph, t.quintic.ballMph), hi = Math.max(t.trackman.ballMph, t.quintic.ballMph); e.push(v / ((lo + hi) / 2) - 1); inside += +(r.fit.low / MPH < hi && r.fit.high / MPH > lo); console.log(`shot ${shot}: ${v.toFixed(1)} (${(r.fit.low / MPH).toFixed(1)} to ${(r.fit.high / MPH).toFixed(1)}) mph, ${r.fit.launchDeg.toFixed(1)} +-${(1.96 * r.fit.launchSdDeg).toFixed(1)} deg | TrackMan ${t.trackman.ballMph} ${t.trackman.launchDeg} | lab ${t.quintic.ballMph} ${t.quintic.launchDeg}`); }
    const m = e.reduce((a, b) => a + b, 0) / e.length; console.log(`${n} frames every ${gap}: answered ${e.length}, bias ${(100 * m).toFixed(1)}%, worst ${(100 * Math.max(...e.map(Math.abs))).toFixed(1)}%, range meets the two references on ${inside}`); expect(inside).toBeGreaterThanOrEqual(Math.floor(0.9 * e.length)); expect(e.length + no).toBe(10);
  });
});
