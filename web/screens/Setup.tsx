import { useEffect, useRef, useState } from 'react';
import { CircleCheck, Crosshair, Gauge, TriangleAlert } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { CLUBS, type Club } from '../../engine/quality/clubs';
import { run } from '@/lib/engine';
import type { Prefs } from '@/lib/store';
import type { Facts, Rate } from '@/lib/worker';
export const clubName = (c: string) => c.replace(/-(?=wood|iron|wedge)/, ' ').replace(/^./, x => x.toUpperCase());
/** One picture from the video, drawn as big as it is shown. */
export function Picture({ i, className, onReady }: { i: number; className?: string; onReady?: (b: ImageBitmap) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), turn = useRef(0);
  useEffect(() => { const me = ++turn.current; run('frame', { i, width: 1600 }).then(b => { const c = ref.current; if (!b || !c || me !== turn.current) return; c.width = b.width; c.height = b.height; c.getContext('2d')!.drawImage(b, 0, 0); onReady?.(b); }).catch(() => {}); }, [i, onReady]);
  return <canvas ref={ref} className={className} />;
}
const num = (s: string) => { const v = parseFloat(s); return isFinite(v) ? v : null; };
function Field({ id, label, unit, value, hint, on }: { id: string; label: string; unit: string; value: number | null | undefined; hint: string; on: (v: number | null) => void }) {
  return <div><Label htmlFor={id} className="text-[15px] font-semibold">{label}</Label><div className="mt-2 flex items-center gap-2"><Input id={id} inputMode="decimal" className="num h-12 rounded-xl text-base" defaultValue={value ?? ''} placeholder="Not set" onBlur={e => on(num(e.target.value))} /><span className="w-10 text-sm text-muted-foreground">{unit}</span></div><p className="mt-1.5 text-sm text-muted-foreground">{hint}</p></div>;
}
export function Setup({ sample, facts: given, prefs, set, marks, onRate, onMark, onGo }: { sample: boolean; facts: Facts; prefs: Prefs; set: (p: Partial<Prefs>) => void; marks: number; onRate: (r: Rate | undefined) => Promise<void>; onMark: () => void; onGo: () => void }) {
  const facts = sample ? { ...given, complaints: given.complaints.filter(c => c.id !== 'converted') } : given; // the sample is ours, so how it was saved is not the visitor's problem
  const [looked, setLooked] = useState<{ rate: Rate; slower: number } | null | 'looking' | 'none'>(null), [other, setOther] = useState(''), slow = facts.maybeSlowed || facts.rateFrom !== 'file', chosen = facts.rateFrom === 'file' ? 'file' : facts.rateFrom === 'video' ? 'video' : [120, 240].includes(facts.captureFps) ? String(facts.captureFps) : 'other', [open, setOpen] = useState(chosen);
  const pick = (v: string) => { if (!v) return; setOpen(v); if (v === 'file') onRate(undefined); else if (v === 'video' && looked && typeof looked === 'object') onRate(looked.rate); else if (v !== 'other') onRate({ captureFps: +v, rateFrom: 'stated' }); };
  const look = async () => { setLooked('looking'); const r = await run('rate', null).catch(() => null); setLooked(r ? { rate: { captureFps: r.captureFps, rateFrom: r.rateFrom }, slower: r.slower } : 'none'); };
  const [w, h] = [facts.width, facts.height];
  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_.9fr] lg:items-start lg:gap-8">
      <section className="overflow-hidden rounded-3xl bg-ink shadow-soft lg:sticky lg:top-24"><Picture i={Math.floor(facts.times.length / 2)} className="mx-auto block max-h-[42svh] max-w-full lg:max-h-[70svh]" /><div className="num flex justify-between px-5 py-3 text-sm font-medium text-white/80"><span>{w} × {h}</span><span>{Math.round(facts.captureFps)} frames a second</span><span>{(facts.times[facts.times.length - 1] - facts.times[0]).toFixed(1)} s</span></div></section>
      <div className="flex flex-col gap-5">
        {facts.complaints.length ? facts.complaints.map(c => <div key={c.id} className="flex gap-3 rounded-3xl bg-estimated-soft p-4 text-estimated"><TriangleAlert className="mt-0.5 size-5 shrink-0" /><div><div className="font-semibold">{c.title}</div><p className="mt-1 text-[15px] leading-snug">{c.fix}</p></div></div>)
          : <div className="flex items-center gap-3 rounded-3xl bg-measured-soft p-4 font-semibold text-measured"><CircleCheck className="size-5 shrink-0" /> This clip has everything needed.</div>}
        {slow && <section className="rounded-3xl bg-card p-5 shadow-soft">
          <h2 className="flex items-center gap-2 text-lg font-bold"><Gauge className="size-5 text-primary" /> How fast was it filmed?</h2>
          <p className="mt-1 text-[15px] leading-snug text-muted-foreground">Slow motion saved as an ordinary video hides its real speed. Every speed depends on this answer.</p>
          <ToggleGroup type="single" value={open} onValueChange={pick} className="mt-4 grid w-full grid-cols-4 gap-2" spacing={2}>
            {[['file', 'As is'], ['120', '120'], ['240', '240'], ['other', 'Other']].map(([v, t]) => <ToggleGroupItem key={v} value={v} className="h-12 w-full rounded-xl border text-base font-semibold data-[state=on]:border-primary data-[state=on]:bg-brand-soft data-[state=on]:text-primary">{t}</ToggleGroupItem>)}
          </ToggleGroup>
          {open === 'other' && <form className="mt-3 flex gap-2" onSubmit={e => { e.preventDefault(); const v = num(other); if (v && v > 0) onRate({ captureFps: v, rateFrom: 'stated' }); }}><Input aria-label="Frames a second it was filmed at" inputMode="decimal" className="num h-12 rounded-xl text-base" placeholder="Frames a second" value={other} onChange={e => setOther(e.target.value)} /><Button type="submit" className="h-12 rounded-xl px-5">Use</Button></form>}
          <Button variant="ghost" className="mt-2 h-11 rounded-full px-3 text-primary" disabled={looked === 'looking'} onClick={look}>{looked === 'looking' ? 'Looking through the video…' : 'Work it out from the video'}</Button>
          {looked === 'none' && <p className="text-sm text-muted-foreground">The video does not show it. That needs the same swing at full speed in the same clip.</p>}
          {looked && typeof looked === 'object' && <Button variant="secondary" className="h-11 rounded-full" onClick={() => { setOpen('video'); onRate(looked.rate); }}>Use {looked.rate.captureFps.toFixed(0)}, slowed {looked.slower.toFixed(1)} times</Button>}
        </section>}
        <section className="rounded-3xl bg-card p-5 shadow-soft">
          <div className="grid grid-cols-2 gap-4">
            <div><Label htmlFor="club" className="text-[15px] font-semibold">Club</Label><Select value={prefs.club} onValueChange={v => set({ club: v as Club })}><SelectTrigger id="club" className="mt-2 h-12! w-full rounded-xl text-base font-semibold"><SelectValue /></SelectTrigger><SelectContent>{Object.keys(CLUBS).map(c => <SelectItem key={c} value={c} className="h-11 text-base">{clubName(c)}</SelectItem>)}</SelectContent></Select></div>
            <div><Label className="text-[15px] font-semibold">Golfer</Label><ToggleGroup type="single" value={prefs.handedness} onValueChange={v => v && set({ handedness: v as 'right' })} className="mt-2 grid w-full grid-cols-2 rounded-xl bg-muted p-1">{(['right', 'left'] as const).map(x => <ToggleGroupItem key={x} value={x} aria-label={`${x}-handed`} className="h-10 w-full rounded-lg! text-base font-semibold capitalize data-[state=on]:bg-card data-[state=on]:shadow-sm">{x}</ToggleGroupItem>)}</ToggleGroup></div>
          </div>
          <div className="mt-4"><Label className="text-[15px] font-semibold">Filmed from</Label><ToggleGroup type="single" value={prefs.view} onValueChange={v => v && set({ view: v as Prefs['view'] })} className="mt-2 grid w-full grid-cols-2 rounded-xl bg-muted p-1">{([['face_on', 'The side'], ['down_the_line', 'Behind']] as const).map(([v, t]) => <ToggleGroupItem key={v} value={v} className="h-10 w-full rounded-lg! px-1 text-base font-semibold data-[state=on]:bg-card data-[state=on]:shadow-sm">{t}</ToggleGroupItem>)}</ToggleGroup></div>
          {prefs.view === 'down_the_line' && <p className="mt-2 text-[15px] leading-snug text-muted-foreground">You get the swing path and body numbers. Ball and club speed need a video from the side.</p>}
          <div className="mt-4"><Label className="text-[15px] font-semibold">Zoom it was filmed with</Label><ToggleGroup type="single" value={prefs.lens} onValueChange={v => v && set({ lens: v as Prefs['lens'] })} className="mt-2 grid w-full grid-cols-3 rounded-xl bg-muted p-1">{([['ultrawide', '0.5×'], ['main', '1×'], ['tele2x', '2×']] as const).map(([v, t]) => <ToggleGroupItem key={v} value={v} className="h-10 w-full rounded-lg! px-1 text-base font-semibold data-[state=on]:bg-card data-[state=on]:shadow-sm">{t}</ToggleGroupItem>)}</ToggleGroup></div>
          <Accordion type="single" collapsible className="mt-2"><AccordionItem value="more" className="border-0"><AccordionTrigger className="min-h-12 text-[15px] font-semibold hover:no-underline">Make the numbers tighter</AccordionTrigger><AccordionContent className="grid gap-5 pt-1 sm:grid-cols-2">
            <Field id="spin" label={`Your spin with ${clubName(prefs.club).toLowerCase()}`} unit="rpm" value={prefs.spin[prefs.club]} hint="From a launch monitor. Helps carry most." on={v => set({ spin: { ...prefs.spin, [prefs.club]: v ?? undefined } })} key={prefs.club} />
            <Field id="height" label="Your height" unit="cm" value={prefs.heightCm} hint="Sharpens the body numbers." on={v => set({ heightCm: v })} />
            <Field id="temp" label="Temperature" unit="°C" value={prefs.tempC} hint="Warm air lets the ball fly farther." on={v => set({ tempC: v })} />
            <Field id="alt" label="Height above sea" unit="m" value={prefs.altitudeM} hint="Thin air carries farther." on={v => set({ altitudeM: v })} />
          </AccordionContent></AccordionItem></Accordion>
        </section>
        <section className="rounded-3xl bg-card p-5 shadow-soft"><div className="flex items-center gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-primary"><Crosshair className="size-5.5" /></span><div className="min-w-0 flex-1"><h2 className="font-bold">{marks ? `Clubhead marked in ${marks} pictures` : 'Club path looks wrong?'}</h2><p className="text-[15px] leading-snug text-muted-foreground">{marks ? 'These guide the search.' : 'The clubhead is found by itself. Marking it by hand helps in dim or busy videos.'}</p></div><Button variant="secondary" className="h-11 rounded-full px-5 font-semibold" onClick={onMark}>{marks ? 'Edit' : 'Mark'}</Button></div></section>
        <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-background via-background/95 to-transparent px-4 pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:static sm:mx-0 sm:bg-none sm:p-0"><Button size="lg" disabled={!facts.canDecode} className="h-15 w-full rounded-full text-lg font-bold" onClick={onGo}>Analyse my swing</Button>{!facts.canDecode && <p className="mt-2 text-center text-sm text-primary">This browser cannot play {facts.codec === 'hevc' ? 'iPhone video (HEVC)' : 'this kind of video'}. Open SwingArc on your iPhone, or in Safari.</p>}</div>
      </div>
    </div>
  );
}
