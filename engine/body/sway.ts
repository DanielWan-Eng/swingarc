// A phone held in the hand: the whole picture slides about. The feet stand still until impact, so movement that both feet share is the camera.
import type { CleanPose } from './clean';
import type { Joint, PoseFrame } from './landmarks';
export interface Sway { at: (t: number) => { x: number; y: number }; rmsM: number; leftM: number } // pixels the picture has slid; rmsM = its usual size at the golfer, metres; leftM = error left after taking it out, one sd
const FEET = { lead: ['leadAnkle', 'leadHeel', 'leadToe'], trail: ['trailAnkle', 'trailHeel', 'trailToe'] } as const satisfies Record<string, Joint[]>, DT = 1 / 60;
const median = (a: number[]) => { const b = Float64Array.from(a).sort(); return b[b.length >> 1]; }, rms = (a: number[]) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / Math.max(1, a.length));
/** Tried with whole feet and with toes only, because some golfers lift a heel. The pair of feet that agrees better is used. */
export function findSway(k: CleanPose, from: number, hit: number, to: number): Sway | null {
  const a = follow(k, from, hit, to, FEET), b = follow(k, from, hit, to, { lead: ['leadToe'], trail: ['trailToe'] }); return a && b && b.leftM < 0.8 * a.leftM ? b : a ?? b;
}
function follow(k: CleanPose, from: number, hit: number, to: number, feet: Record<'lead' | 'trail', readonly Joint[]>): Sway | null {
  type Q = { t: number; lead: number[] | null; trail: number[] | null }; const P: Q[] = [], till = hit - 0.08; // the trail foot leaves the ground around impact
  const home = Object.fromEntries([...feet.lead, ...feet.trail].map(j => { const s = k.seen[j].filter(p => p.t <= till); return [j, s.length > 8 ? [median(s.map(p => p.x)), median(s.map(p => p.y))] : null]; })) as Record<Joint, number[] | null>;
  const foot = (js: readonly Joint[], t: number) => { const d = js.flatMap(j => { const p = home[j] && k.at(j, t); return p ? [[p.x - home[j]![0], p.y - home[j]![1]]] : []; }); return d.length < Math.min(2, js.length) ? null : [0, 1].map(q => d.reduce((s, v) => s + v[q], 0) / d.length); };
  for (let t = from; t <= to; t += DT) P.push({ t, lead: foot(feet.lead, t), trail: t <= till ? foot(feet.trail, t) : null });
  const both = P.filter(p => p.lead && p.trail); if (both.length < 15) return null;
  const same = both.flatMap(p => [0, 1].map(q => (p.lead![q] + p.trail![q]) / 2)), apart = both.flatMap(p => [0, 1].map(q => (p.lead![q] - p.trail![q]) / 2)), rmsM = rms(same) / k.pxPerM, leftM = rms(apart) / k.pxPerM; // two feet that move apart are feet, or landmark error
  const path = P.flatMap(p => { const v = p.trail && p.lead ? p.lead.map((a, q) => (a + p.trail![q]) / 2) : p.t > till ? p.lead : null; return v ? [{ t: p.t, x: v[0], y: v[1] }] : []; });
  return { rmsM, leftM, at: t => { let i = 0; while (i < path.length - 1 && path[i + 1].t <= t) i++; const a = path[i], b = path[i + 1] ?? a, u = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0; return { x: a.x + u * (b.x - a.x), y: a.y + u * (b.y - a.y) }; } };
}
export const takeOut = (frames: PoseFrame[], w: Sway) => frames.map(f => { if (!f.image) return f; const d = w.at(f.t); return { ...f, image: f.image.map(p => ({ ...p, x: p.x - d.x, y: p.y - d.y })) }; });
