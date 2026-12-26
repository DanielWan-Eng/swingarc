import { useEffect, useRef, useState } from 'react';
import { CircleAlert, CircleCheck, CircleHelp, Download, FileJson, Share, Table } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { ChartContainer } from '@/components/ui/chart';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Big, Kind, Row, sentence } from '@/parts/Bits';
import { run } from '@/lib/engine';
import { warningText, write, type Units } from '@/lib/numbers';
import { MAIN } from '@/lib/store';
import type { Shot } from '@/lib/worker';
import { clubName } from './Setup';
const FT = 1 / 0.3048, YD = 1 / 0.9144, SHOT = ['smash', 'spin', 'peakHeight', 'flightTime', 'landingAngle', 'clubPathDeg'];
const EVENTS: Record<string, string> = { address: 'Address', takeaway: 'Takeaway', club_level_back: 'Club level, going back', lead_arm_level_back: 'Lead arm level, going back', top: 'Top', lead_arm_level_down: 'Lead arm level, coming down', club_level_down: 'Club level, coming down', impact: 'Impact', club_level_through: 'Club level, after', lead_arm_level_through: 'Lead arm level, after', finish: 'Finish' };
const save = (b: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
function Flight({ shot, units }: { shot: Shot; units: Units }) {
  const f = shot.analysis.flight; if (!f) return null; const imp = units === 'imperial', data = f.path.filter((_, i) => i % 4 === 0 || i === f.path.length - 1).map(p => ({ x: p.p[0] * (imp ? YD : 1), h: p.p[1] * (imp ? FT : 1) })), carry = write('carry', shot.analysis.metrics.carry, units), peak = write('peakHeight', shot.analysis.metrics.peakHeight, units), end = data[data.length - 1].x;
  return (
    <section className="rounded-3xl bg-card p-5 shadow-soft">
      <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Ball flight</h2><Kind label={shot.analysis.metrics.carry.label} /></div>
      <ChartContainer config={{ h: { label: 'Height', color: 'var(--brand)' } }} className="mt-3 aspect-auto h-44 w-full" role="img" aria-label={`Modelled flight: ${carry?.value} ${carry?.unit} carry, ${peak?.value} ${peak?.unit} high`}>
        <AreaChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
          <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--brand)" stopOpacity=".18" /><stop offset="1" stopColor="var(--brand)" stopOpacity="0" /></linearGradient></defs>
          <CartesianGrid vertical={false} strokeDasharray="0" /><XAxis dataKey="x" type="number" domain={[0, end]} tickCount={5} tickFormatter={(v: number) => String(Math.round(v))} tickLine={false} axisLine={false} fontSize={13} /><YAxis width={34} tickCount={4} tickFormatter={(v: number) => String(Math.round(v))} tickLine={false} axisLine={false} fontSize={13} />
          <Area dataKey="h" type="monotone" stroke="var(--brand)" strokeWidth={3} strokeDasharray="9 6" fill="url(#sky)" isAnimationActive={false} />
        </AreaChart>
      </ChartContainer>
      <p className="mt-2 text-sm text-muted-foreground">Dashed because it is worked out, not filmed: {peak?.value} {peak?.unit} high, {carry?.range ?? carry?.value} {carry?.unit} carry. Distance in {carry?.unit}, height in {peak?.unit}.</p>
    </section>
  );
}
function Swing({ shot, units }: { shot: Shot; units: Units }) {
  const A = shot.analysis, body = Object.entries(A.metrics).filter(([k]) => ![...MAIN, ...SHOT].includes(k)), known = body.filter(([, m]) => m.value !== null), empty = body.filter(([, m]) => m.value === null), hit = A.events.find(e => e.name === 'impact')?.timeS ?? 0;
  if (!body.length) return <p className="py-10 text-center text-muted-foreground">{shot.bodyNote ?? 'No golfer was found in this video.'}</p>;
  const shown = A.faultChecks.filter(f => f.status !== 'not_checked');
  return <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
    <section className="rounded-3xl bg-card p-5 shadow-soft"><h2 className="text-lg font-bold">What stands out</h2>
      {A.faults.length === 0 && <p className="mt-2 flex items-center gap-2 text-measured"><CircleCheck className="size-5" /> Nothing clear enough to call a fault.</p>}
      <ul className="mt-2 divide-y">{A.faults.map(f => <li key={f.id} className="flex gap-3 py-3"><CircleAlert className={`mt-0.5 size-5 shrink-0 ${f.severity === 'red' ? 'text-primary' : 'text-estimated'}`} /><div><div className="font-semibold">{f.title}</div><p className="text-[15px] leading-snug text-muted-foreground">{sentence(f.evidence)}</p></div></li>)}</ul>
      <details className="mt-1"><summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-primary">All {shown.length} checks</summary><ul className="divide-y">{shown.map(f => <li key={f.id} className="flex items-start gap-3 py-2.5 text-[15px]">{f.status === 'ok' ? <CircleCheck className="mt-0.5 size-4.5 shrink-0 text-measured" /> : f.status === 'fault' ? <CircleAlert className="mt-0.5 size-4.5 shrink-0 text-primary" /> : <CircleHelp className="mt-0.5 size-4.5 shrink-0 text-muted-foreground" />}<span>{f.title}<span className="text-muted-foreground"> · {f.status === 'ok' ? 'not seen' : f.status === 'fault' ? 'seen' : 'cannot tell'}</span></span></li>)}</ul></details>
    </section>
    <section className="rounded-3xl bg-card p-5 shadow-soft"><h2 className="text-lg font-bold">Swing moments</h2><ol className="mt-2 divide-y">{A.events.map(e => <li key={e.name} className="flex justify-between py-2.5"><span className="font-medium">{EVENTS[e.name] ?? e.name}</span><span className="num text-muted-foreground">{e.name === 'impact' ? '0.00 s' : !A.events.some(q => q.name === 'impact') ? `${(e.timeS).toFixed(2)} s into the video` : `${e.timeS - hit < 0 ? '−' : '+'}${Math.abs(e.timeS - hit).toFixed(2)} s`}{2 * e.sdS >= 0.05 && ` ± ${(2 * e.sdS).toFixed(2)}`}</span></li>)}</ol></section>
    <section className="rounded-3xl bg-card p-5 shadow-soft lg:col-span-2"><h2 className="text-lg font-bold">Body numbers</h2><div className="mt-1 divide-y lg:columns-2 lg:gap-10 [&>*]:break-inside-avoid">{known.map(([k, m]) => <Row key={k} id={k} m={m} units={units} />)}</div>
      {empty.length > 0 && <details><summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-primary">{empty.length} not measured, and why</summary><div className="divide-y">{empty.map(([k, m]) => <Row key={k} id={k} m={m} units={units} />)}</div></details>}</section>
  </div>;
}
export function Results({ shot, club, units, setUnits, truth, size, onAgain }: { shot: Shot; club: string; units: Units; setUnits: (u: Units) => void; truth: Record<string, number> | null; size: { width: number; height: number }; onAgain: () => void }) {
  const [movie, setMovie] = useState<{ url: string; blob: Blob } | null>(null), [share, setShare] = useState(0), [bad, setBad] = useState(''), begun = useRef(false), A = shot.analysis;
  useEffect(() => { if (begun.current) return; begun.current = true; run('movie', null, (_, p) => setShare(p)).then(blob => setMovie({ blob, url: URL.createObjectURL(blob) })).catch(e => setBad((e as Error).message)); }, []);
  const name = `swingarc-${club}-${new Date().toISOString().slice(0, 10)}`, send = async () => { const f = new File([movie!.blob], `${name}.mp4`, { type: 'video/mp4' }); if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } } save(movie!.blob, f.name); };
  const upright = size.height > size.width;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-extrabold tracking-tight">{clubName(club)}</h1><ToggleGroup type="single" value={units} onValueChange={v => v && setUnits(v as Units)} className="rounded-full bg-secondary p-1" aria-label="Units">{([['imperial', 'mph, yd'], ['metric', 'km/h, m']] as const).map(([v, t]) => <ToggleGroupItem key={v} value={v} className="h-10 rounded-full! px-4 text-sm font-semibold data-[state=on]:bg-card data-[state=on]:shadow-sm">{t}</ToggleGroupItem>)}</ToggleGroup></div>
      <div className={upright ? 'grid gap-5 md:grid-cols-[minmax(0,1fr)_1.1fr] md:items-start' : 'grid gap-5 lg:grid-cols-[1.45fr_1fr] landscape:max-lg:grid-cols-[1.3fr_1fr] landscape:max-lg:items-start'}>
        <section className="overflow-hidden rounded-3xl bg-ink shadow-soft">
          <div className="mx-auto grid place-items-center" style={{ aspectRatio: `${size.width} / ${size.height}`, maxHeight: '72svh' }}>
            {movie ? <video src={movie.url} className="size-full" controls playsInline autoPlay muted loop aria-label="Your swing in slow motion with the club path and ball flight drawn on" /> : bad ? <p className="p-6 text-center text-white/80">The video could not be made: {bad}</p> : <div className="flex w-56 flex-col items-center gap-3 text-white/80"><div className="h-2 w-full overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.max(4, 100 * share)}%` }} /></div><span className="text-sm">Drawing on your video</span></div>}
          </div>
          <div className="flex gap-3 p-4"><Button className="h-12 flex-1 rounded-full text-base font-bold" disabled={!movie} onClick={send}><Share className="size-5" /> Save video</Button><Button variant="secondary" className="h-12 rounded-full px-5 text-base font-semibold" onClick={onAgain}>New video</Button></div>
        </section>
        <section className="grid grid-cols-2 gap-3 sm:gap-4">{MAIN.map(k => <Big key={k} id={k} m={A.metrics[k]} units={units} />)}</section>
      </div>
      {truth && <p className="rounded-3xl bg-calculated-soft p-4 text-[15px] leading-snug text-calculated"><b>This sample is computer-made, so the right answers are known:</b> <span className="num">club {truth.clubMph.toFixed(0)} mph, ball {truth.ballMph.toFixed(0)} mph, launch {truth.launchDeg.toFixed(1)}°.</span></p>}
      {A.warnings.length > 0 && <ul className="flex flex-col gap-2 rounded-3xl bg-estimated-soft p-4 text-[15px] leading-snug text-estimated">{[...new Set(A.warnings)].map(w => <li key={w} className="flex gap-3"><CircleAlert className="mt-0.5 size-4.5 shrink-0" />{warningText(w)}</li>)}</ul>}
      <Tabs defaultValue="shot">
        <TabsList className="h-13! w-full rounded-full bg-secondary p-1 sm:w-96">{[['shot', 'Shot'], ['swing', 'Swing'], ['data', 'Data']].map(([v, t]) => <TabsTrigger key={v} value={v} className="h-11 rounded-full text-base font-semibold">{t}</TabsTrigger>)}</TabsList>
        <TabsContent value="shot" className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start"><Flight shot={shot} units={units} /><section className="rounded-3xl bg-card px-5 py-2 shadow-soft"><div className="divide-y">{SHOT.filter(k => A.metrics[k]).map(k => <Row key={k} id={k} m={A.metrics[k]} units={units} />)}</div></section></TabsContent>
        <TabsContent value="swing" className="mt-3">{truth && <p className="mb-5 rounded-3xl bg-estimated-soft p-4 text-[15px] leading-snug text-estimated">This golfer is a drawing, which body tracking reads poorly. Your own video will do better here.</p>}<Swing shot={shot} units={units} /></TabsContent>
        <TabsContent value="data" className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
          <section className="rounded-3xl bg-card p-5 shadow-soft"><h2 className="text-lg font-bold">Take the numbers with you</h2><div className="mt-4 grid grid-cols-1 gap-3">{([[Download, 'Video with graphics', 'MP4', () => save(movie!.blob, `${name}.mp4`), !movie], [FileJson, 'Every number with its range', 'JSON', () => save(new Blob([shot.json], { type: 'application/json' }), `${name}.json`), false], [Table, 'Every picture, as a table', 'CSV', () => save(new Blob([shot.csv], { type: 'text/csv' }), `${name}.csv`), false]] as const).map(([Icon, t, k, go, off]) => <Button key={k} variant="secondary" disabled={off} className="h-14 justify-start gap-3 rounded-2xl px-4 text-left text-base font-semibold" onClick={go}><Icon className="size-5 text-primary" /><span className="min-w-0 flex-1 whitespace-normal leading-tight">{t}</span><span className="text-sm text-muted-foreground">{k}</span></Button>)}</div></section>
          <section className="rounded-3xl bg-card p-5 shadow-soft"><h2 className="text-lg font-bold">How to read the labels</h2><dl className="mt-3 grid gap-4 text-[15px] leading-snug">{([['measured', 'Read straight from the pictures and their own times.'], ['calculated', 'Worked out from measured numbers with a physics model.'], ['estimated', 'Could be more than 15% off. Treat it as a rough guide.']] as const).map(([l, t]) => <div key={l} className="flex items-start gap-3"><dt className="w-26 shrink-0"><Kind label={l} /></dt><dd className="text-muted-foreground">{t}</dd></div>)}</dl><p className="mt-4 text-sm text-muted-foreground">The two figures under each number are the range the real value should fall in 95 times out of 100.</p>{shot.notes.length > 0 && <details className="mt-2"><summary className="flex min-h-11 cursor-pointer items-center text-[15px] font-semibold text-primary">Technical notes</summary><ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{shot.notes.map((n, i) => <li key={i}>{sentence(n)}</li>)}</ul></details>}</section>
        </TabsContent>
      </Tabs>
    </div>
  );
}
