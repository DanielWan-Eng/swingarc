// Whole chain for one face-on clip: real frame times, ball size, ball path, clubhead path, speeds, flight.
import { looksSlowed } from './decode/slowed';
import { focalFrom, lensView, type Lens } from './calibrate/camera';
import { betweenTaps, ClubFollower, type Tap } from './club/follow';
import { trackClub, type ClubTrack } from './club/auto';
import { buildClubPath, withoutBall, withoutHands, type PathPoint } from './club/path';
import type { Clip } from './decode/clip';
import { buildAnalysis } from './analysis';
import { BALL_DIAMETER_M } from './flight/fly';
import { findLaunch } from './launch/findLaunch';
import { launchFromRest, settle, type Cut } from './launch/fromRest';
import { measureLaunch, type LaunchResult } from './launch/measureLaunch';
import { hitFromMarks, likelyHits } from './launch/whereHit';
import type { LaunchFit } from './metrics/ballLaunch';
import { analyseBody, bodyCsv, handsPeak, wristsSeen, type BodyResult, type PoseFrame } from './body';
import { measureShot3D, type Seen } from './calibrate/speed3d';
import { readoutFor } from './metrics/readout';
import type { Weather } from './spin/air';
import { CLUBS, type Club } from './quality/clubs';
export type { PoseFrame, Tap };
export interface ClipResult { analysis: ReturnType<typeof buildAnalysis>; fit: LaunchFit | null; club: PathPoint[]; ball: { t: number; x: number; y: number }[]; rest: { x: number; y: number; d: number } | null; times: number[]; notes: string[]; body: BodyResult | null }

