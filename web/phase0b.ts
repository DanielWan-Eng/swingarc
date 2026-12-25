// Phase 0B: measures what this phone can really do with a slow-motion clip.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import { openClip } from '../engine/decode/clip';
import { askFilmedAt, rateNote, type Rate } from '../engine/decode/filmedAt';
import { checkClip, estimateAnalysis } from '../engine/quality/clipCheck';
type Pose = { model: string; delegate: string; loadS: number; firstMs: number; medianMs: number; p90Ms: number; runs: number; personFoundPct: number; error?: string };
export interface Report {
  when: string; source: string; device: string; screen: string; fileType: string; sizeMB: number; container: string; codec: string; width: number; height: number; rotation: number; hdr: boolean;
  framesInFile: number; framesDecoded: number; durationS: number; medianFps: number; averageFps: number; variable: boolean; segments: string; droppedFrames: number; duplicates: number; longestGapMs: number; verdict: string;
  openS: number; decodeFps: number; decodeMsPerFrame: number; drawFps: number; longestStallMs: number; frameMB: number; heapPeakMB: number | null; held48: string; pose: Pose[]; estimate5sClipS: Record<string, number>; complaints: string[]; /** rate given by a person, null = the file's own times */ givenFps: number | null; rateNote: string;
}
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, KEY = 'phase0b', CRASH = 'phase0b-step';
const MODEL = (m: string) => `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${m}/float16/latest/pose_landmarker_${m}.task`;
const step = (s: string, p: number) => { $('step').textContent = s; ($('bar') as HTMLProgressElement).value = p; localStorage.setItem(CRASH, s); };
const q = (a: number[], f: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * f))];
const breathe = () => new Promise(r => setTimeout(r));
const heap = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;

