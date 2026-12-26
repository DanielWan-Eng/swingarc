// Body analysis: raw pose landmarks in, clean joints, hands(t), swing events, measures with ranges, and likely faults out.
import type { Metric } from '../analysis';
import type { Readout } from '../metrics/readout';
import { bodyScale, cleanPose, usable, type CleanPose } from './clean';
import { findEvents, type BodyEvent, type ClubPoint, type EventName, type Found } from './events';
import { findFaults, type BodyFault, type FaultCheck } from './faults';
import { handsTrack, type Hands } from './hands';
import { facing, JOINTS, type Hand, type PoseFrame, type View } from './landmarks';
import { measureBody } from './measures';
import { findSway, takeOut } from './sway';
export { fromMediaPipe, type PoseFrame } from './landmarks';
export { handsPeak, planPose, wristsSeen } from './plan';
export type { BodyEvent, BodyFault, FaultCheck, Hands, Hand, View };
export interface BodyOptions {
  view: View; handedness: Hand; width: number; height: number; times?: number[]; // times = every picture of the clip, so the output lines up with the other tracks
  impact?: { timeS: number; sdS: number }; club?: ClubPoint[]; readout?: Readout & { width: number; height: number };
  scale?: { metresPerPixel: number; cameraDistanceM: number }; golferHeightM?: number; // scale at the ball, as analyseClip has it
  /** slow motion by an unknown amount: ratios still hold, times and speeds do not */ clockUnknown?: string; clock?: string; // set when the true frame rate is not in the file, for example 'filmed at 240 fps, as you said'
}
export interface BodyResult { events: BodyEvent[]; missing: Partial<Record<EventName, string>>; metrics: Record<string, Metric>; faults: BodyFault[]; checks: FaultCheck[]; hands: Hands; pose: CleanPose; warnings: string[]; notes: string[] }
/** Scale at the golfer, not at the ball: seen from the front the golfer stands about 0.72 m behind the ball and so looks smaller. */
export function scaleAtBody(view: View, s: { metresPerPixel: number; cameraDistanceM: number }) { const [off, sd] = view === 'face_on' ? [0.72, 0.15] : [-0.05, 0.15], d = s.cameraDistanceM + off; return { metresPerPixel: s.metresPerPixel * d / s.cameraDistanceM, sdFrac: Math.hypot(sd / d, 0.012), distanceM: d }; }
export function analyseBody(given: PoseFrame[], options: BodyOptions): BodyResult {
  const frames = usable(given), I = options.impact, C = options.scale, o: BodyOptions = { ...options, impact: I && isFinite(I.timeS) && I.sdS >= 0 ? I : undefined, scale: C && C.metresPerPixel > 0 && isFinite(C.metresPerPixel) && C.cameraDistanceM > 0 ? C : undefined };
  const warnings: string[] = [], notes: string[] = [], tall = () => { const h = frames.filter(f => f.image).slice(0, 40).map(f => { const p = f.image!; return Math.max(p[29].y, p[30].y) - (p[7].y + p[8].y) / 2; }).sort((a, b) => a - b); return h.length ? h[h.length >> 1] : null; };
  let scale = o.scale ? scaleAtBody(o.view, o.scale) : null; if (!scale && o.golferHeightM) { const h = tall(); if (h) scale = { metresPerPixel: 0.87 * o.golferHeightM / h, sdFrac: 0.05, distanceM: null as unknown as number }; } // ears to heels when bent over the ball is about 87% of standing height
  const look = (f: PoseFrame[], club = o.club) => { const pose = cleanPose(f, o.handedness, { times: o.times, pxPerM: scale ? 1 / scale.metresPerPixel : undefined, readout: o.readout }), hands = handsTrack(pose); return { frames: f, pose, hands, found: findEvents(pose, hands, { ...o, club }) }; }, seen = look(frames), { pose, hands } = seen, sgn = facing(o.handedness);
  // A phone held in the hand: when both feet slide together the picture moved, so the swing is measured again with that taken out. The joints and hands handed back stay where they are in the video.
  const hit0 = seen.found.events.impact?.timeS, T = frames.filter(f => f.image).map(f => f.t), sway = hit0 === undefined ? null : findSway(pose, T[0], hit0, T[T.length - 1]), held = sway && sway.rmsM > 0.0045 && sway.rmsM > 1.6 * sway.leftM ? sway : null;
  const still = held ? look(takeOut(frames, held), o.club?.map(p => { const d = held.at(p.t); return p.x === null || p.y === null ? p : { t: p.t, x: p.x - d.x, y: p.y - d.y }; })) : seen, found: Found = still.found;
  if (held) { const sure = held.rmsM > 0.012 || held.rmsM > 0.008 && held.rmsM > 2.2 * held.leftM; if (sure) warnings.push('phone_moved'); notes.push(`${sure ? 'the phone moved while filming' : 'the phone may have moved slightly'}: both feet slid together by about ${(100 * held.rmsM).toFixed(1)} cm. Taken out, with wider ranges${sure ? '. A tripod gives better figures' : ''}`); }
  if (scale && frames.some(f => f.image)) { const torso = 0.46 * bodyScale(frames) * scale.metresPerPixel; // a child bent over the ball really is this short, so only what no golfer can be is refused
    if (torso >= 0.2 && torso < 0.3 && !o.golferHeightM) { warnings.push('body_looks_small'); notes.push(`hips to shoulders come out as ${(100 * torso).toFixed(0)} cm: right for a child, but for an adult the scale is wrong. Enter the golfer's height to check it`); }
    const h = o.scale && o.golferHeightM ? tall() : null, off = h ? h * scale.metresPerPixel / (0.87 * o.golferHeightM!) : 1; if (off < 0.75 || off > 1.33) { warnings.push('body_scale_wrong'); notes.push(`the ball makes the golfer ${(off * o.golferHeightM!).toFixed(2)} m tall, not ${o.golferHeightM!.toFixed(2)} m, so lengths are withheld`); scale = null; }
    else if (torso < 0.2 || torso > 0.72) { warnings.push('body_scale_wrong'); notes.push(`hips to shoulders come out as ${(100 * torso).toFixed(0)} cm, so the scale is wrong and lengths are withheld`); scale = null; } }
  const { metrics, draws } = measureBody({ pose: still.pose, hands: still.hands, found, frames: still.frames, view: o.view, width: o.width, scale, clock: o.clock, clockUnknown: o.clockUnknown, swayM: held?.leftM }), { faults, checks } = findFaults({ metrics, draws }, found);
  // Sanity checks on what the user told us.
  if (found.still) { const at = (j: 'leadShoulder' | 'trailShoulder' | 'leadHip' | 'trailHip' | 'leadAnkle' | 'trailAnkle') => { const s = pose.seen[j].filter(p => p.t >= found.still!.from && p.t <= found.still!.to); return s.length ? s.reduce((a, p) => a + p.x, 0) / s.length : NaN; }, w = Math.abs(at('leadShoulder') - at('trailShoulder')) / pose.pxPerM, st = Math.abs(at('leadAnkle') - at('trailAnkle')) / pose.pxPerM; if (o.view === 'face_on' ? w < 0.19 && st < 0.25 : w > 0.19 && st > 0.25) warnings.push('wrong_view'); }
  if (found.events.impact && found.peakMps && !warnings.includes('wrong_view')) { // a right-hander's hands cross the picture left to right through impact, face on; behind the golfer, the toes point at the ball
    const hit = found.events.impact.timeS, v = o.view === 'face_on' ? hands.at(hit - 0.02)?.vx : pose.seen.trailToe.length && pose.seen.trailHeel.length ? pose.seen.trailToe.reduce((a, p) => a + p.x, 0) / pose.seen.trailToe.length - pose.seen.trailHeel.reduce((a, p) => a + p.x, 0) / pose.seen.trailHeel.length : undefined; if (v !== undefined && v * sgn < 0) warnings.push('wrong_handedness'); }
  if (found.several) warnings.push('several_swings'); if (pose.missing > 0.2 * frames.length) warnings.push('body_often_lost');
  if (pose.repaired) notes.push(`body: left and right put back in ${pose.repaired} joint positions`);
  return { events: Object.values(found.events).sort((a, b) => a.timeS - b.timeS), missing: found.missing, metrics, faults, checks, hands, pose, warnings, notes };
}
/** Body columns for frames.csv (spec section 9): x, y, confidence for every joint and the grip, with detected or filled. */
export function bodyCsv(r: Pick<BodyResult, 'pose' | 'hands'>) {
  const f = (v: number) => v.toFixed(2), conf = (sdM: number) => Math.max(0, Math.min(1, 1 - sdM / 0.06)).toFixed(2), cell = (p: { x: number; y: number; sd: number; source: string } | null | undefined, extra: number) => p ? [f(p.x), f(p.y), conf(Math.hypot(p.sd / r.pose.pxPerM, extra)), p.source] : ['', '', '', ''], head = (n: string) => ['x', 'y', 'confidence', 'source'].map(q => `${n}_${q}`);
  return { header: [...JOINTS.flatMap(head), ...head('grip')], rows: r.pose.times.map((_, i) => [...JOINTS.flatMap(j => cell(r.pose.joints[j][i], 0.015)), ...cell(r.hands.points[i], 0)]) };
}
