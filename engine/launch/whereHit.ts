// Where in the video the ball was probably hit: the club is fastest there, so most of the picture changes. Best guess first.
export function likelyHits(change: number[], fps: number): number[] {
  const n = change.length, mid = change.map((_, i) => { const a = change.slice(Math.max(0, i - 2), i + 3).sort((x, y) => x - y); return a[a.length >> 1]; }); // middle of five, so one odd picture cannot win
  const h = Math.max(1, Math.round(0.012 * fps)), e = mid.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - h); j <= Math.min(n - 1, i + h); j++) { s += mid[j]; k++; } return s / k; });
  const usual = [...e].sort((a, b) => a - b)[n >> 1] ?? 0, out: number[] = [], apart = 0.25 * fps;
  for (const i of e.map((_, i) => i).sort((a, b) => e[b] - e[a])) { if (out.length === 3 || !(e[i] > 1.15 * usual)) break; if (out.every(j => Math.abs(i - j) > apart)) out.push(i); }
  return out;
}
/** The hit from a rough clubhead path: the lowest point it passes while moving fast. At address it is as low, but slow. */
export function hitFromMarks(times: number[], at: (t: number) => { x: number; y: number } | null): number | null {
  const p = times.map(at), v = p.map((q, i) => { const a = p[i - 1], b = p[i + 1]; return q && a && b ? Math.hypot(b.x - a.x, b.y - a.y) / (times[i + 1] - times[i - 1]) : 0; }), top = Math.max(0, ...v); let best: number | null = null, low = -Infinity;
  if (top > 0) for (let i = 0; i < p.length; i++) if (v[i] > 0.4 * top && p[i]!.y > low) { low = p[i]!.y; best = times[i]; } return best;
}
