import { analyseClip, framesCsv, type ClipResult, type Tap } from '../engine/analyseClip';
import { openClip, scanClip, type Clip } from '../engine/decode/clip';
import { askFilmedAt, rateNote, type Rate } from '../engine/decode/filmedAt';
import { looksSlowed, type Scan } from '../engine/decode/slowed';
import { CLUBS, type Club } from '../engine/quality/clubs';
import { checkClip } from '../engine/quality/clipCheck';
import { exportMp4 } from '../render/export';
import { drawOverlay } from '../render/overlay';
import { buildScene } from '../render/scene';
import { rng } from '../tests/synth';
import { makeClip } from './synthClip';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, view = $<HTMLCanvasElement>('view'), g = view.getContext('2d')!, seek = $<HTMLInputElement>('seek');
let clip: Clip | null = null, taps: Tap[] = [], result: ClipResult | null = null, scene: ReturnType<typeof buildScene> | null = null, busy = 0, file: Blob | null = null, scanning: Promise<Scan | null> = Promise.resolve(null), turn = 0;
const say = (s: string, p?: number) => { $('msg').textContent = s; const b = $<HTMLProgressElement>('bar'); b.hidden = p === undefined || p >= 1; if (p !== undefined) b.value = p; };
for (const c of Object.keys(CLUBS)) $('club').append(new Option(c, c));
async function show() {
  if (!clip) return; const me = ++busy, i = +seek.value, s = await clip.frameAt(clip.timestampsS[i]); if (!s) return; if (me !== busy) { s.close(); return; }
  view.width = clip.width; view.height = clip.height; s.draw(g, 0, 0, clip.width, clip.height); const t = s.timestamp; s.close(); if (scene) drawOverlay(g, scene, t);
  else for (const p of taps) { g.strokeStyle = Math.abs(p.t - t) < 1e-4 ? '#ff2b2b' : '#ffcf3f'; g.lineWidth = 4; g.beginPath(); g.arc(p.x, p.y, 16, 0, 7); g.stroke(); }
  $('info').textContent = ` frame ${i + 1} of ${clip.timestampsS.length}, ${t.toFixed(4)} s, ${taps.length} taps`; ($('go') as HTMLButtonElement).disabled = false;
}
async function use(next: Clip) { // puts a freshly opened clip on the page; taps move to the same pictures on the new clock
  const old = clip; taps = !old ? [] : taps.flatMap(p => { const f = old.fileTimesS[old.timestampsS.indexOf(p.t)], i = next.fileTimesS.findLastIndex(x => x <= f + 1e-6); return i < 0 || f - next.fileTimesS[i] > 0.2 ? [] : [{ ...p, t: next.timestampsS[i] }]; }); taps = taps.filter((p, i) => taps.findIndex(q => q.t === p.t) === i);
  clip = next; old?.dispose(); result = null; scene = null; for (const id of ['save', 'json', 'csv']) $<HTMLButtonElement>(id).disabled = true; seek.max = String(next.timestampsS.length - 1); seek.value = '0'; const T = next.timing, note = rateNote(T), given = T.rateFrom !== 'file';
  $('res').innerHTML = checkClip({ timing: T, codec: next.codec, width: next.width, height: next.height }).filter(c => !(given && c.id === 'converted')).map(c => `<div class="${c.level}">${c.title} ${c.fix}</div>`).join('') + (note ? `<div class="warn">${note}${next.slowed ? ` This video ${next.slowed.notes.join('; ')}.` : ''}</div>` : '');
  say(`${next.width} × ${next.height}, ${T.medianFps.toFixed(1)} fps${given ? ` (${T.rateFrom === 'stated' ? 'your number' : 'worked out'}, not measured)` : ''}, ${next.codec}`); await show();
}
export async function load(b: Blob) {
  const me = ++turn, c = await openClip(b); if (me !== turn) { c.dispose(); return c; } file = b; taps = []; await scanning.catch(() => null); await use(c);
  const ask = askFilmedAt($('filmed'), c.timing, r => setRate(r).catch(x => say(x.message))); scanning = Promise.resolve(null);
  if (looksSlowed(c.timing) && c.canDecode && c.timestampsS.length <= 4000) { // looks once, in the background, for repeats and a full-speed copy
    ask.say('Checking for repeated pictures and a full-speed part…'); scanning = scanClip(c, p => { if (file !== b) throw new Error('another file was opened'); if (me === turn) ask.say(`Checking for repeated pictures and a full-speed part… ${Math.round(100 * p)}%`); });
    scanning.then(s => { if (s && file === b) ask.found(s); }, x => ask.say(`Could not check the pictures: ${x.message}`));
  }
  return c;
}
export async function setRate(r: Rate) {
  const me = ++turn; if (r) say('Reading every picture'); const scan = await scanning.catch(() => null); if (me !== turn) return clip;
  const c = await openClip(file!, { ...r, scan, onProgress: p => say('Reading every picture', p) }); if (me !== turn) { c.dispose(); return clip; } if (c.scan) scanning = Promise.resolve(c.scan); await use(c); return c;
}
export async function analyse(t = taps) {
  result = await analyseClip(clip!, { club: $<HTMLSelectElement>('club').value as Club, taps: t, onProgress: say }); scene = buildScene(result, clip!.width, clip!.height);
  const f = (k: string, q = 1, d = 1) => { const m = result!.analysis.metrics[k]; return m.value === null ? `not available: ${m.reason}` : `${(m.value * q).toFixed(d)}${m.low === null ? '' : ` (${(m.low * q).toFixed(d)} to ${(m.high! * q).toFixed(d)})`} · ${m.label}`; }, note = rateNote(clip!.timing);
  $('res').innerHTML = `${note ? `<div class="warn">${note}</div>` : ''}<table>${([['Club speed, mph', f('clubSpeed', 2.23694)], ['Ball speed, mph', f('ballSpeed', 2.23694)], ['Launch angle, °', f('launchAngle')], ['Smash factor', f('smash', 1, 2)], ['Carry, yd', f('carry', 1.09361, 0)], ['Peak height, yd', f('peakHeight', 1.09361, 0)], ['Warnings', result.analysis.warnings.join(', ') || 'none'], ['Notes', result.notes.join('; ')]] as const).map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>`;
  for (const id of ['save', 'json', 'csv']) $<HTMLButtonElement>(id).disabled = false; await show(); return result;
}
const give = (b: Blob, name: string) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); };
export const truthTaps = (truth: { impactS: number; head: (t: number) => { x: number; y: number } }, times: number[], errPx = 7, seed = 1): Tap[] => { // a person tapping a few pixels off
  const r = rng(seed); return [-0.93, -0.72, -0.6, -0.48, -0.31, -0.16, -0.11, -0.07, -0.04, -0.015, 0.02, 0.06, 0.12, 0.25, 0.5].map(d => { const t = times.reduce((a, b) => Math.abs(b - truth.impactS - d) < Math.abs(a - truth.impactS - d) ? b : a), h = truth.head(t); return { t, x: h.x + errPx * r.n(), y: h.y + errPx * r.n() }; });
};
$<HTMLInputElement>('file').onchange = e => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) load(f).catch(x => say(x.message)); };
seek.oninput = show; $('prev').onclick = () => { seek.stepDown(); show(); }; $('next').onclick = () => { seek.stepUp(); show(); }; $('undo').onclick = () => { taps.pop(); show(); };
view.onpointerdown = e => { if (!clip || scene) return; const b = view.getBoundingClientRect(), t = clip.timestampsS[+seek.value]; taps = taps.filter(p => p.t !== t); taps.push({ t, x: (e.clientX - b.left) / b.width * clip.width, y: (e.clientY - b.top) / b.height * clip.height }); show(); };
$('go').onclick = () => { scene = null; analyse().catch(x => say(x.message)); };
$('demo').onclick = async () => { const m = await makeClip({ shot: { ballMph: 163, launchDeg: 12.4, startDeg: 2, spinRpm: 2600 } }, p => say('Making the test clip', p)); await load(m.blob); taps = truthTaps(m.truth, clip!.timestampsS); show(); };
$('save').onclick = async () => { const b = await exportMp4(clip!, scene!, { onProgress: p => say('Making the MP4', p) }); say('MP4 ready', 1); const v = $<HTMLVideoElement>('mp4'); v.src = URL.createObjectURL(b); v.hidden = false; give(b, 'golf-swing.mp4'); };
$('json').onclick = () => give(new Blob([JSON.stringify(result!.analysis, null, 1)]), 'analysis.json'); $('csv').onclick = () => give(new Blob([framesCsv(result!)]), 'frames.csv');
Object.assign(window, { lab: { makeClip, load, setRate, scanClip, analyse, exportMp4, truthTaps, openClip, analyseClip, buildScene, framesCsv, get clip() { return clip; }, get result() { return result; }, get scene() { return scene; }, show, seek } });
