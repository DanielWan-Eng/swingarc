// Ball speed and launch from tracked pixels, by fitting a real 3D launch (spec 7.2).
// Adds to the spec: gravity, drag and lift over the few visible frames, ball size when it is measured,
// rejection of wrong detections, and an error estimate for every answer.
import { BALL_DIAMETER_M, makeAccel, type Vec3 } from '../flight/fly';
import { READOUT_UNKNOWN, readoutDelay, speedErrorUnknownReadout, type Readout } from './readout';
export interface BallPoint { t: number; u: number; v: number; diameterPx?: number }
export interface LaunchInput {
  points: BallPoint[]; rest: { u: number; v: number; diameterPx: number; diameterSdPx?: number };
  focalPx: number; cx: number; cy: number; height: number; spinRpm: number;
  noisePx?: number; diameterNoisePx?: number; startPriorSdDeg?: number; readoutS?: number; rollDeg?: number;
  width?: number; readout?: Readout | 'unknown'; // rolling shutter sweep. readoutS is the older top-to-bottom form. 'unknown' widens the speed range
}
export interface LaunchFit {
  speedMps: number; launchDeg: number; startDeg: number; impactTimeS: number; direction: 1 | -1;
  speedSd: number; launchSdDeg: number; startSdDeg: number; impactSdS: number; rmsPx: number; used: number; rejected: number[];
  warning?: string;
  predict: (t: number) => { u: number; v: number };
}
const RAD = Math.PI / 180;
function solve(A: number[][], b: number[]): number[] {
  const n = b.length, m = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c]; }
  }
  return m.map((r, i) => r[n] / r[i]);
}
const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

