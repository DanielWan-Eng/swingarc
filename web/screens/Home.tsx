import { useRef } from 'react';
import { ChevronRight, Film, Lock, Play, Smartphone, Sun, Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { canRun } from '@/lib/engine';
import { titleOf, write, type Units } from '@/lib/numbers';
import { MAIN, type Saved } from '@/lib/store';
const HOW = [[Smartphone, 'Phone sideways, facing the golfer', 'Rest it on something still, at hand height, straight across from the ball.'], [Timer, 'Slo-mo at 240 frames a second', 'Settings, Camera, Record Slo-mo, 1080p at 240 fps.'], [Sun, 'Bright light, ball in the picture', 'Leave room on the side the ball flies to. Daylight beats indoor lamps.']] as const;
export function Home({ units, shots, onFile, onSample, onForget }: { units: Units; shots: Saved[]; onFile: (f: File) => void; onSample: () => void; onForget: () => void }) {
  const pick = useRef<HTMLInputElement>(null), ok = canRun();
  return (
    <div className="grid gap-8 lg:grid-cols-[1.05fr_.95fr] lg:items-start lg:gap-12">
      <section className="flex flex-col items-center pt-4 text-center short:pt-0 lg:items-start lg:pt-16 lg:text-left">
        <img src="./logo.svg" alt="" className="size-28 rounded-[26px] shadow-lift short:hidden lg:size-32" />
        <h1 className="mt-7 max-w-[14ch] text-[42px] leading-[1.04] font-extrabold tracking-[-0.03em] text-balance sm:text-6xl short:mt-0 short:max-w-none short:text-[34px]">Your swing, measured from one video</h1>
        <p className="mt-4 max-w-[40ch] text-lg leading-relaxed text-pretty text-muted-foreground short:mt-2 short:max-w-[70ch] short:text-base">Choose a slow-motion clip. You get it back with the club path and ball flight drawn on, plus club speed, ball speed, launch and carry.</p>
        <input ref={pick} type="file" accept="video/*,.mov,.mp4,.m4v" className="hidden" aria-label="Choose a video" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
        {ok ? <div className="mt-7 flex w-full max-w-md flex-col gap-3 sm:flex-row short:mt-4">
          <Button size="lg" className="h-15 rounded-full text-lg font-bold sm:flex-1" onClick={() => pick.current?.click()}><Film className="size-5" /> Choose video</Button>
          <Button size="lg" variant="secondary" className="h-15 rounded-full px-7 text-lg font-semibold" onClick={onSample}><Play className="size-5" /> Try a sample</Button>
        </div> : <p className="mt-7 rounded-2xl bg-estimated-soft p-4 text-left text-estimated">This browser cannot read video frames. Use Safari on iOS 17 or later, or a current Chrome or Edge.</p>}
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Lock className="size-4" /> Your video never leaves this device.</p>
      </section>
      <div className="flex flex-col gap-5 lg:pt-16">
        <section className="rounded-3xl bg-card p-5 shadow-soft sm:p-6">
          <h2 className="text-xl font-bold">How to film it</h2>
          <ul className="mt-4 flex flex-col gap-5">{HOW.map(([Icon, title, text]) => <li key={title} className="flex gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-primary"><Icon className="size-5.5" /></span><div><div className="font-semibold">{title}</div><p className="mt-0.5 text-[15px] leading-snug text-muted-foreground">{text}</p></div></li>)}</ul>
        </section>
        {shots.length > 0 && <section className="rounded-3xl bg-card p-5 shadow-soft sm:p-6">
          <div className="flex items-center justify-between"><h2 className="text-xl font-bold">Your shots</h2><Button variant="ghost" size="sm" className="h-11 rounded-full text-muted-foreground" onClick={onForget}>Clear list</Button></div>
          <ul className="mt-1 divide-y">{shots.slice(0, 12).map(s => <li key={s.id} className="py-3"><div className="flex items-baseline justify-between"><span className="font-semibold capitalize">{s.club.replace('-', ' ')}</span><span className="text-sm text-muted-foreground">{new Date(s.when).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span></div>
            <div className="num mt-1 grid grid-cols-4 gap-2">{MAIN.map(k => { const w = write(k, s.metrics[k], units); return <div key={k}><div className="text-lg font-bold">{w?.value ?? '–'}<span className="ml-0.5 text-xs font-semibold text-muted-foreground">{w?.unit}</span></div><div className="text-xs text-muted-foreground">{titleOf(k).replace(' angle', '')}</div></div>; })}</div></li>)}</ul>
        </section>}
        <a className="flex items-center justify-between rounded-3xl px-2 py-1 text-sm text-muted-foreground hover:text-foreground" href="https://github.com/shadcn-ui/ui" target="_blank" rel="noreferrer">Interface built with shadcn/ui <ChevronRight className="size-4" /></a>
      </div>
    </div>
  );
}
