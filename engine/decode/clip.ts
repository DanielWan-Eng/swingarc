// Opens a video on the device and reads what is really in it. Nothing is uploaded.
import { ALL_FORMATS, BlobSource, EncodedPacketSink, Input, VideoSampleSink, type InputVideoTrack, type VideoSample } from 'mediabunny';
import { applyRate, dropRepeats, looksSlowed, readScan, type Scan, type Slowed } from './slowed';
import { analyseTiming, type RateFrom, type Timing } from './timing';
import { unroundTimes } from './unround';
export interface Clip {
  container: string; codec: string | null; codecString: string | null; width: number; height: number; rotation: number; hdr: boolean; canDecode: boolean;
  hasAudio: boolean; /** true time of each picture; everything below (frames, frameAt, sample.timestamp) uses this clock */ timestampsS: number[]; /** the same pictures' times in the file */ fileTimesS: number[]; keyFrames: number; timing: Timing; track: InputVideoTrack; /** set when a rate was given and used */ slowed: Slowed | null; scan: Scan | null;
  frames: (startS?: number, endS?: number) => AsyncGenerator<VideoSample, void, unknown>; frameAt: (tS: number) => Promise<VideoSample | null>; dispose: () => void;
}
const SCAN_W = 160, SMALL_W = 64, SEARCH_MAX = 4000, REPEATS_MAX = 1800; // a longer clip is not searched for repeats unasked, it would keep people waiting
/** One pass over the whole file: how much each frame changed, and small grey pictures for finding a full-speed copy of the swing. */
export async function scanClip(clip: Clip, onProgress?: (p: number) => void): Promise<Scan> {
  const size = (w: number) => [w, Math.max(2, Math.round(w * clip.height / clip.width))] as const, canvas = (w: number, h: number) => { const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; return g; };
  const [w, h] = size(SCAN_W), [sw, sh] = size(SMALL_W), big = canvas(w, h), tiny = canvas(sw, sh), n = clip.fileTimesS.length, times: number[] = [], diff: number[] = [], small: Float32Array[] = [];
  const grey = (g: OffscreenCanvasRenderingContext2D, a: number, b: number) => { const px = g.getImageData(0, 0, a, b).data, o = new Float32Array(a * b); for (let i = 0; i < o.length; i++) o[i] = 0.3 * px[4 * i] + 0.59 * px[4 * i + 1] + 0.11 * px[4 * i + 2]; return o; };
  let last: Float32Array | null = null;
  for await (const s of clip.frames()) {
    if (s.timestamp < 0) { s.close(); continue; }
    s.draw(big, 0, 0, w, h); times.push(s.timestamp); s.close(); const g = grey(big, w, h); let d = 0; if (last) for (let i = 0; i < g.length; i++) d += Math.abs(g[i] - last[i]);
    diff.push(d / g.length); last = g; if (n <= SEARCH_MAX) { tiny.drawImage(big.canvas, 0, 0, sw, sh); small.push(grey(tiny, sw, sh)); }
    if (times.length % 30 === 0) { onProgress?.(times.length / n); await new Promise(r => setTimeout(r)); }
  }
  return readScan(times, diff, small);
}
/** captureFps: the rate the swing was really filmed at, when a person knows it. Pass an earlier `scan` of the same file to skip reading it again. */
export async function openClip(file: Blob, o: { captureFps?: number; rateFrom?: Exclude<RateFrom, 'file'>; scan?: Scan | null; onProgress?: (p: number) => void } = {}): Promise<Clip> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  if (!file.size) throw new Error('This file is empty. If it is kept in iCloud, open it in Photos once so it downloads, then choose it again.');
  const track = await input.getPrimaryVideoTrack().catch(() => null);
  if (!track) { input.dispose(); throw new Error('No video that can be read was found in this file. Choose an MP4, MOV or WebM.'); }
  const timestampsS: number[] = []; let keyFrames = 0;
  for await (const p of new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true })) {
    if (p.timestamp < 0) continue; // cut from the clip by an edit, never shown
    timestampsS.push(p.timestamp); if (p.type === 'key') keyFrames++;
  }
  timestampsS.sort((a, b) => a - b);
  const sink = new VideoSampleSink(track);
  const clip: Clip = {
    container: (await input.getFormat()).name, codec: await track.getCodec(), codecString: await track.getCodecParameterString(),
    width: await track.getDisplayWidth(), height: await track.getDisplayHeight(), rotation: await track.getRotation(),
    hdr: await track.hasHighDynamicRange(), canDecode: await track.canDecode(), hasAudio: !!(await input.getPrimaryAudioTrack()),
    timestampsS, fileTimesS: timestampsS, keyFrames, timing: analyseTiming(timestampsS), track, slowed: null, scan: o.scan ?? null,
    frames: (a, b) => sink.samples(a, b), frameAt: t => sink.getSample(t), dispose: () => input.dispose(),
  };
  /** The same pictures on a better clock: T[i] is the true time of the picture the file puts at F[i]. */
  const onClock = (T: number[], F: number[], gapS: number): Pick<Clip, 'frames' | 'frameAt' | 'timestampsS' | 'fileTimesS'> => {
    const set = (s: VideoSample, i: number) => { s.setTimestamp(T[i]); s.setDuration(gapS); return s; };
    return {
      timestampsS: T, fileTimesS: F,
      frames: async function* (a = -Infinity, b = Infinity) {
        let i = T.findIndex(t => t >= a - 1e-6), e = T.length; while (e > 0 && T[e - 1] >= b) e--; if (i < 0 || i >= e) return;
        for await (const s of sink.samples(F[i], F[e - 1] + 1e-4)) { while (i < e && F[i] < s.timestamp - 1e-4) i++; if (i < e && Math.abs(s.timestamp - F[i]) < 1e-4) yield set(s, i++); else s.close(); }
      },
      frameAt: async t => { let i = -1; while (i + 1 < T.length && T[i + 1] <= t + 1e-6) i++; const s = i < 0 ? null : await sink.getSample(F[i] + 1e-6); return s && set(s, i); },
    };
  };
  if (!o.captureFps && looksSlowed(clip.timing) && timestampsS.length <= REPEATS_MAX && clip.canDecode) { const r = dropRepeats(clip.scan ??= await scanClip(clip, o.onProgress)); if (r) return { ...clip, timing: r.timing, slowed: r.slowed, ...onClock(r.timesS, r.fileTimesS, 1 / r.timing.medianFps) }; }
  if (!o.captureFps) { const u = unroundTimes(timestampsS); if (!u.changed) return clip; const timing = analyseTiming(u.timesS); return { ...clip, timing, ...onClock(u.timesS, timestampsS, 1 / timing.medianFps) }; }
  const scan = clip.scan ??= await scanClip(clip, o.onProgress), r = applyRate(scan, o.captureFps, o.rateFrom ?? 'stated');
  if (!r.slowed) return { ...clip, timing: r.timing };
  return { ...clip, timing: r.timing, slowed: r.slowed, ...onClock(r.timesS, r.fileTimesS, 1 / o.captureFps) }; // kept pictures only, each with its true time
}
