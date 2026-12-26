// Builds analysis.json (spec section 9): SI units, a label on every number, null with a reason when unknown.
import type { BodyResult } from './body';
import type { RateFrom } from './decode/timing';
import { MPH, YD, type Flight } from './flight/fly';
import type { Weather } from './spin/air';
import { carryProblem, carryWithSpin } from './spin/carry';
import { CLUBS, type Club } from './quality/clubs';
import { possiblePair } from './quality/possible';
import { smashLimit } from './quality/smash';
export type Label = 'measured' | 'calculated' | 'estimated' | 'experimental'; // estimated: could be off by more than 15%
export const ROUGH = 0.15;
export interface Metric { value: number | null; unit: string; label: Label; low: number | null; high: number | null; confidence: number | null; assumptions?: string[]; reason?: string }
export interface AnalysisInput {
  clip: { id: string; view: 'face_on' | 'down_the_line'; width: number; height: number; frameCount: number; medianFps: number; timeScale: number; /** where the true rate came from, and that rate */ rateFrom: RateFrom; captureFps: number; handedness: 'right' | 'left'; club: Club };
  calibration: { metresPerPixel: number; ballDiameterPx: number; ballDiameterSdPx: number; cameraDistanceM: number } | null;
  launch: { speedMps: number; speedSd: number; launchDeg: number; launchSdDeg: number; startDeg: number; impactTimeS: number; impactSdS: number; used: number } | null;
  clubSpeed: { speedMps: number; sd: number; used: number } | null; /** the golfer's own launch monitor average with this club */ spinRpm?: number; attack?: { deg: number; sd: number } | null; weather?: Weather; /** m/s, + helps */ windTail?: number; /** m/s, + pushes right */ windRight?: number; outdoors?: boolean; body?: BodyResult | null; reasons?: Record<string, string>; warnings?: string[];
}
const SQUARE = 'shot starts roughly square to the camera';
const LEAST_SMASH = 0.5; // a clean hit gives 0.9 to 1.5, so well under half of the club's speed is not believed
export function buildAnalysis(given: AnalysisInput) {
  const slow = given.launch && given.clubSpeed && given.launch.speedMps + 1.96 * given.launch.speedSd < LEAST_SMASH * (given.clubSpeed.speedMps - 1.96 * given.clubSpeed.sd), why = 'what left the ball\'s place was far slower than the club, so it was not the ball';
  const i: AnalysisInput = slow ? { ...given, launch: null, reasons: { ...given.reasons, ballSpeed: why, launchAngle: why } } : given;
  const pair = i.launch && i.clubSpeed ? possiblePair({ ball: i.launch.speedMps, ballSd: i.launch.speedSd, club: i.clubSpeed.speedMps, clubSd: i.clubSpeed.sd }, Math.min(1.52, CLUBS[i.clip.club].smash + 0.08)) : null, tied = pair?.changed ? [`kept to what a ${i.clip.club} can do to a ball`] : [];
  const L = i.launch && (pair?.changed ? { ...i.launch, speedMps: pair.ball, speedSd: pair.ballSd } : i.launch), C = i.clubSpeed && (pair?.changed ? { ...i.clubSpeed, speedMps: pair.club, sd: pair.clubSd } : i.clubSpeed), warnings = [...(i.warnings ?? [])], metrics: Record<string, Metric> = {};
  const none = (k: string, unit: string, label: Label, why: string) => { metrics[k] = { value: null, unit, label, low: null, high: null, confidence: null, reason: i.reasons?.[k] ?? why }; };
  const put = (k: string, value: number, sd: number, unit: string, label: Label, frames: number, assumptions?: string[]) => {
    metrics[k] = { value, unit, label, low: value - 1.96 * sd, high: value + 1.96 * sd, confidence: Math.round(100 * Math.min(1, frames / 8) * Math.max(0, 1 - 4 * sd / Math.abs(value || 1))) / 100, ...(assumptions && { assumptions }) };
  };
  // A speed is only as good as its clock: with a rate the file does not hold, it is worked out, not measured.
  const from = i.clip.rateFrom, clock = from === 'file' ? [] : [`filmed at ${+i.clip.captureFps.toFixed(1)} fps, ${from === 'stated' ? 'as you said' : 'worked out from the full-speed part of the video'}`], speedLabel: Label = clock.length ? 'calculated' : 'measured';
  const speed = (v: number, sd: number): Label => 1.96 * sd > ROUGH * v ? 'estimated' : speedLabel, worked: Label = (L && speed(L.speedMps, i.launch!.speedSd) === 'estimated') || (C && speed(C.speedMps, i.clubSpeed!.sd) === 'estimated') ? 'estimated' : 'calculated';
  let flight: Flight | null = null;
  if (L) { put('ballSpeed', L.speedMps, L.speedSd, 'm/s', speed(L.speedMps, i.launch!.speedSd), L.used, [SQUARE, ...clock, ...tied]); put('launchAngle', L.launchDeg, L.launchSdDeg, 'deg', 'measured', L.used, [SQUARE, 'phone is level']); }
  else { none('ballSpeed', 'm/s', 'measured', 'ball flight not found'); none('launchAngle', 'deg', 'measured', 'ball flight not found'); }
  if (C) put('clubSpeed', C.speedMps, C.sd, 'm/s', speed(C.speedMps, i.clubSpeed!.sd), C.used, clock.length || tied.length ? [...clock, ...tied] : undefined); else none('clubSpeed', 'm/s', 'measured', 'clubhead not found before impact');
  if (L && C) {
    const s = L.speedMps / C.speedMps, e = Math.hypot(L.speedSd / L.speedMps, C.sd / C.speedMps); put('smash', s, s * e, 'ratio', worked, Math.min(L.used, C.used));
    if (s > smashLimit(i.clip.club, Math.max(e, 0.01))) warnings.push('smash_too_high');
  } else none('smash', 'ratio', 'calculated', L ? 'needs club speed' : 'needs ball speed');
  const shot = L && { club: i.clip.club, ballMph: L.speedMps / MPH, ballSd: L.speedSd / MPH, launchDeg: L.launchDeg, launchSd: L.launchSdDeg, attackDeg: i.attack?.deg, attackSd: i.attack?.sd, ownSpinRpm: i.spinRpm, weather: i.weather, windTail: i.windTail, windRight: i.windRight, outdoors: i.outdoors }, bad = shot && carryProblem(shot);
  if (L && shot && !bad) {
    const r = carryWithSpin(shot), assumptions = [...r.assumptions, ...clock], how = speed(L.speedMps, i.launch!.speedSd) === 'estimated' ? 'estimated' : 'calculated';
    metrics.spin = { value: r.spin.rpm, unit: 'rpm', label: 'estimated', low: r.spin.low, high: r.spin.high, confidence: null, assumptions: r.assumptions }; // a phone cannot see spin
    flight = r.flight; const m = (value: number, unit: string): Metric => ({ value, unit, label: how, low: null, high: null, confidence: null, assumptions });
    metrics.carry = { ...m(r.valueYd * YD, 'm'), low: r.lowYd * YD, high: r.highYd * YD, confidence: 0.7 };
    metrics.peakHeight = m(flight.apexYd * YD, 'm'); metrics.flightTime = m(flight.timeS, 's'); metrics.landingAngle = m(flight.landDeg, 'deg');
    if (Math.abs(L.startDeg) > 10) warnings.push('camera_not_square');
  } else { none('carry', 'm', 'calculated', bad ?? 'needs ball speed'); none('peakHeight', 'm', 'calculated', bad ?? 'needs ball speed'); none('flightTime', 's', 'calculated', bad ?? 'needs ball speed'); none('landingAngle', 'deg', 'calculated', bad ?? 'needs ball speed'); none('spin', 'rpm', 'estimated', bad ?? 'needs ball speed'); }
  none('clubPathDeg', 'deg', 'experimental', i.clip.view === 'down_the_line' ? 'this version does not measure it yet' : 'needs filming from behind, and this version does not measure it yet');
  Object.assign(metrics, i.body?.metrics);
  const events = i.body?.events.length ? i.body.events : L ? [{ name: 'impact', timeS: L.impactTimeS, sdS: L.impactSdS, confidence: 0.97, sources: ['ball'] }] : [];
  return { schema: '1.0', clip: i.clip, calibration: i.calibration && { ...i.calibration, scaleSource: 'ball_diameter' }, events, metrics, faults: i.body?.faults ?? [], faultChecks: i.body?.checks ?? [], missingEvents: i.body?.missing ?? {}, flight, warnings };
}
