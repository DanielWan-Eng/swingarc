import type { Label, Metric } from '../../engine/analysis';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { titleOf, write, type Units } from '@/lib/numbers';
const LOOK: Record<Label, [string, string]> = { measured: ['Measured', 'bg-measured-soft text-measured'], calculated: ['Calculated', 'bg-calculated-soft text-calculated'], estimated: ['Estimate', 'bg-estimated-soft text-estimated'], experimental: ['Experimental', 'bg-muted text-muted-foreground'] };
/** Says where a number came from. Always next to the number, never only in a legend. */
export const Kind = ({ label, className }: { label: Label; className?: string }) => <Badge className={cn('rounded-full border-0 px-2.5 py-0.5 text-xs font-semibold shadow-none', LOOK[label][1], className)}>{LOOK[label][0]}</Badge>;
export function Big({ id, m, units }: { id: string; m: Metric; units: Units }) {
  const w = write(id, m, units);
  return (
    <div className="@container flex min-w-0 flex-col rounded-3xl bg-card p-4 shadow-soft sm:p-5">
      <div className="text-[15px] font-semibold text-muted-foreground">{titleOf(id)}</div>
      {w ? <>
        <div className="mt-1 flex items-baseline gap-1"><span className="num text-[clamp(30px,36cqi,60px)] leading-none font-bold tracking-tight">{w.value}</span><span className="text-[clamp(13px,12cqi,18px)] font-semibold text-muted-foreground">{w.unit}</span></div>
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5"><Kind label={m.label} />{w.range && <span className="num text-sm text-muted-foreground">{w.range}</span>}</div>
      </> : <><div className="mt-1 text-[clamp(30px,36cqi,60px)] leading-none font-bold text-muted-foreground/40" aria-label="Not available">–</div><div className="mt-3 text-sm leading-snug text-muted-foreground">{sentence(m.reason ?? 'Not found in this video')}</div></>}
    </div>
  );
}
export const sentence = (s: string) => s.replace(/^./, c => c.toUpperCase()).replace(/([^.!?])$/, '$1.');
export function Row({ id, m, units }: { id: string; m: Metric; units: Units }) {
  const w = write(id, m, units);
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0"><div className="font-medium">{titleOf(id)}</div>{!w ? <div className="mt-0.5 text-sm text-muted-foreground">{sentence(m.reason ?? 'Not found in this video')}</div> : w.range && <div className="num mt-0.5 text-sm text-muted-foreground">{w.range}{w.unit === '°' ? '°' : ` ${w.unit}`}</div>}</div>
      {w && <div className="flex shrink-0 flex-col items-end gap-1"><span className="num text-xl font-bold">{w.value}<span className="ml-0.5 text-sm font-semibold text-muted-foreground">{w.unit}</span></span><Kind label={m.label} /></div>}
    </div>
  );
}