/** Roughly when the club comes back to where it started: away past half of its reach, then nearest again. */
export function roughHit(times: number[], guess: (t: number) => { x: number; y: number } | null, start: { x: number; y: number }): number | null {
  const d = times.map(t => { const p = guess(t); return p ? Math.hypot(p.x - start.x, p.y - start.y) : null; }), max = Math.max(...d.map(x => x ?? 0)); let away = false, best = Infinity, at: number | null = null;
  for (let i = 0; i < d.length; i++) { const x = d[i]; if (x === null) continue; if (!away) { away = x > 0.5 * max; continue; } if (x < best) { best = x; at = times[i]; } else if (best < 0.25 * max && x > best + 0.25 * max) break; }
  return best < 0.35 * max ? at : null;
}
interface Box { x: number; y: number; w: number; h: number }
const clampBox = (b: Box, W: number, H: number): Box => { const x = Math.max(0, Math.floor(b.x)), y = Math.max(0, Math.floor(b.y)); return { x, y, w: Math.min(W, Math.ceil(b.x + b.w)) - x, h: Math.min(H, Math.ceil(b.y + b.h)) - y }; };
function grey(c: OffscreenCanvasRenderingContext2D, w: number, h: number) { const px = c.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); for (let n = 0; n < g.length; n++) g[n] = 0.3 * px[4 * n] + 0.59 * px[4 * n + 1] + 0.11 * px[4 * n + 2]; return g; }
/** Grey copies of one part of the pictures from..to, z times their size. */
const MOST_BYTES = 420e6; // small pictures kept at once for the club finder
const bytes = (g: OffscreenCanvasRenderingContext2D, w: number, h: number) => { const d = g.getImageData(0, 0, w, h).data, o = new Uint8Array(w * h); for (let k = 0, p = 0; k < o.length; k++, p += 4) o[k] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2] + 0.5; return o; };
async function cut(clip: Clip, times: number[], from: number, to: number, b: Box, z: number) {
  const w = Math.round(b.w * z), h = Math.round(b.h * z), c = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!, out: Float32Array[] = []; c.imageSmoothingQuality = 'high';
  for await (const s of clip.frames(times[from], times[to] + 1e-4)) { if (out.length <= to - from) { s.draw(c, b.x, b.y, b.w, b.h, 0, 0, w, h); out.push(grey(c, w, h)); } s.close(); } return out;
}
export async function analyseClip(clip: Clip, o: { club: Club; taps?: Tap[]; handedness?: 'right' | 'left'; /** which zoom it was filmed with; leave it out when nobody said */ view?: 'face_on' | 'down_the_line'; lens?: Lens; /** the phone's own level, when it was read off */ rollSdDeg?: number; readoutS?: number; spinRpm?: number; /** the body in as many pictures as were looked at, or a way to look once the hit is known */ pose?: PoseFrame[] | ((hit: { impactS: number; uncertainS: number } | null) => Promise<PoseFrame[]>); golferHeightM?: number; weather?: Weather; windTail?: number; onProgress?: (s: string, p: number) => void }): Promise<ClipResult> {
  const { width: W, height: H, timestampsS: times, timing } = clip, say = o.onProgress ?? (() => {}), notes: string[] = [...clip.slowed?.notes ?? []], reasons: Record<string, string> = {}, warnings: string[] = [];
  const readout = readoutFor({ rotation: clip.rotation, width: W, height: H, seconds: o.readoutS }); // club and ball must share it, since it shifts the impact time
  const [w, h] = [Math.min(W, Math.round(W * 640 / Math.max(W, H))), Math.min(H, Math.round(H * 640 / Math.max(W, H)))], k = W / w, small = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  small.imageSmoothingQuality = 'high';
  const taps = o.taps ?? [], guess = taps.length >= 4 ? betweenTaps(taps) : null, follower = guess ? new ClubFollower(w, h, times, taps.map(p => ({ t: p.t, x: p.x / k, y: p.y / k }))) : null;
  const hit = guess ? hitFromMarks(times, guess) ?? roughHit(times, guess, taps[0]) : null; 
  // The club finder needs the whole swing at about 1000 pixels across. Held as bytes, and only as much of the clip as a phone has room for.
  const kk = Math.max(1, Math.round(Math.max(W, H) / 1000)), cw = Math.floor(W / kk), ch = Math.floor(H / kk), mid = new OffscreenCanvas(cw, ch).getContext('2d', { willReadFrequently: true })!, room = Math.floor(MOST_BYTES / (1.25 * cw * ch)); mid.imageSmoothingQuality = kk > 2 ? 'high' : 'low'; // halving with the quick setting already averages each 2 x 2, and is much faster
  let i = 0, before: Float32Array | Uint8Array | null = null, held: { t: number; gray: Uint8Array }[] = []; const change: number[] = [], whole = times.length <= room, hold = (s: { draw: (c: OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void }, t: number) => { s.draw(mid, 0, 0, cw, ch); held.push({ t, gray: bytes(mid, cw, ch) }); };
  for await (const s of clip.frames()) {
    const kept = whole && i < times.length; if (kept) hold(s, times[i]); const one = kept && !follower; if (!one) s.draw(small, 0, 0, w, h); s.close(); // one shrunken copy does for both, unless there are marks to follow
    const g = one ? held[held.length - 1].gray : grey(small, w, h); let d = 0; if (before) for (let n = 0; n < g.length; n += 3) d += +(Math.abs(g[n] - before[n]) > 25); // big changes only, so flickering lamps do not count
    change.push(d); before = g; if (follower) follower.push(i, g as Float32Array);
    if (++i % 40 === 0) say(`Finding ball and club: ${i} of ${times.length}`, 0.6 * i / times.length);
  }
  if (!whole) { // a long clip: only the seconds around the hit
    const at = times[Math.max(0, hit !== null ? times.findIndex(t => t >= hit - 1e-9) : likelyHits(change, timing.captureFps)[0] ?? 0)], back = 0.72 * room / timing.captureFps; let q = times.findIndex(t => t >= at - back);
    for await (const s of clip.frames(times[q], at + 0.4 * back)) { if (held.length < room && q < times.length) hold(s, times[q++]); s.close(); }
  }
  say('Following the clubhead', 0.62); const club3 = { x: (x: number) => (x + 0.5) * kk - 0.5 }, down = (x: number) => (x + 0.5) / kk - 0.5;
  const follow = (known?: { ball: { x: number; y: number; d: number }; impactS: number }): ClubTrack => trackClub(held, cw, ch, { ...(known && { ball: { x: down(known.ball.x), y: down(known.ball.y), d: known.ball.d / kk }, impactS: known.impactS }), ...(taps.length && { marks: taps.map(p => ({ t: p.t, x: down(p.x), y: down(p.y) })) }) });
  let track = follow(); const seenBall = track.ball && track.impactFrame !== null ? { x: club3.x(track.ball.x), y: club3.x(track.ball.y), at: times.indexOf(held[track.impactFrame].t) } : null;
  let fit: LaunchFit | null = null, rest: ClipResult['rest'] = null, ball: ClipResult['ball'] = [], calibration: Parameters<typeof buildAnalysis>[0]['calibration'] = null;
  const lostClock = clip.slowed?.unknown && timing.rateFrom === 'file' ? 'this is slow motion and nobody said how slow. Enter the rate it was filmed at' : null; if (lostClock) warnings.push('slowed_unknown');
  const view = o.view ?? 'face_on', behind = view === 'down_the_line';
  if (behind) reasons.ballSpeed = reasons.launchAngle = 'filmed from behind the golfer, the ball flies away from the phone and its speed cannot be seen. Film from the side';
  else if (!timing.ballSpeedPossible) reasons.ballSpeed = reasons.launchAngle = timing.refused ?? `filmed at ${Math.round(timing.captureFps)} fps, ball speed needs 120 or more`;
  else {
    say('Finding the ball', 0.7); const focalPx = focalFrom(lensView(o.lens ?? 'main').hfovDeg, W, H), all: Box = clampBox({ x: 0, y: 0.25 * H, w: W, h: H }, W, H); // the ball lies on the ground, never at the top
    const fast = () => likelyHits(change, timing.captureFps).slice(0, 2).flatMap(h => [h, h + 28, h - 28]).filter(h => h > 4 && h < times.length - 4), near = [...(seenBall ? [seenBall.at] : []), ...(hit !== null ? [times.findIndex(t => t >= hit - 1e-9)] : [])]; if (!near.length) near.push(...fast()); let r: LaunchResult | null = null; // the club is fast for a while either side of the hit
    // First way: the club finder already knows where the ball sat and when it left.
    const piece = async (from: number, to: number, b: Box): Promise<Cut> => ({ frames: await cut(clip, times, Math.max(0, from), Math.min(times.length - 1, to), b, 1), times: times.slice(Math.max(0, from), Math.min(times.length - 1, to) + 1), W: b.w, H: b.h, x0: b.x, y0: b.y });
    let first: LaunchResult | null = null;
    if (seenBall && track.ball) {
      const d = track.ball.d * kk, { x, y, at } = seenBall, m = Math.max(40, 4 * d), box = clampBox({ x: x - m, y: y - m, w: 2 * m, h: 2 * m }, W, H), before = await piece(at - 44, at - 2, box), after = await piece(at + 6, at + 14, box), pad = Math.max(200, 9 * d);
      for (const dir of (o.handedness ?? 'right') === 'right' ? [1, -1] : [-1, 1]) {
        const l = dir > 0 ? x - pad : 0, r = dir > 0 ? W : x + pad, wide = clampBox({ x: l, y: y - 0.38 * Math.min(W, H) - pad / 4, w: r - l, h: 0.38 * Math.min(W, H) + pad / 4 + 5 * d }, W, H), a = Math.max(0, at - 8);
        const q = launchFromRest({ before, after, flight: await piece(a, at + 10, wide), restFrame: Math.min(5, at - a), start: { x, y, d }, width: W, height: H, focalPx, spinRpm: o.spinRpm ?? CLUBS[o.club].spinRpm, readout, rollSdDeg: o.rollSdDeg }); if (!first || q.ok) first = q; if (q.ok) break;
      }
    }
    for (const at of near) {
      const from = Math.max(0, at - 18), to = Math.min(times.length - 1, at + 22), close = taps.filter(p => hit !== null && Math.abs(p.t - hit) < 0.15), tap = seenBall && at === seenBall.at ? seenBall : [...(close.length ? close : taps)].sort((a, b) => b.y - a.y)[0], ahead = (o.handedness ?? 'right') === 'right' ? 0.35 : -0.35; // the ball sits by the lowest mark near the hit and flies off ahead of it, so the first look is there and in full detail
      const L = 0.45 * Math.max(W, H), S = Math.min(L, Math.max(520, 0.28 * Math.max(W, H))), spots: [Box, number][] = tap ? [[clampBox({ x: tap.x + (ahead - 1) * S, y: tap.y - 0.75 * S, w: 2 * S, h: S }, W, H), 1100], [clampBox({ x: tap.x - L, y: tap.y - 0.7 * L, w: 2 * L, h: 0.95 * L }, W, H), 1100], [all, 1100]] : [[all, 1100]];
      for (const [box, most] of spots) { const z = Math.min(1, most / Math.max(box.w, box.h)), F = await cut(clip, times, from, to, box, z), seen = findLaunch(F, Math.round(box.w * z), Math.round(box.h * z)); if (!seen) continue; say('Measuring the ball', 0.8);
      const X = [seen.rest, ...seen.streaks].map(p => p.x / z + box.x), Y = [seen.rest, ...seen.streaks].map(p => p.y / z + box.y), d = seen.rest.diameterPx / z, last = from + seen.lastAtRest, m = Math.max(60, 5 * d), room = 1.5 * Math.hypot(seen.step.x, seen.step.y) / z;
      const c = clampBox({ x: Math.min(...X) - m - room, y: Math.min(...Y) - m - room, w: Math.max(...X) - Math.min(...X) + 2 * (m + room), h: Math.max(...Y) - Math.min(...Y) + 2 * m + room }, W, H), a = Math.max(0, last - 49), quiet = Math.max(0, last - 9 - a), b = Math.min(times.length - 1, last + 10);
      const now = measureLaunch({ quiet, frames: await cut(clip, times, a, b, c, 1), times: times.slice(a, b + 1), W: c.w, H: c.h, x0: c.x, y0: c.y, width: W, height: H, focalPx, spinRpm: o.spinRpm ?? CLUBS[o.club].spinRpm, readout, rollSdDeg: o.rollSdDeg }); if (!r || now.ok || (!r.rest && now.rest)) r = now; if (r.ok) break; }
      if (r?.ok) break;
    }
    r = settle(first, r, timing.captureFps);
    if (r?.ok && r.rest) { rest = { x: r.rest.x, y: r.rest.y, d: r.rest.d }; calibration = { metresPerPixel: BALL_DIAMETER_M / rest.d, ballDiameterPx: rest.d, ballDiameterSdPx: r.rest.sd, cameraDistanceM: focalPx * BALL_DIAMETER_M / rest.d }; }
    if (!r?.ok) reasons.ballSpeed = reasons.launchAngle = r?.reason ?? 'ball flight not found';
    if (r?.ok) { fit = r.fit; notes.push(`ball: ${r.looks.length + (r.blurred?.length ?? 0)} pictures in flight, ${r.fit.rmsPx.toFixed(2)} px scatter, ${(r.fit.low * 2.23694).toFixed(0)} to ${(r.fit.high * 2.23694).toFixed(0)} mph`); }
    if (r && rest) ball = [...(fit ? [{ t: fit.impactTimeS, x: rest.x, y: rest.y }] : []), ...[...r.looks.map(l => ({ t: l.t, x: (l.tail.u + l.head.u) / 2, y: (l.tail.v + l.head.v) / 2 })), ...(r.blurred ?? []).map(p => ({ t: p.t, x: p.u, y: p.v }))].sort((a, b) => a.t - b.t)];
  }
  const off = fit && rest && seenBall && (Math.hypot(rest.x - seenBall.x, rest.y - seenBall.y) > rest.d || Math.abs(fit.impactTimeS - times[seenBall.at]) > 2.5 / timing.captureFps); // the finder had followed the club to another ball or another moment
  if (fit && rest && (off || track.reason || !track.frames.some(f => f.x !== null))) { say('Following the clubhead', 0.92); track = follow({ ball: rest, impactS: fit.impactTimeS }); } // now it is known where to look
  held = []; const hitS = fit?.impactTimeS ?? (seenBall ? (times[seenBall.at] + (times[seenBall.at + 1] ?? times[seenBall.at])) / 2 : hit), auto = new Map(track.frames.map(f => [f.t, f.x === null ? null : { x: club3.x(f.x), y: club3.x(f.y!) }]));
  let club = times.map(t => auto.get(t) ?? null), hand = false; if (guess && hitS !== null && club.filter((p, q) => p && times[q] < hitS && times[q] > hitS - 0.06).length < 5) { club = follower!.finish().map(p => p && { x: p.x * k, y: p.y * k }); hand = true; }
  if (!hand && !behind) club = withoutBall(times, club);
  let path = buildClubPath(times, club, hand && guess ? { guess } : {}), sure = path.some(p => p.source === 'detected');
  if (!sure) reasons.clubSpeed = `${track.reason ?? 'the clubhead could not be followed'}. Marking it by hand can help`;
  if (behind) reasons.clubSpeed = 'filmed from behind the golfer, the club moves toward and away from the phone, so its speed cannot be seen. Film from the side';
  else if (lostClock) reasons.clubSpeed = lostClock;
  let clubSpeed: { speedMps: number; sd: number; used: number; noisePx: number; warning?: string } | null = null;
  if (sure && !lostClock && rest && calibration && hitS !== null) { // measured at the club's own distance from the phone, not the ball's
    const good: Seen[] = path.filter(p => p.source === 'detected' && p.t < hitS - 0.0002).map(p => ({ t: p.t, u: p.x!, v: p.y! }));
    clubSpeed = measureShot3D({ camera: { width: W, height: H, ball: { u: rest.x, v: rest.y, diameterPx: rest.d, sdPx: calibration.ballDiameterSdPx }, ...(o.lens && { lens: o.lens }) }, ball: fit ? ball.slice(1).map(p => ({ t: p.t, u: p.x, v: p.y })) : [], club: good, clubName: o.club, spinRpm: o.spinRpm ?? CLUBS[o.club].spinRpm, toTarget: fit ? fit.direction : (o.handedness ?? 'right') === 'right' ? 1 : -1, readout, impactS: hitS }).club;
    if (clubSpeed) notes.push(`club fit: ${clubSpeed.used} frames, ${clubSpeed.noisePx.toFixed(1)} px scatter, ${hand ? 'followed from your marks' : 'found by itself'}`); else reasons.clubSpeed = 'the clubhead was seen in too few frames before the hit';
  } else if (sure && !behind && !lostClock) reasons.clubSpeed = 'the ball sets the scale, and it was not found for certain';
  // Without a ball or a club that proves the hit, a long clip is first looked through quickly for the swing itself: a golfer walking in changes more of the picture than the swing does.
  const known = hitS !== null && (fit || hit !== null || !track.reason) ? { impactS: hitS, uncertainS: fit?.impactSdS ?? 0.03 } : null, look = typeof o.pose === 'function' ? o.pose : null;
  let around = known; if (look && !known) { const swing = times[times.length - 1] - times[0] > 2 ? handsPeak(await look(null)) : null, busiest = likelyHits(change, timing.captureFps)[0], at = swing ?? hitS ?? (busiest === undefined ? null : times[busiest]); around = at === null ? null : { impactS: at, uncertainS: 0.5 }; }
  const pose = look ? await look(around) : o.pose as PoseFrame[] | undefined;
  if (!hand && !behind && pose?.length) path = withoutHands(path, wristsSeen(pose));
  const body = pose?.length ? analyseBody(pose, { view, handedness: o.handedness ?? 'right', width: W, height: H, times, impact: fit ? { timeS: fit.impactTimeS, sdS: fit.impactSdS } : undefined, club: path.map(p => ({ t: p.t, x: p.x, y: p.y })), readout: typeof readout === 'object' ? { ...readout, width: W, height: H } : undefined, scale: calibration ? { metresPerPixel: calibration.metresPerPixel, cameraDistanceM: calibration.cameraDistanceM } : undefined, golferHeightM: o.golferHeightM, ...(lostClock && { clockUnknown: lostClock }), clock: timing.rateFrom === 'file' ? undefined : `filmed at ${+timing.captureFps.toFixed(1)} fps, ${timing.rateFrom === 'stated' ? 'as you said' : 'worked out from the full-speed part of the video'}` }) : null;
  if (body && !lostClock && timing.rateFrom === 'file' && looksSlowed(timing) && (/slow motion/.test(body.metrics.downswingTime?.reason ?? '') || !body.events.some(e => e.name === 'impact'))) warnings.push('maybe_slowed');
  if (body) { warnings.push(...body.warnings); notes.push(...body.notes); }
  if (fit?.warning || clubSpeed?.warning) warnings.push('readout_unknown');
  if (timing.variable) warnings.push('variable_frame_rate'); if (timing.dropped.length) warnings.push('dropped_frames');
  const analysis = buildAnalysis({ clip: { id: crypto.randomUUID(), view, width: W, height: H, frameCount: times.length, medianFps: timing.medianFps, timeScale: timing.timeScale, rateFrom: timing.rateFrom, captureFps: timing.captureFps, handedness: o.handedness ?? 'right', club: o.club }, calibration, launch: fit, clubSpeed, spinRpm: o.spinRpm, weather: o.weather, windTail: o.windTail, body, reasons, warnings });
  say('Done', 1); return { analysis, fit, club: path, ball, rest, times, notes, body };
}
/** frames.csv (spec section 9). */
export function framesCsv(r: ClipResult) {
  const ball = new Map(r.ball.slice(1).map(b => [b.t, b])), f = (v: number | null | undefined) => v == null ? '' : v.toFixed(2);
  const extra = r.body && bodyCsv(r.body), more = (i: number | null) => extra ? ',' + (i === null ? extra.header : extra.rows[i] ?? '') : '';
  return ['frame,time_s,clubhead_x,clubhead_y,clubhead_source,ball_x,ball_y,ball_source' + more(null), ...r.times.map((t, i) => { const c = r.club[i], b = ball.get(t), still = !b && r.rest && r.fit && t <= r.fit.impactTimeS ? r.rest : null; return [i, t.toFixed(6), f(c.x), f(c.y), c.source ?? '', f((b ?? still)?.x), f((b ?? still)?.y), b || still ? 'detected' : ''].join(',') + more(i); })].join('\n');
}
