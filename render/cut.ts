// Which part of the clip goes into the finished video, and how much slower it plays.
export interface Cut { slow: number; fromS: number; toS: number }
export function movieCut(o: { times: number[]; fps: number; ballHitS: number; bodyHitS?: number; /** slow motion already, by an unknown amount */ slowedAlready: boolean }): Cut {
  const a = o.times[0], b = o.times[o.times.length - 1]; if (o.slowedAlready) return { slow: 1, fromS: a, toS: b };
  const hit = isFinite(o.ballHitS) ? o.ballHitS : o.bodyHitS, slow = Math.min(8, Math.max(2, Math.round(o.fps / 15))); // at least 15 different pictures a second, where the clip has them
  return hit === undefined ? { slow, fromS: a, toS: b } : { slow, fromS: Math.max(a, hit - 1.6), toS: Math.min(b, hit + 0.7) }; // the swing itself, not the walk up to the ball
}
