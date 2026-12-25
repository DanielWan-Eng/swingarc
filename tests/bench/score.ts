// One score card for every part: how far off, how often missing, and whether the stated range really held the truth.
export interface ScoreRow { metric: string; truth: number; got: { value: number; low?: number; high?: number; sd?: number } | null; relative?: boolean; label?: string }
export interface Score { metric: string; n: number; missing: number; unscaled: number; bias: number; typical: number; p95: number; worst: number; held: number; ranged: number; meanHalfRange: number; worstLabel?: string; relative: boolean }
export const percentile = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y), k = (s.length - 1) * p, i = Math.floor(k); return s.length ? s[i] + (k - i) * ((s[i + 1] ?? s[i]) - s[i]) : NaN; };
/** Errors are signed got minus truth, in the metric's own unit, or in percent when `relative`. A percentage of a zero truth means nothing, so such rows are left out of the errors and counted in `unscaled`. Pass '' as the title to stay quiet. */
export function scoreShots(rows: ScoreRow[], title = 'bench'): Score[] {
  const out = [...new Set(rows.map(r => r.metric))].map(metric => {
    const all = rows.filter(r => r.metric === metric), ok = all.filter(r => r.got && Number.isFinite(r.got.value)), relative = !!all[0].relative, unit = (r: ScoreRow) => relative ? 100 / Math.abs(r.truth) : 1;
    const sized = relative ? ok.filter(r => r.truth !== 0) : ok, e = sized.map(r => (r.got!.value - r.truth) * unit(r)), size = e.map(Math.abs), w = size.indexOf(Math.max(...size));
    const R = ok.map(r => { const g = r.got!; return g.low != null && g.high != null ? { r, lo: g.low, hi: g.high } : g.sd != null ? { r, lo: g.value - 1.96 * g.sd, hi: g.value + 1.96 * g.sd } : null; }).filter(x => x !== null), S = relative ? R.filter(x => x.r.truth !== 0) : R;
    return { metric, n: all.length, missing: all.length - ok.length, unscaled: ok.length - sized.length, bias: e.reduce((a, b) => a + b, 0) / (e.length || 1), typical: percentile(size, 0.5), p95: percentile(size, 0.95), worst: size.length ? Math.max(...size) : NaN, held: R.length ? R.filter(x => x.r.truth >= x.lo - 1e-12 && x.r.truth <= x.hi + 1e-12).length / R.length : NaN, ranged: R.length, meanHalfRange: S.reduce((a, x) => a + (x.hi - x.lo) / 2 * unit(x.r), 0) / (S.length || 1), worstLabel: sized[w]?.label, relative };
  });
  if (title) console.log([title, ...out.map(s => { const u = s.relative ? '%' : '', f = (x: number) => x.toFixed(2) + u; return `  ${s.metric}: typical ${f(s.typical)}, 95% within ${f(s.p95)}, worst ${f(s.worst)}${s.worstLabel ? ` (${s.worstLabel})` : ''}, bias ${f(s.bias)} | ${s.n - s.missing} of ${s.n} answered${s.unscaled ? `, ${s.unscaled} with a zero truth not in the percentages` : ''}${s.ranged ? ` | range held the truth ${(100 * s.held).toFixed(0)}% of the time, half-width ${f(s.meanHalfRange)}` : ''}`; })].join('\n'));
  return out;
}