export function fitBallLaunch(i: LaunchInput): LaunchFit | null {
  if (i.points.length < 4) return null;
  const { focalPx: f, cx, cy, rest, startPriorSdDeg = 3, noisePx } = i, W = i.width ?? 2 * cx;
  const ro = i.readout === 'unknown' ? null : i.readout ?? (i.readoutS ? { seconds: i.readoutS, axis: 'y' as const, dir: 1 as const } : null);
  const late = (u: number, v: number) => ro ? readoutDelay(u, v, { ...ro, width: W, height: i.height }) : 0; // from raw pixels: the sweep does not follow the roll
  const ca = Math.cos(-(i.rollDeg ?? 0) * RAD), sa = Math.sin(-(i.rollDeg ?? 0) * RAD);
  const level = (u: number, v: number): [number, number] => [cx + (u - cx) * ca - (v - cy) * sa, cy + (u - cx) * sa + (v - cy) * ca];
  const tRef = i.points[0].t;
  const P = i.points.map(p => { const [u, v] = level(p.u, p.v); return { t: p.t - tRef + late(p.u, p.v), u, v, d: p.diameterPx }; });
  const [u0, v0] = level(rest.u, rest.v), D0 = f * BALL_DIAMETER_M / rest.diameterPx;
  const sdK = Math.max(1e-6, (rest.diameterSdPx ?? 0) / rest.diameterPx);
  const dir: 1 | -1 = med(P.map(p => p.u)) >= u0 ? 1 : -1;
  // q = [speed, launch rad, start rad, impact time, distance factor]
  const at = (q: number[], t: number) => {
    const [s, la, st, t0, k] = q, D = D0 * k, h = t - t0;
    const V: Vec3 = [s * Math.cos(la) * Math.cos(st), s * Math.sin(la), s * Math.cos(la) * Math.sin(st)];
    const a = makeAccel({ spinRpm: i.spinRpm, startDeg: st / RAD })(V, 0);
    const p = V.map((x, j) => x * h + a[j] * h * h / 2), z = D + p[2];
    const X0 = (u0 - cx) * D / f, Y0 = -(v0 - cy) * D / f;
    return { u: cx + f * (X0 + dir * p[0]) / z, v: cy - f * (Y0 + p[1]) / z, d: f * BALL_DIAMETER_M / z };
  };
  const fit = (use: number[], sigma: number, q0: number[]) => {
    const sd = i.diameterNoisePx ?? sigma;
    const res = (q: number[]) => {
      const r: number[] = [];
      for (const n of use) { const m = at(q, P[n].t); r.push((m.u - P[n].u) / sigma, (m.v - P[n].v) / sigma); if (P[n].d) r.push((m.d - P[n].d!) / sd); }
      r.push(q[2] / (startPriorSdDeg * RAD), (q[4] - 1) / sdK);
      return r;
    };
    const step = [1e-3, 1e-5, 1e-5, 1e-8, 1e-7];
    let q = q0, r = res(q), lam = 1e-3, H: number[][] = [];
    for (let it = 0; it < 60; it++) {
      const J = step.map((h, j) => { const a = [...q], b = [...q]; a[j] += h; b[j] -= h; const ra = res(a), rb = res(b); return ra.map((x, n) => (x - rb[n]) / (2 * h)); });
      H = J.map(a => J.map(b => a.reduce((s, x, n) => s + x * b[n], 0)));
      const g = J.map(a => -a.reduce((s, x, n) => s + x * r[n], 0)), c0 = r.reduce((s, x) => s + x * x, 0);
      let ok = false, gain = 0;
      for (let tr = 0; tr < 8; tr++) {
        const dq = solve(H.map((row, a) => row.map((x, b) => a === b ? x * (1 + lam) : x)), g), qn = q.map((x, j) => x + dq[j]), rn = res(qn), c1 = rn.reduce((s, x) => s + x * x, 0);
        if (c1 <= c0) { gain = c0 - c1; q = qn; r = rn; lam /= 10; ok = true; break; }
        lam *= 10;
      }
      if (!ok || gain < 1e-10 * (1 + c0)) break;
    }
    const cov = H.map((_, j) => solve(H, H.map((_, k) => +(k === j))));
    const e = use.map(n => { const m = at(q, P[n].t); return Math.hypot(m.u - P[n].u, m.v - P[n].v); });
    return { q, cov, e, rms: Math.sqrt(e.reduce((s, x) => s + x * x, 0) / Math.max(1, 2 * use.length - 4)) };
  };
  // Start from robust pairwise slopes so one bad detection cannot lead the fit astray.
  const sl = (g: (p: typeof P[0]) => number) => { const a: number[] = []; P.forEach((p, m) => P.slice(m + 1).forEach(w => { if (w.t > p.t) a.push((g(w) - g(p)) / (w.t - p.t)); })); return med(a); };
  const ku = sl(p => p.u), kv = sl(p => p.v), t0 = med(P.map(p => p.t - (p.u - u0) / ku));
  if (!isFinite(ku) || Math.abs(ku) < 1e-6) return null;
  let q = [Math.hypot(ku, kv) * D0 / f, Math.atan2(-kv, Math.abs(ku)), 0, t0, 1];
  let use = P.map((_, n) => n), sigma = noisePx ?? 1, out = fit(use, sigma, q);
  while (use.length > 4) {
    const e = out.e, worst = e.indexOf(Math.max(...e)), rest = use.filter((_, n) => n !== worst), o2 = fit(rest, sigma, q);
    const spread = Math.max(noisePx ?? 0.3, o2.rms), m = at(o2.q, P[use[worst]].t), miss = Math.hypot(m.u - P[use[worst]].u, m.v - P[use[worst]].v);
    if (miss < 6 * spread) break;
    use = rest; out = o2; q = o2.q;
  }
  sigma = Math.max(noisePx ?? 0.15, out.rms);
  out = fit(use, sigma, out.q);
  if (use.length < 4 || !out.q.every(isFinite)) return null;
  const [s, la, st, ti] = out.q, sdv = (j: number) => Math.sqrt(out.cov[j][j]), final = out.q;
  const frameS = Math.min(...i.points.slice(1).map((p, n) => p.t - i.points[n].t).filter(d => d > 0)), blind = i.readout === 'unknown';
  const place = (t: number) => { const m = at(final, t - tRef), x = m.u - cx, y = m.v - cy; return { u: cx + x * ca + y * sa, v: cy - x * sa + y * ca }; };
  return {
    speedMps: s, launchDeg: la / RAD, startDeg: st / RAD, impactTimeS: ti + tRef, direction: dir,
    speedSd: blind ? Math.hypot(sdv(0), s * speedErrorUnknownReadout(ku * frameS, W)) : sdv(0), launchSdDeg: sdv(1) / RAD, startSdDeg: sdv(2) / RAD, impactSdS: sdv(3), rmsPx: out.rms,
    used: use.length, rejected: P.map((_, n) => n).filter(n => !use.includes(n)),
    ...(blind && { warning: READOUT_UNKNOWN }),
    predict: t => { let q = place(t); for (let k = 0; ro && k < 20; k++) q = place(t + late(q.u, q.v)); return q; }, // where the ball shows in the frame with time t
  };
}
