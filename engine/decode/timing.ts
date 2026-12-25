// Works out the true frame rate from each frame's own timestamp. Never assumes frame / 240.
export type Verdict = 'high_speed' | 'swing_only' | 'flattened';
/** Where the true rate came from: the file's own times, a person's answer, or a full-speed copy of the swing in the same video. Only 'file' may be shown as measured. */
export type RateFrom = 'file' | 'stated' | 'video';
export interface Timing {
  frameCount: number; durationS: number; medianFps: number; averageFps: number; captureFps: number; timeScale: number;
  variable: boolean; duplicates: number; verdict: Verdict; ballSpeedPossible: boolean; longestGapMs: number;
  rateFrom: RateFrom; /** why ball speed is refused although a rate was given */ refused?: string;
  dropped: { afterFrame: number; timeS: number; missing: number }[]; segments: { startS: number; endS: number; fps: number; frames: number }[];
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export function analyseTiming(timestampsS: number[], o: { captureFps?: number; rateFrom?: RateFrom } = {}): Timing {
  if (timestampsS.length < 2) throw new Error('Timing needs at least 2 frames');
  const t = [...timestampsS].sort((a, b) => a - b), all = t.slice(1).map((x, i) => x - t[i]), gaps = all.filter(g => g > 1e-6);
  const med = median(gaps), medianFps = 1 / med;
  // A segment is a run of frames at one steady rate. Isolated long gaps are drops, not a new rate.
  const segments: Timing['segments'] = [], dropped: Timing['dropped'] = [];
  const same = (a: number, b: number) => Math.abs(a / b - 1) < 0.25;
  let i = 0;
  while (i < all.length) {
    let j = i, sum = 0; const g0 = median(all.slice(i, i + 5));
    while (j < all.length) {
      if (all[j] < 1e-6 || same(all[j], g0)) { sum += all[j]; j++; continue; }
      if (j + 1 < all.length && same(all[j + 1], g0) || j + 1 === all.length) {
        const missing = Math.round(all[j] / g0) - 1;
        if (missing >= 1) dropped.push({ afterFrame: j, timeS: t[j], missing });
        sum += all[j]; j++; continue;
      }
      break;
    }
    if (j === i) j++;
    segments.push({ startS: t[i], endS: t[j], fps: 1 / g0, frames: j - i });
    i = j;
  }
  const captureFps = o.captureFps ?? medianFps;
  return {
    frameCount: t.length, durationS: t[t.length - 1] - t[0], medianFps, averageFps: (t.length - 1) / (t[t.length - 1] - t[0]),
    captureFps, timeScale: medianFps / captureFps, variable: segments.length > 1, duplicates: all.length - gaps.length,
    verdict: captureFps >= 115 ? 'high_speed' : captureFps >= 50 ? 'swing_only' : 'flattened',
    ballSpeedPossible: captureFps >= 115, longestGapMs: 1000 * Math.max(...all), dropped, segments,
    rateFrom: o.captureFps ? o.rateFrom ?? 'stated' : 'file',
  };
}
