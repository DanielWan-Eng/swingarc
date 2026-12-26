// Which pictures to run the pose model on (spec stage 3): every one through the downswing, about 60 a second through the rest of the swing.
import { usable } from './clean';
import { PAIRS, type Part, type PoseFrame, type PosePoint } from './landmarks';
/** First call without a time: a quick scan at 12 a second. Then call again with the impact time (from the ball, or from handsPeak on the scan). */
export function planPose(times: number[], o: { impactS?: number; uncertainS?: number }): number[] {
  const out: number[] = []; let last = -Infinity, { impactS: hit, uncertainS: e = 0 } = o;
  times.forEach((t, i) => { const d = hit === undefined ? 0 : t - hit; if (hit !== undefined && (d < -1.85 - e || d > 1.1 + e)) return; const every = hit === undefined ? 1 / 12 : d > -0.4 - e && d < 0.06 + e ? 0 : 1 / 60; if (t - last >= every - 0.0015) { out.push(i); last = t; } }); return out;
}
/** Where in a quick scan the swing is: the moment both hands, held together, move fastest past the chest. Arms swung while walking go opposite ways, so between them the hands hardly move. */
export function handsPeak(given: PoseFrame[]): number | null {
  const mid = (p: PosePoint[], k: Part) => { const [a, b] = PAIRS[k]; return { x: (p[a].x + p[b].x) / 2, y: (p[a].y + p[b].y) / 2, apart: Math.hypot(p[a].x - p[b].x, p[a].y - p[b].y) }; };
  const at = usable(given).map(f => { if (!f.image) return null; const s = mid(f.image, 'shoulder'), h = mid(f.image, 'hip'), w = mid(f.image, 'wrist'), body = Math.hypot(s.x - h.x, s.y - h.y); return body > 0 && w.apart < 0.6 * body ? { t: f.t, x: w.x - s.x, y: w.y - s.y, body } : null; });
  let best = 1, when: number | null = null; // body lengths a second: slower is no swing, not even in slow motion
  for (let i = 1; i < at.length; i++) { const a = at[i - 1], b = at[i]; if (!a || !b || b.t - a.t > 0.2) continue; const v = 2 * Math.hypot(b.x - a.x, b.y - a.y) / (a.body + b.body) / (b.t - a.t); if (v > best) { best = v; when = (a.t + b.t) / 2; } }
  return when;
}
/** The middle of the wrists in every picture with a golfer in it, and the length from hips to shoulders. */
export const wristsSeen = (frames: PoseFrame[]) => usable(frames).flatMap(f => { const p = f.image; if (!p) return []; const m = (k: Part, c: 'x' | 'y') => (p[PAIRS[k][0]][c] + p[PAIRS[k][1]][c]) / 2; return [{ t: f.t, x: m('wrist', 'x'), y: m('wrist', 'y'), body: Math.hypot(m('shoulder', 'x') - m('hip', 'x'), m('shoulder', 'y') - m('hip', 'y')) }]; });
