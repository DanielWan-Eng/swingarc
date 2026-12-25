/** Which pictures to ask for the clubhead in: close together near the hit, where it moves fastest, spread out in the backswing. */
export function marksAround(times: number[], hitS: number): number[] {
  const near = (t: number) => { let b = 0; for (let i = 1; i < times.length; i++) if (Math.abs(times[i] - t) < Math.abs(times[b] - t)) b = i; return b; }, end = times[times.length - 1];
  return [...new Set([-0.95, -0.7, -0.5, -0.34, -0.22, -0.14, -0.09, -0.06, -0.035, -0.012, 0.02, 0.06, 0.13].map(d => hitS + d).filter(t => t >= times[0] - 1e-6 && t <= end + 1e-6).map(near))].sort((a, b) => a - b);
}
