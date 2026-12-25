// The whole behind-the-golfer answer in one call: ball flight, clubhead path and shaft plane, each measured with a range or empty with a reason.
import type { Metric } from '../analysis';
import { CLUBS, type Club } from '../quality/clubs';
import { fitBehindClub, type BehindClub, type SeenHead } from './clubFit';
import { fitBehindFlight, type BehindFlight, type SeenBall } from './flightFit';
import { cleanHit, missing, type Setup } from './setup';
import { fitShaftPlane, type SeenShaft, type ShaftPlane } from './shaftFit';
export interface BehindInput {
  setup: Setup; balls: SeenBall[]; heads: SeenHead[]; shafts?: SeenShaft[]; hand?: 'right' | 'left'; club?: Club;
  spinRpm?: number; hit?: { t: number; sd: number }; /** start of the downswing and last moment standing still, from the swing events */ topS?: number; addressS?: number;
}
export interface BehindAnswer { metrics: Record<string, Metric>; hitS: number | null; hitSd: number | null; flight: BehindFlight | null; club: BehindClub | null; shaft: ShaftPlane | null }
export function analyseBehind(input: BehindInput): BehindAnswer {
  const i = { ...input, hit: cleanHit(input.hit) };
  let F = fitBehindFlight(i.setup, i.balls, { spinRpm: i.spinRpm ?? (CLUBS[i.club ?? '7-iron'] ?? CLUBS['7-iron']).spinRpm, spinTypedIn: i.spinRpm !== undefined, impact: i.hit });
  // A real ball leaves at the moment of the hit. When what was followed left at another moment, it was something else that moved.
  const other = !!F && !!i.hit && isFinite(F.impactSdS) && Math.abs(F.impactTimeS - i.hit.t) > 4 * i.hit.sd + 0.0005; if (other) F = null;
  const hit = F && isFinite(F.impactSdS) && (!i.hit || F.impactSdS < i.hit.sd) ? { t: F.impactTimeS, sd: Math.max(5e-5, F.impactSdS) } : i.hit ?? null; // the ball times the hit far better than the picture rate does
  const C = hit && fitBehindClub(i.setup, i.heads, { hitS: hit.t, hitSd: hit.sd, hand: i.hand, club: i.club }), S = hit && i.topS !== undefined ? fitShaftPlane(i.setup, i.shafts ?? [], { hitS: hit.t, topS: i.topS, addressS: i.addressS, hand: i.hand }) : null;
  const ball = other ? 'what was followed did not start at the moment of the hit, so it may not be the ball' : 'the ball was not followed long enough after the hit', head = hit ? 'the clubhead was not seen in enough frames just before the hit' : 'the moment of the hit was not found', shaft = !hit ? 'the moment of the hit was not found' : i.topS === undefined ? 'the top of the swing was not found' : 'hands and clubhead were not both seen';
  return {
    metrics: {
      ballSpeed: F?.ballSpeed ?? missing('m/s', ball), launchAngle: F?.launchAngle ?? missing('deg', ball), startDirection: F?.startDirection ?? missing('deg', ball), curve: F?.curve ?? missing('m', ball), spinAxis: F?.spinAxis ?? missing('deg', ball, 'calculated'), spin: F?.spin ?? missing('rpm', ball, 'calculated'),
      clubSpeed: C?.clubSpeed ?? missing('m/s', head, 'experimental'), clubPathDeg: C?.clubPath ?? missing('deg', head, 'experimental'), attackAngle: C?.attackAngle ?? missing('deg', head, 'experimental'), swingPlane: C?.swingPlane ?? missing('deg', head, 'experimental'),
      shaftPlaneAddress: S?.address ?? missing('deg', shaft), shaftPlaneDown: S?.downswing ?? missing('deg', shaft), shaftPlaneImpact: S?.impact ?? missing('deg', shaft), shaftShiftDown: S?.downShift ?? missing('deg', shaft), shaftShiftImpact: S?.impactShift ?? missing('deg', shaft),
      faceAngle: missing('deg', 'the clubface is a few blurred pixels from this far away, so its angle cannot be read'),
    }, hitS: hit?.t ?? null, hitSd: hit?.sd ?? null, flight: F, club: C || null, shaft: S,
  };
}
