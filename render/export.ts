// Writes the same video in slow motion with the graphics burned in (spec 8.4).
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny';
import type { Clip } from '../engine/decode/clip';
import { drawOverlay, type Scene } from './overlay';
export async function exportMp4(clip: Clip, scene: Scene, o: { slow?: number; holdS?: number; fromS?: number; toS?: number; codec?: 'avc' | 'hevc'; onProgress?: (p: number) => void } = {}): Promise<Blob> {
  const { slow = 8, holdS = 2, codec = 'avc' } = o, T = clip.timestampsS, a = o.fromS ?? T[0], b = o.toS ?? T[T.length - 1], W = clip.width - clip.width % 2, H = clip.height - clip.height % 2;
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d')!, target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const src = new CanvasSource(c, { codec, bitrate: Math.round(W * H * 30 * 0.32), keyFrameInterval: 1 }); out.addVideoTrack(src); await out.start();
  let n = 0, t0 = 0, end = 0;
  for await (const s of clip.frames(a, b + 1e-4)) {
    const t = s.timestamp; if (!n) t0 = t; s.draw(g, 0, 0, W, H); s.close(); drawOverlay(g, scene, t); // each frame is drawn with its own time
    const d = clip.timing.medianFps ? 1 / clip.timing.medianFps : 1 / 240; await src.add((t - t0) * slow, d * slow); end = (t - t0 + d) * slow; if (++n % 20 === 0) o.onProgress?.((t - a) / (b - a));
  }
  for (let i = 0; i < holdS * 30; i++) await src.add(end + i / 30, 1 / 30); // hold the last picture so the numbers can be read
  await out.finalize(); return new Blob([target.buffer!], { type: 'video/mp4' });
}
