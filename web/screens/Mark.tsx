import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import type { Tap } from '../../engine/analyseClip';
import { marksAround } from '@/lib/marks';
import { Picture } from './Setup';
/** Two steps: slide to the hit, then touch the clubhead in a handful of pictures. A close-up beside the finger keeps the aim true. */
export function Mark({ times, size, start, onDone, onBack }: { times: number[]; size: { width: number; height: number }; start: Tap[]; onDone: (t: Tap[]) => void; onBack: () => void }) {
  const [hit, setHit] = useState<number | null>(null), [i, setI] = useState(Math.floor(times.length * 0.6)), [step, setStep] = useState(0), [taps, setTaps] = useState<Tap[]>(start), [touch, setTouch] = useState<{ x: number; y: number } | null>(null);
  const picks = useMemo(() => hit === null ? [] : marksAround(times, times[hit]), [hit, times]), at = hit === null ? i : picks[Math.min(step, picks.length - 1)], picture = useRef<ImageBitmap | null>(null), loupe = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  const ready = useCallback((b: ImageBitmap) => { picture.current = b; }, []), here = taps.find(t => t.t === times[at]);
  const place = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
  useEffect(() => { const c = loupe.current, b = picture.current; if (!c || !b || !touch) return; const g = c.getContext('2d')!, w = b.width / 12; g.fillStyle = '#141414'; g.fillRect(0, 0, 240, 240); g.drawImage(b, touch.x * b.width - w / 2, touch.y * b.height - w / 2, w, w, 0, 0, 240, 240); g.strokeStyle = '#e8292e'; g.lineWidth = 4; g.beginPath(); g.arc(120, 120, 26, 0, 7); g.moveTo(120, 86); g.lineTo(120, 104); g.moveTo(120, 136); g.lineTo(120, 154); g.moveTo(86, 120); g.lineTo(104, 120); g.moveTo(136, 120); g.lineTo(154, 120); g.stroke(); }, [touch]);
  const next = (list = taps) => { if (step + 1 >= picks.length) onDone(list.sort((a, b) => a.t - b.t)); else setStep(step + 1); };
  const put = (p: { x: number; y: number }) => { const list = [...taps.filter(t => t.t !== times[at]), { t: times[at], x: p.x * size.width, y: p.y * size.height }]; setTaps(list); setTouch(null); next(list); };
  const upright = size.height > size.width;
  return (
    <div className={upright ? 'mx-auto grid max-w-5xl gap-5 md:grid-cols-[auto_1fr] md:items-center' : 'mx-auto grid max-w-5xl gap-5 landscape:max-lg:grid-cols-[1.6fr_1fr] landscape:max-lg:items-center'}>
      <div className="flex justify-center overflow-hidden rounded-3xl bg-ink shadow-soft">
        <div ref={box} className="relative touch-none select-none" style={{ aspectRatio: `${size.width} / ${size.height}`, maxHeight: '64svh', width: upright ? 'auto' : '100%', height: upright ? '64svh' : undefined }}
          onPointerDown={e => { if (hit === null) return; e.currentTarget.setPointerCapture(e.pointerId); setTouch(place(e)); }} onPointerMove={e => touch && setTouch(place(e))} onPointerUp={e => touch && put(place(e))} onPointerCancel={() => setTouch(null)}>
          <Picture i={at} onReady={ready} className="size-full" />
          {here && !touch && <span className="pointer-events-none absolute size-7 -translate-1/2 rounded-full border-3 border-brand shadow-[0_0_0_2px_white]" style={{ left: `${100 * here.x / size.width}%`, top: `${100 * here.y / size.height}%` }} />}
          {touch && <canvas ref={loupe} width={240} height={240} className={`pointer-events-none absolute top-3 size-32 rounded-full border-4 border-white shadow-lift ${touch.x > 0.5 ? 'left-3' : 'right-3'}`} />}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        {hit === null ? <>
          <div><h1 className="text-2xl font-extrabold tracking-tight">Slide to the hit</h1><p className="mt-1 text-muted-foreground">Stop on the picture where the club meets the ball. Within a few pictures is fine.</p></div>
          <Slider aria-label="Picture" min={0} max={times.length - 1} value={[i]} onValueChange={v => setI(v[0])} className="py-4 [&_[data-slot=slider-thumb]]:size-8 [&_[data-slot=slider-track]]:h-2.5" />
          <div className="flex gap-3"><Button variant="secondary" className="size-14 rounded-full" aria-label="One picture back" onClick={() => setI(Math.max(0, i - 1))}><ChevronLeft className="size-6" /></Button><Button className="h-14 flex-1 rounded-full text-lg font-bold" onClick={() => { setHit(i); setStep(0); }}>This is the hit</Button><Button variant="secondary" className="size-14 rounded-full" aria-label="One picture forward" onClick={() => setI(Math.min(times.length - 1, i + 1))}><ChevronRight className="size-6" /></Button></div>
          <Button variant="ghost" className="h-11 rounded-full text-muted-foreground" onClick={onBack}>Not now</Button>
        </> : <>
          <div aria-live="polite"><h1 className="text-2xl font-extrabold tracking-tight">Touch the clubhead</h1><p className="mt-1 text-muted-foreground">Picture <span className="num">{step + 1}</span> of {picks.length}. Hold and slide to aim, let go to place it.</p></div>
          <div className="flex gap-1.5" aria-hidden="true">{picks.map((p, k) => <span key={p} className={`h-2 flex-1 rounded-full ${k === step ? 'bg-foreground' : taps.some(t => t.t === times[p]) ? 'bg-brand' : 'bg-border'}`} />)}</div>
          <div className="flex gap-3"><Button variant="secondary" className="h-14 flex-1 rounded-full text-base font-semibold" onClick={() => step ? setStep(step - 1) : setHit(null)}><ChevronLeft className="size-5" /> Back</Button><Button variant="secondary" className="h-14 flex-1 rounded-full text-base font-semibold" onClick={() => { const list = taps.filter(t => t.t !== times[at]); setTaps(list); next(list); }}><EyeOff className="size-5" /> Can’t see it</Button></div>
          {taps.length >= 6 && <Button variant="ghost" className="h-11 rounded-full text-primary" onClick={() => onDone([...taps].sort((a, b) => a.t - b.t))}>Done, use these {taps.length}</Button>}
        </>}
      </div>
    </div>
  );
}
