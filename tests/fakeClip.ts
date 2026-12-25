// A stand-in for an opened video, so the whole chain can run without a browser. Pictures come from `grey`, whole or cut out.
import { analyseTiming } from '../engine/decode/timing';
import type { Clip } from '../engine/decode/clip';
type Ctx = { w: number; h: number; px: Uint8ClampedArray };
class Canvas { c: Ctx; constructor(public width: number, public height: number) { this.c = { w: width, h: height, px: new Uint8ClampedArray(4 * width * height) }; } getContext() { const c = this.c; return { c, imageSmoothingQuality: 'low', getImageData: () => ({ data: c.px }) }; } }
(globalThis as unknown as { OffscreenCanvas: unknown }).OffscreenCanvas ??= Canvas;
export interface Pictures { times: number[]; width: number; height: number; grey: (i: number, b: { x: number; y: number; w: number; h: number }) => Float32Array | Uint8Array; rateFrom?: 'file' | 'stated' }
export function fakeClip(p: Pictures): Clip {
  const sample = (i: number) => ({ timestamp: p.times[i], close() {}, draw(g: { c: Ctx }, ...a: number[]) {
    const [sx, sy, sw, sh, , , dw, dh] = a.length === 4 ? [0, 0, p.width, p.height, ...a] : a, src = p.grey(i, { x: sx, y: sy, w: sw, h: sh }), { px, w } = g.c, kx = sw / dw, ky = sh / dh; // each new pixel is the average of the old ones under it
    for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) { let s = 0, n = 0; for (let b = Math.floor(y * ky); b < Math.max(Math.floor(y * ky) + 1, Math.floor((y + 1) * ky)); b++) for (let c = Math.floor(x * kx); c < Math.max(Math.floor(x * kx) + 1, Math.floor((x + 1) * kx)); c++) { s += src[b * sw + c]; n++; } const o = 4 * (y * w + x); px[o] = px[o + 1] = px[o + 2] = s / n; px[o + 3] = 255; }
  } });
  const timing = analyseTiming(p.times, p.rateFrom === 'stated' ? { captureFps: Math.round(1 / (p.times[1] - p.times[0])), rateFrom: 'stated' } : {});
  return { container: 'mov', codec: 'hevc', codecString: '', width: p.width, height: p.height, rotation: 0, hdr: false, canDecode: true, hasAudio: false, timestampsS: p.times, fileTimesS: p.times, keyFrames: 1, timing, track: null, slowed: null, scan: null, dispose() {},
    frames: async function* (a = -Infinity, b = Infinity) { for (let i = 0; i < p.times.length; i++) if (p.times[i] >= a - 1e-6 && p.times[i] < b) yield sample(i); }, frameAt: async (t: number) => sample(Math.max(0, p.times.findLastIndex(x => x <= t + 1e-6))) } as unknown as Clip;
}