export async function runCheck(file: File, source: string, o: { models?: string[]; delegates?: ('GPU' | 'CPU')[]; poseRuns?: number; rate?: Rate } = {}): Promise<Report> {
  const { models = ['lite', 'full', 'heavy'], delegates = ['GPU', 'CPU'], poseRuns = 40, rate = null } = o;
  step('Opening the file', 0.02);
  let t0 = performance.now();
  const clip = await openClip(file), openS = (performance.now() - t0) / 1000, T = clip.timing;
  let trueT = T; if (rate) { step('Reading every picture', 0.05); const c = await openClip(file, rate); trueT = c.timing; c.dispose(); } // the speed tests below still use the file as it is
  const complaints = checkClip({ timing: trueT, codec: clip.codec, width: clip.width, height: clip.height });
  if (!clip.canDecode) throw new Error(`This browser cannot decode ${clip.codecString}`);
  step('Decoding every frame', 0.1);
  let n = 0, last = performance.now(), stall = 0, frameMB = 0, peak = heap() ?? 0; t0 = last;
  for await (const s of clip.frames()) {
    const now = performance.now(); if (n) stall = Math.max(stall, now - last); last = now;
    if (!n) { try { frameMB = s.allocationSize() / 1e6; } catch { frameMB = clip.width * clip.height * 1.5 / 1e6; } }
    s.close(); n++;
    if (n % 60 === 0) { step(`Decoding every frame: ${n} of ${T.frameCount}`, 0.1 + 0.25 * n / T.frameCount); peak = Math.max(peak, heap() ?? 0); await breathe(); }
  }
  const decodeS = (performance.now() - t0) / 1000;
  step('Decoding and reading pixels', 0.36); // the ball tracker needs pixels, not just frames
  const W = 640, H = Math.round(640 * clip.height / clip.width / 2) * 2, c = new OffscreenCanvas(W, H), x = c.getContext('2d', { willReadFrequently: true })!;
  t0 = performance.now(); let m = 0;
  for await (const s of clip.frames()) { s.draw(x, 0, 0, W, H); x.getImageData(0, 0, W, H); s.close(); if (++m >= 300) break; if (m % 60 === 0) await breathe(); }
  const drawS = (performance.now() - t0) / 1000;
  step('Holding 48 full frames in memory', 0.45);
  let held48 = 'ok'; const hold: ImageBitmap[] = [];
  try { for await (const s of clip.frames()) { const f = s.toVideoFrame(); hold.push(await createImageBitmap(f)); f.close(); s.close(); if (hold.length >= 48) break; } held48 = `ok (${hold.length})`; }
  catch (e) { held48 = `failed at ${hold.length}: ${(e as Error).message}`; }
  peak = Math.max(peak, heap() ?? 0); hold.forEach(b => b.close());
  const pose: Pose[] = [], vision = await FilesetResolver.forVisionTasks('./mediapipe');
  const total = models.length * delegates.length; let k = 0;
  const pick = Array.from({ length: poseRuns }, (_, i) => T.durationS * (0.2 + 0.6 * i / poseRuns) + clip.timestampsS[0]);
  for (const model of models) for (const delegate of delegates) {
    step(`Body tracking: ${model} model on ${delegate}`, 0.5 + 0.48 * k++ / total); await breathe();
    const p: Pose = { model, delegate, loadS: 0, firstMs: 0, medianMs: 0, p90Ms: 0, runs: 0, personFoundPct: 0 };
    try {
      t0 = performance.now();
      const lm = await PoseLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: MODEL(model), delegate }, runningMode: 'VIDEO', numPoses: 1 });
      p.loadS = (performance.now() - t0) / 1000;
      const ms: number[] = []; let found = 0, i = 0; const cv = document.createElement('canvas'); cv.width = 960; cv.height = Math.round(960 * clip.height / clip.width); const g = cv.getContext('2d')!;
      for (const ts of pick) {
        const s = await clip.frameAt(ts); if (!s) continue;
        s.draw(g, 0, 0, cv.width, cv.height); s.close();
        const a = performance.now(), r = lm.detectForVideo(cv, 1 + i * 33); const d = performance.now() - a;
        if (i++) ms.push(d); else p.firstMs = d;
        if (r.landmarks.length) found++; if (i % 5 === 0) await breathe();
      }
      p.runs = i; p.medianMs = q(ms, 0.5); p.p90Ms = q(ms, 0.9); p.personFoundPct = 100 * found / i; lm.close();
    } catch (e) { p.error = (e as Error).message ?? String(e); }
    pose.push(p); peak = Math.max(peak, heap() ?? 0);
  }
  clip.dispose();
  const estimate5sClipS: Record<string, number> = {};
  for (const p of pose) if (!p.error) estimate5sClipS[`${p.model} ${p.delegate}`] = estimateAnalysis({ decodeMsPerFrame: 1000 * decodeS / n, pixelMsPerFrame: Math.max(0, 1000 * drawS / m - 1000 * decodeS / n), poseMsPerRun: p.medianMs, startupS: p.loadS + p.firstMs / 1000, fps: trueT.captureFps, clipS: 5 }).totalS;
  localStorage.removeItem(CRASH); $('step').textContent = 'Done'; ($('bar') as HTMLProgressElement).value = 1;
  return {
    when: new Date().toISOString(), source, device: navigator.userAgent, screen: `${screen.width}x${screen.height}@${devicePixelRatio}`, fileType: file.type, sizeMB: file.size / 1e6,
    container: clip.container, codec: `${clip.codec} (${clip.codecString})`, width: clip.width, height: clip.height, rotation: clip.rotation, hdr: clip.hdr,
    framesInFile: T.frameCount, framesDecoded: n, durationS: T.durationS, medianFps: T.medianFps, averageFps: T.averageFps, variable: T.variable, segments: T.segments.map(s => `${s.frames} at ${s.fps.toFixed(1)}`).join(', '),
    droppedFrames: T.dropped.reduce((s, d) => s + d.missing, 0), duplicates: T.duplicates, longestGapMs: T.longestGapMs, verdict: trueT.verdict, givenFps: rate?.captureFps ?? null, rateNote: rateNote(trueT),
    openS, decodeFps: n / decodeS, decodeMsPerFrame: 1000 * decodeS / n, drawFps: m / drawS, longestStallMs: stall, frameMB, heapPeakMB: heap() === undefined ? null : peak / 1e6, held48, pose, estimate5sClipS, complaints: complaints.map(c => `${c.level}: ${c.title} ${c.fix}`),
  };
}
const esc = (s: unknown) => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const rows = (r: [string, unknown][]) => `<table>${r.map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</table>`;
function show(r: Report) {
  $('out').innerHTML = `<h2>${esc(r.source)}: ${r.medianFps.toFixed(1)} frames per second</h2>` +
    (r.complaints.length ? r.complaints.map(c => `<div class="${c.split(':')[0]}">${esc(c.replace(/^\w+: /, ''))}</div>`).join('') : r.givenFps ? '' : '<div class="ok">The original slow-motion file came through complete.</div>') + (r.rateNote ? `<div class="warn">${esc(r.rateNote)}</div>` : '') +
    rows([['Video', `${r.width} × ${r.height}, ${r.codec}, ${r.container}, ${r.sizeMB.toFixed(1)} MB`], ['Frames in file / decoded', `${r.framesInFile} / ${r.framesDecoded}`], ['Length', `${r.durationS.toFixed(2)} s`],
      ['Frame rates found', r.segments], ['Missing frames', r.droppedFrames], ['Decode speed', `${r.decodeFps.toFixed(0)} frames a second (${r.decodeMsPerFrame.toFixed(1)} ms each)`], ['Decode and read pixels', `${r.drawFps.toFixed(0)} frames a second`],
      ['One decoded frame', `${r.frameMB.toFixed(1)} MB`], ['Hold 48 frames', r.held48], ['Peak memory', r.heapPeakMB === null ? 'Safari does not report it' : `${r.heapPeakMB.toFixed(0)} MB (script only)`],
      ...r.pose.map(p => [`Body tracking: ${p.model}, ${p.delegate}`, p.error ? `failed: ${p.error}` : `${p.medianMs.toFixed(0)} ms per frame (slowest tenth ${p.p90Ms.toFixed(0)}), person found in ${p.personFoundPct.toFixed(0)}%, about ${r.estimate5sClipS[`${p.model} ${p.delegate}`].toFixed(0)} s for a 5 s clip`] as [string, unknown])]);
}
const all = (): Report[] => JSON.parse(localStorage.getItem(KEY) ?? '[]');
const saved = () => { $('saved').innerHTML = all().map(r => `<div>${esc(r.when.slice(0, 16).replace('T', ' '))} · ${esc(r.source)} · ${r.framesInFile} frames · ${r.medianFps.toFixed(1)} fps · ${esc(r.codec.split(' ')[0])} · ${esc(r.verdict)}</div>`).join('') || 'None yet'; };
if (document.getElementById('run')) {
  const crash = localStorage.getItem(CRASH), bits = [['Secure page', isSecureContext], ['Video decoding', 'VideoDecoder' in window], ['Video encoding', 'VideoEncoder' in window], ['WebGPU', 'gpu' in navigator]] as const;
  $('env').innerHTML = bits.map(([a, b]) => `<span class="${b ? 'ok' : 'stop'}" style="display:inline-block;margin:4px">${a}: ${b ? 'yes' : 'no'}</span>`).join('') + (crash ? `<div class="stop">Last time the page stopped during: ${esc(crash)}. That usually means the phone ran out of memory.</div>` : '');
  localStorage.removeItem(CRASH); saved();
  let rate: Rate = null;
  $('file').onchange = async () => {
    const f = $<HTMLInputElement>('file').files?.[0]; rate = null; $('filmed').hidden = true; ($('run') as HTMLButtonElement).disabled = !f; if (!f) return;
    try { const c = await openClip(f); c.dispose(); if (f === $<HTMLInputElement>('file').files?.[0]) askFilmedAt($('filmed'), c.timing, r => { rate = r; }); } catch { /* the test itself reports a file it cannot open */ }
  };
  $('run').onclick = async () => {
    const f = $<HTMLInputElement>('file').files![0], b = $('run') as HTMLButtonElement; b.disabled = true; $('bar').hidden = false; $('out').innerHTML = '';
    try { const r = await runCheck(f, (document.querySelector('input[name=src]:checked') as HTMLInputElement).value, { rate }); localStorage.setItem(KEY, JSON.stringify([...all(), r])); show(r); saved(); }
    catch (e) { $('out').innerHTML = `<div class="stop">${esc((e as Error).message)}</div>`; localStorage.removeItem(CRASH); } finally { b.disabled = false; }
  };
  $('copy').onclick = async () => { await navigator.clipboard.writeText(JSON.stringify(all(), null, 1)); $('copy').textContent = 'Copied'; };
  $('clear').onclick = () => { localStorage.removeItem(KEY); saved(); };
}
