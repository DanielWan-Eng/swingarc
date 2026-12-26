import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Tap } from '../engine/analyseClip';
import { reset, run } from '@/lib/engine';
import { forgetShots, MAIN, savedShots, saveShot, usePrefs, type Saved } from '@/lib/store';
import type { Facts, Rate, Shot } from '@/lib/worker';
import { Arc } from '@/parts/Arc';
import { Home } from '@/screens/Home';
import { Mark } from '@/screens/Mark';
import { Results } from '@/screens/Results';
import { Setup } from '@/screens/Setup';
type Where = 'home' | 'setup' | 'mark' | 'working' | 'results';
export function App() {
  const [where, setWhere] = useState<Where>('home'), [prefs, set] = usePrefs(), [facts, setFacts] = useState<Facts | null>(null), [taps, setTaps] = useState<Tap[]>([]), [shot, setShot] = useState<Shot | null>(null), [error, setError] = useState(''), [work, setWork] = useState({ text: '', share: 0 }), [shots, setShots] = useState<Saved[]>(savedShots), [truth, setTruth] = useState<Record<string, number> | null>(null), file = useRef<File | null>(null), turn = useRef(0);
  const go = (w: Where) => { setWhere(w); scrollTo({ top: 0 }); };
  useEffect(() => { if (where === 'home') return; const ask = (e: BeforeUnloadEvent) => e.preventDefault(); if (where === 'working') addEventListener('beforeunload', ask); return () => removeEventListener('beforeunload', ask); }, [where]);
  const fail = (e: unknown, back: Where) => { setError((e as Error).message); go(back); };
  const home = () => { turn.current++; reset(); file.current = null; setFacts(null); setTaps([]); setShot(null); setTruth(null); go('home'); };
  const openFile = async (f: File, marks: Tap[] = []) => { const me = ++turn.current; setError(''); setWork({ text: 'Opening the video', share: 0.03 }); go('working'); file.current = f; try { const q = await run('open', { file: f }); if (me !== turn.current) return; setFacts(q); setTaps(marks); go('setup'); } catch (e) { if (me === turn.current) fail(e, 'home'); } };
  const sample = async () => { setError(''); setWork({ text: 'Fetching the sample', share: 0.03 }); go('working'); try { const [v, j] = await Promise.all([fetch('./sample.mp4').then(r => { if (!r.ok) throw new Error('The sample could not be loaded. Check your connection.'); return r.blob(); }), fetch('./sample.json').then(r => r.json())]); setTruth(j.truth); set({ club: 'driver', handedness: 'right', view: 'face_on', lens: 'main' }); await openFile(new File([v], 'sample.mp4', { type: 'video/mp4' })); } catch (e) { fail(e, 'home'); } };
  const rate = async (r: Rate | undefined) => { const old = facts!; try { const q = await run('open', { file: file.current!, rate: r }, (text, share) => setWork({ text, share })); setTaps(t => t.flatMap(p => { const share = (p.t - old.times[0]) / (old.times[old.times.length - 1] - old.times[0] || 1), at = q.times[0] + share * (q.times[q.times.length - 1] - q.times[0]); return [{ ...p, t: q.times.reduce((a, b) => Math.abs(b - at) < Math.abs(a - at) ? b : a) }]; })); setFacts(q); setError(''); } catch (e) { setError((e as Error).message); } };
  const analyse = async () => {
    const me = ++turn.current; setError(''); setWork({ text: 'Starting', share: 0.01 }); go('working'); const lock = await navigator.wakeLock?.request('screen').catch(() => null);
    try {
      const s = await run('analyse', { club: prefs.club, handedness: prefs.handedness, view: prefs.view, taps, body: prefs.body, lens: prefs.lens, spinRpm: prefs.spin[prefs.club], golferHeightM: prefs.heightCm ? prefs.heightCm / 100 : undefined, weather: { tempC: prefs.tempC ?? undefined, altitudeM: prefs.altitudeM ?? undefined }, mediapipe: new URL('./mediapipe', document.baseURI).href }, (text, share) => { if (me === turn.current) setWork({ text, share }); });
      if (me !== turn.current) return; setShot(s); if (!truth && MAIN.some(k => s.analysis.metrics[k].value !== null)) { saveShot({ id: s.analysis.clip.id, when: new Date().toISOString(), club: prefs.club, metrics: Object.fromEntries(MAIN.map(k => [k, s.analysis.metrics[k]])) as Saved['metrics'] }); setShots(savedShots()); } go('results');
    } catch (e) { if (me === turn.current) fail(e, 'setup'); } finally { lock?.release(); }
  };
  return (
    <div className="mx-auto min-h-svh max-w-6xl px-[max(1rem,env(safe-area-inset-left))] pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-6">
      <header className="sticky top-0 z-20 -mx-4 flex h-16 items-center justify-between bg-background/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:-mx-6 sm:px-6">
        <button className="flex h-11 items-center gap-2.5 rounded-full pr-3 text-xl font-extrabold tracking-tight" onClick={home} aria-label="SwingArc, start again"><img src="./logo.svg" alt="" className="size-9 rounded-[10px]" />SwingArc</button>
        {where !== 'home' && <Button variant="secondary" className="size-11 rounded-full" aria-label="Close this video" onClick={home}><X className="size-5" /></Button>}
      </header>
      <main className="pt-3">
        {error && <p role="alert" className="mb-5 rounded-3xl bg-brand-soft p-4 font-medium text-primary">{error}</p>}
        {where === 'home' && <Home units={prefs.units} shots={shots} onFile={f => { setTruth(null); openFile(f); }} onSample={sample} onForget={() => { forgetShots(); setShots([]); }} />}
        {where === 'setup' && facts && <Setup sample={!!truth} facts={facts} prefs={prefs} set={set} marks={taps.length} onRate={rate} onMark={() => go('mark')} onGo={analyse} />}
        {where === 'mark' && facts && <Mark times={facts.times} size={facts} start={taps} onDone={t => { setTaps(t); go('setup'); }} onBack={() => go('setup')} />}
        {where === 'working' && <div className="grid min-h-[70svh] place-items-center"><div className="flex flex-col items-center gap-6"><Arc share={work.share}><span className="num text-5xl font-extrabold">{Math.round(100 * work.share)}<span className="text-2xl text-muted-foreground">%</span></span></Arc><p className="text-lg font-semibold" aria-live="polite">{work.text}</p><p className="max-w-[34ch] text-center text-muted-foreground">Keep this page open. Your video stays on this device.</p></div></div>}
        {where === 'results' && shot && facts && <Results key={shot.analysis.clip.id} shot={shot} club={prefs.club} units={prefs.units} setUnits={u => set({ units: u })} truth={truth} size={facts} onAgain={home} />}
      </main>
    </div>
  );
}
