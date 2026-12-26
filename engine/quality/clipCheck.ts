import type { Timing } from '../decode/timing';
export interface ClipFacts { timing: Timing; codec: string | null; width: number; height: number; /** how often the file shows each picture */ shown?: number; /** how many pictures the file has */ pictures?: number }
export interface Complaint { id: string; level: 'stop' | 'warn'; title: string; fix: string }
const ORIGINAL = 'In the photo picker, tap Options and choose Current (not Most Compatible). Or in Photos use Share, Save to Files, then pick it from Files.';
export function checkClip({ timing: t, codec, width, height, shown = 1, pictures = 0 }: ClipFacts): Complaint[] {
  const out: Complaint[] = [], fps = Math.round(t.captureFps);
  const doubled = shown > 1.05 && t.rateFrom === 'file';
  if (doubled && fps < 20) out.push({ id: 'slowed_unknown', level: 'warn', title: 'This is slow motion, but the file does not say how slow.', fix: 'Tap Other below and enter the rate it was filmed at. TV and web clips are usually 30. Without it, times are left out.' });
  else if (doubled) out.push({ id: 'repeated', level: 'warn', title: `This file only has ${fps} different pictures a second.`, fix: `The rest are repeats, as in most TV and web copies. The clubhead is a blur at that rate, so expect body data but not ball speed. ${fps < 115 ? 'Your own Slo-mo at 1080p, 240 fps works far better.' : ''}`.trim() });
  else if (t.verdict === 'flattened' && t.rateFrom === 'file') out.push({ id: 'flattened', level: 'warn', title: `This file plays ${fps} frames per second.`, fix: `If it already looks slowed down, say how fast it was filmed and speeds will work. If it plays at normal speed, the slow motion was lost on the way here. ${ORIGINAL}` });
  else if (!t.ballSpeedPossible) out.push({ id: 'no_ball_speed', level: 'warn', title: `Filmed at ${fps} fps. Ball speed needs 120 or more.`, fix: 'Film in Slo-mo at 1080p, 240 fps. Swing data still works.' });
  if (Math.max(width, height) < 1900) out.push({ id: 'low_resolution', level: 'warn', title: `Only ${width} × ${height}. The ball will be too small to measure well.`, fix: 'Settings, Camera, Record Slo-mo, 1080p at 240 fps.' });
  if (pictures * width * height > 8e9) out.push({ id: 'long_video', level: 'warn', title: 'This is a lot of video, so it will take several minutes.', fix: 'Trim it to a few seconds around one swing: in Photos, tap Edit and drag the ends of the strip. Every picture is looked at, so a short clip is much faster.' }); // about 16 s at 1080p and 240 a second
  if (height > width) out.push({ id: 'portrait', level: 'warn', title: 'Filmed upright. Club speed can read up to 15% wrong, and ball speed up to 25%.', fix: 'Turn the phone sideways. The camera records its picture as a sweep, and upright that sweep runs along the ball. More of the flight is in view too.' });
  // iPhones always record 1080p 240 fps as HEVC, so H.264 at this rate means it was re-encoded on the way.
  if (codec === 'avc' && t.rateFrom === 'file' && t.captureFps > 200 && Math.max(width, height) >= 1900) out.push({ id: 'converted', level: 'warn', title: 'The frames are all here, but the phone re-compressed the video.', fix: ORIGINAL });
  const lost = t.dropped.reduce((s, d) => s + d.missing, 0);
  if (lost) out.push({ id: 'dropped_frames', level: 'warn', title: `${lost} frame${lost > 1 ? 's are' : ' is'} missing.`, fix: 'Speeds stay right because every frame has its own time, but close other apps before filming.' });
  return out;
}
/** Spec section 6 time budget: quick scan at 12 a second, every frame for 0.35 s around the downswing, every fourth for the rest of a 1.5 s swing.
 *  Reading pixels costs more than decoding, so it is counted for the frames the ball and club trackers need. */
export function estimateAnalysis(i: { decodeMsPerFrame: number; pixelMsPerFrame: number; poseMsPerRun: number; startupS: number; fps: number; clipS: number }) {
  const poseRuns = Math.round(12 * i.clipS) + Math.round(0.35 * i.fps) + Math.round((1.15 * i.fps) / 4);
  const totalS = (i.decodeMsPerFrame * i.fps * i.clipS + i.pixelMsPerFrame * 1.5 * i.fps + i.poseMsPerRun * poseRuns) / 1000 + i.startupS;
  return { poseRuns, totalS, withinBudget: totalS <= 30 };
}
