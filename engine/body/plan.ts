// Which pictures to run the pose model on (spec stage 3): every one through the downswing, about 60 a second through the rest of the swing.
/** First call without a time: a quick scan at 12 a second. Then call again with the impact time (from the ball, or from handsPeak on the scan). */
export function planPose(times: number[], o: { impactS?: number; uncertainS?: number }): number[] {
  const out: number[] = []; let last = -Infinity, { impactS: hit, uncertainS: e = 0 } = o;
  times.forEach((t, i) => { const d = hit === undefined ? 0 : t - hit; if (hit !== undefined && (d < -1.85 - e || d > 1.1 + e)) return; const every = hit === undefined ? 1 / 12 : d > -0.4 - e && d < 0.06 + e ? 0 : 1 / 60; if (t - last >= every - 0.0015) { out.push(i); last = t; } }); return out;
}
