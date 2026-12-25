// Clubhead speed at impact. Fits the arc of the swing (a circle whose turning rate may change) to the last frames
// before impact. A plain curve through 5 points, as first planned, missed the 5% target at 2 px of tracking noise.
import { READOUT_UNKNOWN, readoutDelay, speedErrorUnknownReadout, type Readout } from './readout';
export interface ClubPoint { t: number; x: number; y: number }
function lsq(X: number[][], y: number[]) {
  const n = X[0].length, A = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0)), X.reduce((s, r, k) => s + r[i] * y[k], 0), ...Array.from({ length: n }, (_, j) => +(i === j))]);
  for (let i = 0; i < n; i++) { const p = A[i][i]; for (let c = 0; c < A[i].length; c++) A[i][c] /= p; for (let r = 0; r < n; r++) if (r !== i) { const f = A[r][i]; for (let c = 0; c < A[r].length; c++) A[r][c] -= f * A[i][c]; } }
  return { b: A.map(r => r[n]), inv: A.map(r => r.slice(n + 1)) };
}
// The swing circle is tilted away from the camera, so it looks squashed in height. 0.78 suits a plane of about 51 degrees;
// for any plane from 44 to 62 degrees the leftover error is under 2%.
// Rolling shutter: give the read-out (and picture size) and every point gets its own time. 'unknown' widens the range instead.
export function clubSpeedAtImpact(points: ClubPoint[], impactS: number, metresPerPixel: number, o: { frames?: number; scaleSdFrac?: number; tilt?: number; readout?: Readout | 'unknown'; width?: number; height?: number } = {}) {
  if (o.readout && !(o.width && o.height)) throw new Error('readout needs the picture width and height');
  const ro = o.readout && o.readout !== 'unknown' ? { ...o.readout, width: o.width!, height: o.height! } : null;
  const tilt = o.tilt ?? 0.78, p = points.map(q => ({ t: q.t + (ro ? readoutDelay(q.x, q.y, ro) : 0), x: q.x, y: q.y / tilt })).filter(q => q.t <= impactS + 1e-9).slice(-(o.frames ?? 12));
  if (p.length < 6) return null;
  const mx = p[0].x, my = p[0].y, S = 100;
  const c = lsq(p.map(q => [(q.x - mx) / S, (q.y - my) / S, 1]), p.map(q => ((q.x - mx) / S) ** 2 + ((q.y - my) / S) ** 2)).b;
  const cx = c[0] / 2, cy = c[1] / 2, r = Math.sqrt(c[2] + cx * cx + cy * cy);
  let last = 0;
  const a = p.map((q, i) => { let v = Math.atan2((q.y - my) / S - cy, (q.x - mx) / S - cx); if (i) v -= 2 * Math.PI * Math.round((v - last) / 2 / Math.PI); return last = v; });
  const X = p.map(q => { const t = (q.t - impactS) * 100; return [1, t, t * t]; }), f = lsq(X, a);
  const w = Math.abs(f.b[1]) * 100, R = r * S, speedMps = w * R * metresPerPixel;
  const ea = p.map((_, i) => (a[i] - X[i].reduce((s, x, k) => s + x * f.b[k], 0)) * R), er = p.map(q => Math.hypot(q.x - mx - cx * S, q.y - my - cy * S) - R);
  const noise = Math.sqrt((ea.reduce((s, x) => s + x * x, 0) + er.reduce((s, x) => s + x * x, 0)) / (2 * p.length - 6));
  const sdAlong = noise * Math.sqrt(f.inv[1][1]) * 100 * metresPerPixel;
  const frameS = Math.min(...p.slice(1).map((q, i) => q.t - p[i].t)), blind = o.readout === 'unknown';
  const sd = Math.hypot(sdAlong * 1.15, speedMps * 0.01, speedMps * (o.scaleSdFrac ?? 0), blind ? speedMps * speedErrorUnknownReadout(w * R * frameS, o.width!) : 0); // 1.15: small-sample spread; 1%: tilt and shape of the arc are not known exactly
  return isFinite(speedMps) ? { speedMps, sd, used: p.length, noisePx: noise, ...(blind && { warning: READOUT_UNKNOWN }) } : null;
}
