import type { Metric } from '../../engine/analysis';
export type Units = 'imperial' | 'metric';
const MPH = 0.44704, YD = 0.9144, FT = 0.3048;
interface Kind { unit: string; k: number; digits: number; minus?: number }
const speed = (u: Units): Kind => u === 'imperial' ? { unit: 'mph', k: 1 / MPH, digits: 0 } : { unit: 'km/h', k: 3.6, digits: 0 }, far = (u: Units): Kind => u === 'imperial' ? { unit: 'yd', k: 1 / YD, digits: 0 } : { unit: 'm', k: 1, digits: 0 }, high = (u: Units): Kind => u === 'imperial' ? { unit: 'ft', k: 1 / FT, digits: 0 } : { unit: 'm', k: 1, digits: 0 };
const plain = (unit: string, digits: number, k = 1): Kind => ({ unit, k, digits });
/** How each number is written. Body shifts are small, so they are shown in centimetres either way. */
export function kindOf(id: string, m: Metric, u: Units): Kind {
  if (id === 'carry' || id === 'curve') return far(u); if (id === 'peakHeight') return high(u);
  if (m.unit === 'm/s') return speed(u); if (m.unit === 'deg') return plain('°', 1); if (m.unit === 'ratio') return plain(id === 'tempoRatio' ? ': 1' : '', id === 'tempoRatio' ? 1 : 2); if (m.unit === 'rpm') return { ...plain('rpm', 0), k: 1 }; if (m.unit === 'm') return plain('cm', 0, 100); if (m.unit === 's') return plain('s', 2);
  return plain(m.unit, 1);
}
export interface Written { value: string; unit: string; range: string | null; low: string | null; high: string | null }
export function write(id: string, m: Metric, u: Units): Written | null {
  if (m.value === null) return null; const q = kindOf(id, m, u), round = (v: number) => q.unit === 'rpm' ? Math.round(v / 50) * 50 : v * q.k, f = (v: number) => q.unit === 'rpm' ? round(v).toLocaleString('en') : (v * q.k).toFixed(q.digits).replace(/^-(0(\.0+)?)$/, '$1');
  const low = m.low === null ? null : f(m.low), high = m.high === null ? null : f(m.high); return { value: f(m.value), unit: q.unit, low, high, range: low !== null && high !== null && low !== high ? `${low} to ${high}` : null };
}
export const TITLES: Record<string, string> = {
  clubSpeed: 'Club speed', ballSpeed: 'Ball speed', launchAngle: 'Launch angle', carry: 'Carry', smash: 'Smash factor', spin: 'Spin', peakHeight: 'Peak height', flightTime: 'Time in the air', landingAngle: 'Landing angle', startDirection: 'Start direction', curve: 'Curve so far', spinAxis: 'Spin tilt',
  clubPathDeg: 'Club path', attackAngle: 'Attack angle', swingPlane: 'Swing plane', faceAngle: 'Face angle', tempoRatio: 'Tempo',
};
/** 'shoulderTurnTop' becomes 'Shoulder turn, top'. */
export const titleOf = (id: string) => TITLES[id] ?? id.replace(/(Mps|Deg|S)$/, '').replace(/([A-Z])/g, ' $1').toLowerCase().trim().replace(/^./, c => c.toUpperCase()).replace(/ (top|impact|address|through)$/, ', $1');
/** What a warning code means, in words a golfer can act on. */
export const WARNINGS: Record<string, string> = {
  maybe_slowed: 'If this video is slowed down, choose it again, tap Other and enter the rate it was filmed at, often 240. Without that there are no times or speeds.',
  slowed_unknown: 'This is slow motion, but how slow is not known. Swing moments are in the video\'s own time, not real seconds. Choose Other on the last screen and enter the rate it was filmed at.',
  phone_moved: 'The phone moved while filming. That was taken out, so ranges are wider. A tripod gives better numbers.', body_looks_small: 'The golfer looks child-sized. If this is an adult, enter your height to check the scale.', body_scale_wrong: 'The ball and your height disagree about the scale, so body distances are left out.', body_often_lost: 'The body was often hard to see. Plain clothes against a plain background help.', wrong_view: 'This looks filmed from behind the golfer. Film from straight across the ball for these numbers.', wrong_handedness: 'The golfer looks left-handed where you chose right, or the other way round. Check the setting.', several_swings: 'There is more than one swing in this clip. The last full one was used.',
  smash_too_high: 'Ball speed is too high for this club speed. One of the two is off, so trust neither until you film again.', camera_not_square: 'The shot did not start square to the phone. Point the phone straight across the target line.', readout_unknown: 'This phone model is unknown, so speeds carry a little extra doubt.', variable_frame_rate: 'The frame rate changes during the clip. Real frame times were used, so speeds stay right.', dropped_frames: 'Some frames are missing. Real frame times were used, so speeds stay right.',
};
export const warningText = (w: string) => WARNINGS[w] ?? (/_/.test(w) && !/ /.test(w) ? w.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) + '.' : w);
