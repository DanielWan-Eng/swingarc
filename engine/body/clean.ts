// Turns raw landmarks into clean joint paths: swapped sides put back, impossible jumps removed, short gaps filled and marked, long gaps left empty.
import { readoutDelay, type Readout } from '../metrics/readout';
import { INDEX, JOINTS, MAX_ACC, named, PARTS, partOf, type Hand, type Joint, type PoseFrame, type PosePoint } from './landmarks';
import { shake, smoothAt, type Fit, type Sample } from './smooth';
export interface CleanPoint { t: number; x: number; y: number; vx: number; vy: number; sd: number; source: 'detected' | 'filled' } // pixels; sd = shake left after smoothing, not the model's own fixed error
export interface CleanPose { times: number[]; hand: Hand; pxPerM: number; joints: Record<Joint, (CleanPoint | null)[]>; seen: Record<Joint, Sample[]>; visibility: Record<Joint, number>; at: (j: Joint, t: number) => (Fit & { source: CleanPoint['source'] }) | null; swapped: Partial<Record<Joint, boolean[]>>; repaired: number; missing: number }
export const MAX_FILL_S = 0.05; // longest gap that is ever filled
const LOW = 0.3, median = (a: number[]) => { const b = Float64Array.from(a).sort(); return b.length ? b[b.length >> 1] : NaN; };
type P = { t: number; x: number; y: number };
/** A picture without all 33 points counts as a picture with no person in it. */
/** On their feet: shoulders above hips, hips above ankles. Close up on a foot or a hand, the tracker can make up a whole body that stands on its head. */
const standing = (p: PosePoint[]) => { const y = (a: number, b: number) => (p[a].y + p[b].y) / 2, x = (a: number, b: number) => (p[a].x + p[b].x) / 2, s = y(11, 12), h = y(23, 24), body = Math.hypot(x(11, 12) - x(23, 24), s - h); return h - s > 0.15 * body && y(27, 28) - h > 0.4 * body; };
export const usable = (frames: PoseFrame[]) => frames.map(f => f.image && (f.image.length < 33 || !standing(f.image)) ? { ...f, image: null } : f);
/** Rough picture scale from the golfer: hips to shoulders is about half a metre. Used for limits and error sizes, never for a shown length. */
export function bodyScale(frames: PoseFrame[]) {
  const d = frames.filter(f => f.image).map(f => { const p = f.image!, m = (a: number, b: number) => ({ x: (p[a].x + p[b].x) / 2, y: (p[a].y + p[b].y) / 2 }), s = m(11, 12), h = m(23, 24); return Math.hypot(s.x - h.x, s.y - h.y); }).filter(isFinite); return (median(d) || 200) / 0.46; // 0.46: seen shortened by the forward bend
}
/** For each picture, were left and right the wrong way round? The order that makes both joints move smoothly wins; no swap is the default. */
function findSwaps(a: (P | null)[], b: (P | null)[], limit: number, acc: number): boolean[] {
  const idx = a.map((p, i) => p && b[i] ? i : -1).filter(i => i >= 0), out = a.map(() => false); if (idx.length < 4) return out;
  const S = [a, b], at = (i: number, s: number, k: number) => S[s ^ k][i]!, cost = (i: number, j: number, h: number, sa: number, sb: number, sc: number) => { let c = sc ? 0.12 : 0; for (const k of [0, 1]) { const p = at(h, sa, k), q = at(i, sb, k), r = at(j, sc, k), d1 = Math.max(1e-4, q.t - p.t), d2 = r.t - q.t, u = d2 / d1, tol = Math.hypot(limit * Math.sqrt(1 + u * u + (1 + u) ** 2), 0.25 * acc * d2 * (d1 + d2)); c += Math.min(20, ((r.x - q.x - u * (q.x - p.x)) ** 2 + (r.y - q.y - u * (q.y - p.y)) ** 2) / tol / tol); } return c + (sb !== sc ? 5 : 0); };
  let C = [0, 5, 5, 0.24]; const from: number[][] = []; // state = (previous, current)
  for (let n = 2; n < idx.length; n++) { const N = [0, 0, 0, 0], F = [0, 0, 0, 0]; for (const sb of [0, 1]) for (const sc of [0, 1]) { const c = [0, 1].map(sa => C[2 * sa + sb] + cost(idx[n - 1], idx[n], idx[n - 2], sa, sb, sc)); const w = c[1] < c[0] ? 1 : 0; N[2 * sb + sc] = c[w]; F[2 * sb + sc] = w; } C = N; from.push(F); }
  let s = C.indexOf(Math.min(...C)); for (let n = idx.length - 1; n >= 0; n--) { out[idx[n]] = !!(s & 1); if (n >= 2) s = 2 * from[n - 2][s] + (s >> 1); else if (n === 1) s >>= 1; } return out;
}
/** Longest run of points a real joint could have followed. Whatever is not on it is a mistake, even when several wrong points agree. */
function possible(p: (P & { s: number })[], acc: number): number[] {
  const n = p.length; if (!n) return []; const best = new Float64Array(n), prev = new Int32Array(n).fill(-1); let end = 0;
  for (let i = 0; i < n; i++) { best[i] = 1; for (let j = i - 1; j >= Math.max(0, i - 14); j--) {
    const d = p[i].t - p[j].t, h = prev[j], back = h >= 0 ? p[j].t - p[h].t : 0, u = h >= 0 ? Math.min(3, d / back) : 0, x = p[j].x + u * (h >= 0 ? p[j].x - p[h].x : 0), y = p[j].y + u * (h >= 0 ? p[j].y - p[h].y : 0);
    const tol = 4 * Math.max(p[i].s, p[j].s) * Math.sqrt(1 + u * u + (1 + u) ** 2) + 0.5 * acc * d * (d + back) + (h < 0 ? 0.05 * acc * d : 0) + 1, miss = Math.hypot(p[i].x - x, p[i].y - y) / tol; if (miss > 1) continue;
    const v = best[j] + 1 - 0.3 * miss * miss; if (v > best[i]) { best[i] = v; prev[i] = j; }
  } if (best[i] > best[end]) end = i; }
  const keep: number[] = []; for (let i = end; i >= 0; i = prev[i]) keep.unshift(i); return keep;
}
/** frames: every picture the pose model ran on, in order. times: every picture of the clip (defaults to the same). */
export function cleanPose(given: PoseFrame[], hand: Hand, o: { times?: number[]; pxPerM?: number; readout?: Readout & { width: number; height: number } } = {}): CleanPose {
  const frames = usable(given), id = INDEX(hand), scale = o.pxPerM ?? bodyScale(frames), times = o.times ?? frames.map(f => f.t), late = (x: number, y: number) => o.readout ? readoutDelay(x, y, o.readout) : 0;
  const raw = Object.fromEntries(JOINTS.map(j => [j, frames.map(f => { const p = f.image?.[id[j]]; return p && isFinite(p.x) && isFinite(p.y) && (p.visibility ?? 1) >= LOW ? { t: f.t + late(p.x, p.y), f: f.t, x: p.x, y: p.y, v: p.visibility ?? 1 } : null; })])) as Record<Joint, (P & { f: number; v: number } | null)[]>;
  const vis = Object.fromEntries(JOINTS.map(j => { const v = frames.filter(f => f.image).map(f => f.image![id[j]]?.visibility ?? 1); return [j, v.length ? median(v) : 0]; })) as Record<Joint, number>, swapped: CleanPose['swapped'] = {}; let repaired = 0;
  for (const part of PARTS) { // sides
    const a = named('lead', part), b = named('trail', part), ok = (j: Joint) => shake(raw[j].filter(p => p !== null)), noise = Math.max(0.004 * scale, median([...ok(a), ...ok(b)]) || 0), w = findSwaps(raw[a], raw[b], 1.6 * noise, MAX_ACC[part] * scale);
    w.forEach((s, i) => { if (s) { [raw[a][i], raw[b][i]] = [raw[b][i], raw[a][i]]; repaired++; } }); swapped[a] = swapped[b] = w;
  }
  const seen = {} as Record<Joint, Sample[]>;
  for (const j of JOINTS) { const p = raw[j].filter(q => q !== null), s = shake(p), all = p.map((q, i) => ({ ...q, s: Math.max(s[i], 0.0005 * scale) * (q.v < 0.6 ? 1.3 : 1) })), kept = possible(all, MAX_ACC[partOf(j)] * scale).map(i => all[i]), s2 = shake(kept); seen[j] = kept.map((q, i) => ({ t: q.t, f: q.f, x: q.x, y: q.y, s: Math.max(s2[i], 0.0005 * scale) })); }
  const at: CleanPose['at'] = (j, t) => { const f = smoothAt(seen[j], t); if (!f || f.gap > MAX_FILL_S) return null; const jump = f.gap * f.gap / 8 * Math.min(Math.hypot(f.ax, f.ay), MAX_ACC[partOf(j)] * scale); return { ...f, sd: Math.hypot(f.sd, 0.5 * jump), source: f.hit ? 'detected' : 'filled' }; };
  const joints = Object.fromEntries(JOINTS.map(j => { let k = 0; const S = seen[j]; return [j, times.map(t => {
    while (k < S.length - 1 && S[k].t < t - 1e-6) k++; const near = S[k], delay = near ? late(near.x, near.y) : 0; let tt = t + delay, hit = false; for (const q of [S[k - 1], near, S[k + 1]]) if (q && Math.abs(q.f! - t) < 1e-6) { tt = q.t; hit = true; } // the joint's own moment inside this picture
    const f = at(j, tt); return f && { t: tt, x: f.x, y: f.y, vx: f.vx, vy: f.vy, sd: f.sd, source: hit ? 'detected' as const : 'filled' as const };
  })]; })) as CleanPose['joints'];
  return { times, hand, pxPerM: scale, joints, seen, visibility: vis, at, swapped, repaired, missing: frames.filter(f => !f.image).length };
}
