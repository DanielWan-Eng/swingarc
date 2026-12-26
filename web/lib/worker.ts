// All the heavy work happens here, off the page, so the screen never freezes. The video never leaves the device.
import { analyseClip, framesCsv, type ClipResult, type PoseFrame, type Tap } from '../../engine/analyseClip';
import { fromMediaPipe, planPose } from '../../engine/body';
import { openClip, scanClip, type Clip } from '../../engine/decode/clip';
import { looksSlowed, type Scan } from '../../engine/decode/slowed';
import type { RateFrom } from '../../engine/decode/timing';
import { checkClip, type Complaint } from '../../engine/quality/clipCheck';
import type { Club } from '../../engine/quality/clubs';
import type { Weather } from '../../engine/spin/air';
import { movieCut } from '../../render/cut';
import { exportMp4 } from '../../render/export';
import type { Scene } from '../../render/overlay';
import { buildScene } from '../../render/scene';
export interface Rate { captureFps: number; rateFrom: Exclude<RateFrom, 'file'> }
export interface Facts { width: number; height: number; codec: string | null; canDecode: boolean; times: number[]; fps: number; captureFps: number; rateFrom: RateFrom; refused?: string; maybeSlowed: boolean; complaints: Complaint[] }
export interface Options { club: Club; handedness: 'right' | 'left'; view: 'face_on' | 'down_the_line'; taps: Tap[]; lens?: 'main' | 'ultrawide' | 'tele2x'; spinRpm?: number; golferHeightM?: number; weather?: Weather; windTail?: number; body: boolean; mediapipe: string }
export interface Shot { analysis: ClipResult['analysis']; ball: ClipResult['ball']; club: ClipResult['club']; rest: ClipResult['rest']; notes: string[]; csv: string; json: string; bodyNote: string | null }
let clip: Clip | null = null, file: Blob | null = null, scan: Scan | null = null, scene: Scene | null = null, bodyHitS: number | undefined, slowMotion = false;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task';
const SLOW = /slow motion/;
type Say = (text: string, share: number) => void;
const facts = (c: Clip): Facts => { const t = c.timing; return { width: c.width, height: c.height, codec: c.codec, canDecode: c.canDecode, times: c.timestampsS, fps: t.medianFps, captureFps: t.captureFps, rateFrom: t.rateFrom, refused: t.refused, maybeSlowed: t.rateFrom === 'file' && looksSlowed(t), complaints: checkClip({ timing: t, codec: c.codec, width: c.width, height: c.height, shown: c.slowed ? 1 + c.slowed.repeats / c.timestampsS.length : 1 }).filter(q => !(t.rateFrom !== 'file' && q.id === 'converted')) }; };
async function readBody(c: Clip, mediapipe: string, hit: { impactS: number; uncertainS: number } | null, say: Say): Promise<PoseFrame[]> {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision'), files = await FilesetResolver.forVisionTasks(mediapipe, true);
  // The library forgets its engine after starting once, so it is handed back each time: for the second look at a clip, and for the processor when the graphics chip fails.
  const make = async (delegate: 'GPU' | 'CPU') => { (globalThis as { ModuleFactory?: unknown }).ModuleFactory = (await import(/* @vite-ignore */ files.wasmLoaderPath)).default; return PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numPoses: 1 }); };
  const lm = await make('GPU').catch(() => make('CPU')), picks = planPose(c.timestampsS, hit ?? {}), wanted = new Set(picks), out: PoseFrame[] = [];
  const k = Math.min(1, 960 / Math.max(c.width, c.height)), cv = new OffscreenCanvas(Math.round(c.width * k), Math.round(c.height * k)), g = cv.getContext('2d')!; let i = 0, done = 0, ms = 0;
  try {
    for await (const s of c.frames(c.timestampsS[picks[0]], c.timestampsS[picks[picks.length - 1]] + 1e-4)) {
      while (i < c.timestampsS.length - 1 && c.timestampsS[i] < s.timestamp - 1e-6) i++;
      if (wanted.has(i)) { s.draw(g, 0, 0, cv.width, cv.height); const now = Math.round(s.timestamp * 1000); ms = Math.max(ms + 1, now); out.push(fromMediaPipe(c.timestampsS[i], lm.detectForVideo(cv, ms), c.width, c.height)); if (++done % 8 === 0) say('Following your body', done / picks.length); }
      s.close();
    }
  } finally { lm.close(); }
  return out;
}
const jobs = {
  async open(a: { file: Blob; rate?: Rate }, say: Say) {
    if (file !== a.file) scan = null; file = a.file; const next = await openClip(a.file, { ...a.rate, scan, onProgress: p => say('Reading every picture', p) }); clip?.dispose(); clip = next; scene = null; if (next.scan) scan = next.scan; return facts(next);
  },
  /** Looks in the video itself for how fast it was filmed. */
  async rate(_: null, say: Say) {
    if (!clip) return null; scan ??= await scanClip(clip, p => say('Looking for the real speed', p)); const w = scan.slowdown;
    return scan.fps && w.slowdown !== null ? { captureFps: scan.fps, rateFrom: 'video' as const, slower: w.slowdown } : null;
  },
  async frame(a: { i: number; width: number }) { const s = await clip!.frameAt(clip!.timestampsS[a.i]); if (!s) return null; const k = Math.min(1, a.width / clip!.width), c = new OffscreenCanvas(Math.round(clip!.width * k), Math.round(clip!.height * k)); s.draw(c.getContext('2d')!, 0, 0, c.width, c.height); s.close(); return c.transferToImageBitmap(); },
  async analyse(a: Options, say: Say): Promise<Shot> {
    const c = clip!, share = a.body ? 0.62 : 1; let bodyNote: string | null = null, from = share;
    const r = await analyseClip(c, { ...a, onProgress: (t, p) => { if (t !== 'Done') say(t, p * share); }, pose: a.body ? async hit => { try { const a0 = from, to = hit ? 1 : (share + 1) / 2, words = hit ? 'Following your body' : 'Looking for your swing'; from = to; say(words, a0); return await readBody(c, a.mediapipe, hit, (_, p) => say(words, a0 + (to - a0) * p)); } catch (e) { console.warn(e); bodyNote = 'Body tracking could not start in this browser.'; return []; } } : undefined });
    slowMotion = r.analysis.warnings.includes('slowed_unknown') || SLOW.test(r.analysis.metrics.downswingTime?.reason ?? ''); bodyHitS = r.analysis.events.find(e => e.name === 'impact')?.timeS;
    scene = buildScene(r, c.width, c.height); say('Done', 1);
    return { analysis: r.analysis, ball: r.ball, club: r.club, rest: r.rest, notes: r.notes, csv: framesCsv(r), json: JSON.stringify(r.analysis, null, 1), bodyNote };
  },
  async movie(_: null, say: Say) {
    const cut = movieCut({ times: clip!.timestampsS, fps: clip!.timing.captureFps, ballHitS: scene!.impactT, bodyHitS, slowedAlready: slowMotion });
    return exportMp4(clip!, scene!, { ...cut, onProgress: p => say('Drawing on your video', p) });
  },
};
export type Jobs = typeof jobs;
let line: Promise<void> = Promise.resolve(); // one job at a time: re-reading the video must finish before anything uses it
self.onmessage = (e: MessageEvent<{ id: number; job: keyof Jobs; args: never }>) => { line = line.then(() => work(e)); };
async function work(e: MessageEvent<{ id: number; job: keyof Jobs; args: never }>) {
  const { id, job, args } = e.data, say: Say = (text, share) => self.postMessage({ id, text, share });
  try { const ok = await jobs[job](args, say); self.postMessage({ id, ok }, ok instanceof ImageBitmap ? { transfer: [ok] } : undefined); } catch (x) { self.postMessage({ id, error: (x as Error)?.message ?? String(x) }); }
}
