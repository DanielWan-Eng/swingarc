// Phones often write frame times in steps of 1/600 s. At 240 pictures a second that puts a frame's time out by up to a fifth
// of a frame, and any speed with it. When every written time is what rounding an even beat would give, the even beat is used.
// Frames that truly came unevenly do not fit a beat and keep the times in the file.
const TICKS = [1 / 600, 1 / 1000, 1 / 1200, 1 / 2400, 1 / 3000];
export function unroundTimes(t: number[]): { timesS: number[]; changed: boolean; tickS: number | null } {
  const same = (tickS: number | null) => ({ timesS: t, changed: false, tickS }); if (t.length < 8) return same(null);
  const tick = TICKS.find(k => t.every(x => Math.abs(x / k - Math.round(x / k)) < 0.02)); if (!tick) return same(null);
  const gaps = t.slice(1).map((x, i) => x - t[i]), g = [...gaps].sort((a, b) => a - b), mid = g.slice(g.length >> 2, Math.ceil(3 * g.length / 4)), beat = mid.reduce((s, x) => s + x, 0) / mid.length; if (!(beat > 1.2 * tick)) return same(tick);
  const n = [0]; for (let i = 1; i < t.length; i++) n.push(n[i - 1] + Math.max(1, Math.round((t[i] - t[i - 1]) / beat)));
  // The beat must pass within half a step of every written time. Look for the middle of all beats that do.
  const slack = 0.52 * tick, fits = (b: number): [number, number] => { let lo = -Infinity, hi = Infinity; for (let i = 0; i < t.length; i++) { const a = t[i] - b * n[i]; if (a - slack > lo) lo = a - slack; if (a + slack < hi) hi = a + slack; } return [lo, hi]; };
  const N = n.length, mn = n.reduce((s, x) => s + x, 0) / N, mt = t.reduce((s, x) => s + x, 0) / N, slope = n.reduce((s, x, i) => s + (x - mn) * (t[i] - mt), 0) / n.reduce((s, x) => s + (x - mn) ** 2, 0);
  const span = 2 * tick / n[N - 1], room = (b: number) => { const [lo, hi] = fits(b); return hi - lo; }; let best = slope, most = -Infinity, sum = 0, weight = 0;
  for (let k = -200; k <= 200; k++) { const b = slope + span * k / 200, r = room(b); if (r > 0) { sum += r * b; weight += r; } if (r > most) { most = r; best = b; } }
  if (!(most > 0)) return same(tick);
  const b = weight > 0 ? sum / weight : best, [lo, hi] = fits(room(b) > 0 ? b : best), a = (lo + hi) / 2; return { timesS: n.map(k => a + (room(b) > 0 ? b : best) * k), changed: true, tickS: tick };
}
