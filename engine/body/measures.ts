// Body measures (spec S2, S6, S7, S8). Every figure is worked out several hundred times with its inputs nudged by their likely errors;
// the shown range is where 95% of those answers fall. Figures a view cannot support are null with a reason.
import type { Metric, Label } from '../analysis';
import type { CleanPose } from './clean';
import type { EventName, Found } from './events';
import type { Hands } from './hands';
import { facing, JOINTS, LANDMARK_SD_M, partOf, UNSURE, type Joint, type PoseFrame, type View } from './landmarks';
import { speedAt } from './smooth';
type XY = { x: number; y: number };
type When = 'address' | 'top' | 'impact' | 'through';
export interface MeasureInput { pose: CleanPose; hands: Hands; found: Found; frames: PoseFrame[]; view: View; width: number; scale: { metresPerPixel: number; sdFrac: number; distanceM: number | null } | null; clock?: string; clockUnknown?: string; swayM?: number }
export interface Measured { metrics: Record<string, Metric>; draws: Record<string, number[]> } // draws = the nudged answers, so a fault can state its chance
const DRAWS = 300, D = 180 / Math.PI, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), mid = (a: XY, b: XY): XY => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), bendAt = (a: XY, o: XY, c: XY) => { const p = { x: o.x - a.x, y: o.y - a.y }, q = { x: c.x - o.x, y: c.y - o.y }; return Math.abs(Math.atan2(p.x * q.y - p.y * q.x, p.x * q.x + p.y * q.y)) * D; };
const LEVEL_SD_DEG = 1.3, SHARED = 0.6; // phone roll when nobody measured it; share of a landmark's error that stays the same through the swing
function normal(seed: number) { let a = seed; const u = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u()); }
/** Body positions in metres: x toward the target (face on) or the ball (behind), y up. */
interface Ctx { at: (j: Joint, w: When) => XY; mid: (p: 'Hip' | 'Shoulder' | 'Ear', w: When) => XY; size: number; far: number | null }
interface Def { key: string; view: View | 'both'; unit: 'm' | 'deg'; label?: Label; when: When[]; parts: Joint[]; extra: number; widest: number; hidden?: number; notes?: string[]; f: (c: Ctx) => number }
const two = (p: string) => [`lead${p}`, `trail${p}`] as Joint[], HIPS = two('Hip'), CHEST = two('Shoulder'), EARS = two('Ear'), LEAD_ARM: Joint[] = ['leadShoulder', 'leadElbow', 'leadWrist'];
const shift = (p: 'Hip' | 'Shoulder' | 'Ear', w: When, k: 'x' | 'y') => (c: Ctx) => c.mid(p, w)[k] - c.mid(p, 'address')[k];
const lean = (w: When, sign: 1 | -1) => (c: Ctx) => { const h = c.mid('Hip', w), s = c.mid('Shoulder', w); return sign * Math.atan2(s.x - h.x, s.y - h.y) * D; };
const width = (p: 'Hip' | 'Shoulder', w: When, c: Ctx) => { const a = c.at(`lead${p}`, w), b = c.at(`trail${p}`, w); return { x: a.x - b.x, y: a.y - b.y }; }, full = (p: 'Hip' | 'Shoulder', c: Ctx) => { const a = width(p, 'address', c); return Math.hypot(a.x, a.y); };
const tilt = (p: 'Hip' | 'Shoulder', w: When) => (c: Ctx) => Math.asin(clamp(width(p, w, c).y / full(p, c), -1, 1)) * D;
/** Turn seen from above, from how narrow the shoulders or hips look. Allows for the nearer side looking bigger. */
const turn = (p: 'Hip' | 'Shoulder', w: When) => (c: Ctx) => { const d = width(p, w, c), L = Math.sqrt(Math.max(1e-6, full(p, c) ** 2 - d.y ** 2)), b = c.far ? c.mid(p, w).x / c.far : 0; return (Math.acos(clamp(d.x / L / Math.hypot(1, b), -1, 1)) + Math.atan(b)) * D; };
/** Elbow bend as seen. A straight arm looks straight from any side, so this never invents a bend, but part of a real one can be hidden. */
const armBend = (w: When) => (c: Ctx) => bendAt(c.at('leadShoulder', w), c.at('leadElbow', w), c.at('leadWrist', w));
const knee = (s: 'lead' | 'trail', w: When) => (c: Ctx) => bendAt(c.at(`${s}Hip`, w), c.at(`${s}Knee`, w), c.at(`${s}Ankle`, w));
const HIDDEN = 'a bend that points at the camera cannot be seen, so the high end allows for one', SQUARE = 'camera square to the golfer', LEVEL = 'phone is level', EST = 'estimate from one camera', STANCE = 'shoulders and hips square to the camera at address';
const F = 'face_on' as const, B = 'down_the_line' as const;
// extra = errors the landmarks do not explain, one sd: a camera about 8 degrees off square, which is what standing it by eye gives (a spine bent 35 degrees forward then leans 5.6 to the side in the picture), the golfer moving nearer or farther, loose clothes. widest = largest half range still worth showing.
const DEFS: Def[] = [
  { key: 'stanceWidth', view: F, unit: 'm', when: ['address'], parts: two('Ankle'), extra: 0.012, widest: 0.15, f: c => Math.abs(width2(c, 'Ankle').x) },
  { key: 'hipShiftTop', view: F, unit: 'm', when: ['address', 'top'], parts: HIPS, extra: 0.01, widest: 0.08, f: shift('Hip', 'top', 'x') },
  { key: 'hipShiftImpact', view: F, unit: 'm', when: ['address', 'impact'], parts: HIPS, extra: 0.01, widest: 0.08, f: shift('Hip', 'impact', 'x') },
  { key: 'chestShiftTop', view: F, unit: 'm', when: ['address', 'top'], parts: CHEST, extra: 0.01, widest: 0.08, f: shift('Shoulder', 'top', 'x') },
  { key: 'chestShiftImpact', view: F, unit: 'm', when: ['address', 'impact'], parts: CHEST, extra: 0.01, widest: 0.08, f: shift('Shoulder', 'impact', 'x') },
  { key: 'headShiftTop', view: F, unit: 'm', when: ['address', 'top'], parts: EARS, extra: 0.007, widest: 0.08, f: shift('Ear', 'top', 'x') },
  { key: 'headShiftImpact', view: F, unit: 'm', when: ['address', 'impact'], parts: EARS, extra: 0.007, widest: 0.08, f: shift('Ear', 'impact', 'x') },
  { key: 'headInsideTrailAnkleTop', view: F, unit: 'm', when: ['address', 'top'], parts: [...EARS, 'trailAnkle'], extra: 0.04, widest: 0.16, f: c => c.mid('Ear', 'top').x - c.at('trailAnkle', 'address').x },
  { key: 'headRiseTop', view: 'both', unit: 'm', when: ['address', 'top'], parts: EARS, extra: 0.007, widest: 0.08, f: shift('Ear', 'top', 'y') },
  { key: 'headRiseImpact', view: 'both', unit: 'm', when: ['address', 'impact'], parts: EARS, extra: 0.007, widest: 0.08, f: shift('Ear', 'impact', 'y') },
  { key: 'spineSideTiltAddress', view: F, unit: 'deg', when: ['address'], parts: [...HIPS, ...CHEST], extra: 5.8, widest: 20, notes: [SQUARE, LEVEL, 'positive = leaning away from the target'], f: lean('address', -1) },
  { key: 'spineSideTiltTop', view: F, unit: 'deg', when: ['top'], parts: [...HIPS, ...CHEST], extra: 5.8, widest: 20, notes: [SQUARE, LEVEL, 'positive = leaning away from the target'], f: lean('top', -1) },
  { key: 'spineSideTiltImpact', view: F, unit: 'deg', when: ['impact'], parts: [...HIPS, ...CHEST], extra: 5.8, widest: 20, notes: [SQUARE, LEVEL, 'positive = leaning away from the target'], f: lean('impact', -1) },
  { key: 'shoulderTiltAddress', view: F, unit: 'deg', when: ['address'], parts: CHEST, extra: 1, widest: 16, notes: [LEVEL, 'positive = lead side higher'], f: tilt('Shoulder', 'address') },
  { key: 'shoulderTiltImpact', view: F, unit: 'deg', when: ['address', 'impact'], parts: CHEST, extra: 1.5, widest: 16, notes: [LEVEL, 'positive = lead side higher'], f: tilt('Shoulder', 'impact') },
  { key: 'hipTiltAddress', view: F, unit: 'deg', when: ['address'], parts: HIPS, extra: 1, widest: 22, notes: [LEVEL, 'positive = lead side higher'], f: tilt('Hip', 'address') },
  { key: 'hipTiltImpact', view: F, unit: 'deg', when: ['address', 'impact'], parts: HIPS, extra: 1.5, widest: 22, notes: [LEVEL, 'positive = lead side higher'], f: tilt('Hip', 'impact') },
  { key: 'shoulderTurnTop', view: F, unit: 'deg', label: 'calculated', when: ['address', 'top'], parts: CHEST, extra: 7, widest: 32, notes: [EST, STANCE], f: turn('Shoulder', 'top') },
  { key: 'hipTurnTop', view: F, unit: 'deg', label: 'calculated', when: ['address', 'top'], parts: HIPS, extra: 8, widest: 34, notes: [EST, STANCE], f: turn('Hip', 'top') },
  { key: 'xFactorTop', view: F, unit: 'deg', label: 'calculated', when: ['address', 'top'], parts: [...CHEST, ...HIPS], extra: 9, widest: 40, notes: [EST, STANCE, 'too rough to grade to the degree'], f: c => turn('Shoulder', 'top')(c) - turn('Hip', 'top')(c) },
  { key: 'leadArmBendTop', view: F, unit: 'deg', when: ['top'], parts: LEAD_ARM, extra: 5, widest: 30, hidden: 12, notes: ['0 = straight', HIDDEN], f: armBend('top') },
  { key: 'leadArmBendImpact', view: F, unit: 'deg', when: ['impact'], parts: LEAD_ARM, extra: 3, widest: 30, hidden: 12, notes: ['0 = straight', HIDDEN], f: armBend('impact') },
  { key: 'leadArmBendThrough', view: F, unit: 'deg', when: ['through'], parts: LEAD_ARM, extra: 4, widest: 30, hidden: 20, notes: ['0 = straight', HIDDEN, 'when the lead arm is level after impact'], f: armBend('through') },
  { key: 'spineBendAddress', view: B, unit: 'deg', when: ['address'], parts: [...HIPS, ...CHEST], extra: 2.5, widest: 14, notes: [LEVEL, 'from upright'], f: lean('address', 1) },
  { key: 'spineBendTop', view: B, unit: 'deg', when: ['top'], parts: [...HIPS, ...CHEST], extra: 2.5, widest: 14, notes: [LEVEL, 'from upright'], f: lean('top', 1) },
  { key: 'spineBendImpact', view: B, unit: 'deg', when: ['impact'], parts: [...HIPS, ...CHEST], extra: 2.8, widest: 14, notes: [LEVEL, 'from upright'], f: lean('impact', 1) },
  { key: 'spineBendChange', view: B, unit: 'deg', when: ['address', 'impact'], parts: [...HIPS, ...CHEST], extra: 2, widest: 14, notes: ['impact compared with address, negative = stood up'], f: c => lean('impact', 1)(c) - lean('address', 1)(c) },
  { key: 'hipToBallImpact', view: B, unit: 'm', when: ['address', 'impact'], parts: HIPS, extra: 0.013, widest: 0.1, notes: ['positive = hips moved toward the ball'], f: shift('Hip', 'impact', 'x') },
  { key: 'hipRiseImpact', view: B, unit: 'm', when: ['address', 'impact'], parts: HIPS, extra: 0.008, widest: 0.1, f: shift('Hip', 'impact', 'y') },
  { key: 'headToBallTop', view: B, unit: 'm', when: ['address', 'top'], parts: EARS, extra: 0.009, widest: 0.09, notes: ['positive = toward the ball'], f: shift('Ear', 'top', 'x') },
  { key: 'headToBallImpact', view: B, unit: 'm', when: ['address', 'impact'], parts: EARS, extra: 0.009, widest: 0.09, notes: ['positive = toward the ball'], f: shift('Ear', 'impact', 'x') },
  { key: 'trailKneeFlexAddress', view: B, unit: 'deg', when: ['address'], parts: ['trailHip', 'trailKnee', 'trailAnkle'], extra: 3, widest: 20, notes: ['0 = straight', 'reads slightly low when the foot points outward'], f: knee('trail', 'address') },
  { key: 'leadKneeFlexAddress', view: B, unit: 'deg', when: ['address'], parts: ['leadHip', 'leadKnee', 'leadAnkle'], extra: 7, widest: 32, notes: ['0 = straight', 'this leg is partly hidden from behind'], f: knee('lead', 'address') },
  { key: 'trailKneeFlexTop', view: B, unit: 'deg', when: ['top'], parts: ['trailHip', 'trailKnee', 'trailAnkle'], extra: 4, widest: 20, notes: ['0 = straight', 'reads slightly low when the foot points outward'], f: knee('trail', 'top') },
  { key: 'hipBendAddress', view: B, unit: 'deg', when: ['address'], parts: [...HIPS, ...CHEST, 'trailKnee'], extra: 3.5, widest: 20, notes: ['spine against the trail thigh, seen from the side', '0 = upright'], f: c => { const h = c.at('trailHip', 'address'), q = c.at('trailKnee', 'address'); return lean('address', 1)(c) + Math.atan2(q.x - h.x, h.y - q.y) * D; } },
  { key: 'shoulderPlaneTop', view: B, unit: 'deg', when: ['top'], parts: CHEST, extra: 3, widest: 20, notes: ['slope of the shoulder line as seen, 0 = level'], f: c => { const d = width('Shoulder', 'top', c); return Math.atan2(-d.y, Math.abs(d.x)) * D; } },
];
function width2(c: Ctx, p: 'Ankle') { const a = c.at(`lead${p}`, 'address'), b = c.at(`trail${p}`, 'address'); return { x: a.x - b.x, y: a.y - b.y }; }
const NEEDS = { face_on: 'needs a face-on view', down_the_line: 'needs a down-the-line view' };
export const quantile = (a: number[], q: number) => { const b = Float64Array.from(a).sort(), i = q * (b.length - 1), k = Math.floor(i); return b[k] + (i - k) * ((b[k + 1] ?? b[k]) - b[k]); };
export function measureBody(i: MeasureInput): Measured {
  const { pose: k, found, view, scale } = i, E = found.events, metrics: Measured['metrics'] = {}, draws: Measured['draws'] = {}, m = scale ? scale.metresPerPixel : 1 / k.pxPerM, sgn = facing(k.hand), X = (x: number) => sgn * (x - i.width / 2) * m, Y = (y: number) => -y * m;
  const spare = Array.from({ length: DRAWS }, normal(0x51)), none = (key: string, unit: string, label: Label, reason: string) => { metrics[key] = { value: null, unit, label, low: null, high: null, confidence: null, reason }; };
  // hidden = a figure that cannot be below zero: error in any direction makes a straight arm look bent, so that share is taken off.
  const give = (key: string, unit: string, label: Label, value: number, d: number[], span: number, notes?: string[], hidden?: number) => { let low = quantile(d, 0.025), high = quantile(d, 0.975); if (hidden !== undefined) { const s = Math.sqrt(d.reduce((a, b) => a + (b - value) ** 2, 0) / d.length); value = Math.sqrt(Math.max(0, value ** 2 - s ** 2)); low = Math.max(0, value - 1.96 * s); const more = (h: number) => Math.hypot(value, h) - value; high = value + 1.96 * s + more(1.96 * hidden); d = d.map((_, q) => value + s * spare[q] + more(hidden * spare[(q + 150) % d.length])); } draws[key] = d; metrics[key] = { value, unit, label, low: Math.min(low, value), high: Math.max(high, value), confidence: Math.round(100 * clamp(1 - (high - low) / 2 / span, 0.05, 0.97)) / 100, ...(notes && { assumptions: notes }) }; };
  // Joints at each moment. Address is the middle value over the still time before the swing.
  type Base = { x: number; y: number; vx: number; vy: number; sd: number; sdT: number }; const EV: Record<When, EventName> = { address: 'address', top: 'top', impact: 'impact', through: 'lead_arm_level_through' }, base = new Map<string, Base>(), key = (j: Joint, w: When) => `${j} ${w}`;
  for (const j of JOINTS) {
    if (found.still) { const s = k.seen[j].filter(p => p.t >= found.still!.from && p.t <= found.still!.to); if (s.length >= 4) { const q = (a: number[]) => quantile(a, 0.5), x = q(s.map(p => p.x)), y = q(s.map(p => p.y)); base.set(key(j, 'address'), { x: X(x), y: Y(y), vx: 0, vy: 0, sd: m * q(s.map(p => Math.hypot(p.x - x, p.y - y))) / 1.177 / Math.sqrt(Math.min(4, s.length / 4)), sdT: 0 }); } }
    for (const w of ['top', 'impact', 'through'] as const) { const e = E[EV[w]], p = e && k.at(j, e.timeS); if (e && p) base.set(key(j, w), { x: X(p.x), y: Y(p.y), vx: sgn * p.vx * m, vy: -p.vy * m, sd: p.sd * m, sdT: e.sdS }); }
  }
  const hiddenFar = (j: Joint, w: When) => (view === 'down_the_line' && j.startsWith('lead') ? 1.8 : view === 'face_on' && j === 'trailShoulder' && w === 'top' ? 1.4 : 1) * (k.visibility[j] < 0.6 ? 1.2 : 1); // the far side is hidden by the near side
  const far = scale?.distanceM ?? null, context = (at: Ctx['at'], size: number): Ctx => ({ at, mid: (p, w) => mid(at(`lead${p}`, w), at(`trail${p}`, w)), size, far }), exact = context((j, w) => base.get(key(j, w))!, 1);
  const n = normal(0x60f), worlds = Array.from({ length: DRAWS }, () => { // one draw = one possible truth behind what was seen
    const roll = LEVEL_SD_DEG * n() / D, size = 1 + (scale?.sdFrac ?? 0) * n(), c = Math.cos(roll), s = Math.sin(roll), P = new Map<string, XY>(), dt = { address: 0, top: n(), impact: n(), through: n() }; const always = new Map(JOINTS.map(j => [j, [n(), n()]]));
    for (const j of JOINTS) for (const w of ['address', 'top', 'impact', 'through'] as const) { const b = base.get(key(j, w)); if (!b) continue; const e = UNSURE * LANDMARK_SD_M[partOf(j)] * hiddenFar(j, w), a = Math.sqrt(SHARED), r = Math.sqrt(1 - SHARED), A = always.get(j)!, x = b.x + e * (a * A[0] + r * n()) + b.sd * n() + b.vx * b.sdT * dt[w], y = b.y + e * (a * A[1] + r * n()) + b.sd * n() + b.vy * b.sdT * dt[w]; P.set(key(j, w), { x: c * x - s * y, y: s * x + c * y }); }
    return context((j, w) => P.get(key(j, w))!, size);
  });
  const WHY: Record<When, string> = { address: found.missing.address ?? 'the golfer was not seen at address', top: found.missing.top ?? 'the body was hidden at the top', impact: found.missing.impact ?? 'the body was hidden at impact', through: found.missing.lead_arm_level_through ?? 'the lead arm was not seen after impact' };
  for (const d of DEFS) {
    if (d.view !== 'both' && d.view !== view) { if (!metrics[d.key]) none(d.key, d.unit, d.label ?? 'measured', NEEDS[d.view]); continue; }
    const label = d.label ?? 'measured', gone = d.when.find(w => d.parts.some(j => !base.has(key(j, w)) && !(w === 'address' && d.parts.length === 3 && d.key === 'headInsideTrailAnkleTop' && j !== 'trailAnkle') && !(d.key === 'headInsideTrailAnkleTop' && w === 'top' && j === 'trailAnkle')));
    if (gone) { none(d.key, d.unit, label, WHY[gone]); continue; } if (d.unit === 'm' && !scale) { none(d.key, d.unit, label, 'no scale: needs the ball at rest or the golfer\'s height'); continue; }
    const value = d.f(exact), answers = worlds.map(c => d.f(c) * (d.unit === 'm' ? c.size : 1) + Math.hypot(d.extra, d.unit === 'm' && d.key !== 'stanceWidth' ? 1.4 * (i.swayM ?? 0) : 0) * n()).filter(isFinite), half = (quantile(answers, 0.975) - quantile(answers, 0.025)) / 2;
    if (!isFinite(value) || half > d.widest) { none(d.key, d.unit, label, `too uncertain here: plus or minus ${d.unit === 'm' ? `${Math.round(100 * half)} cm` : `${Math.round(half)} degrees`}`); continue; }
    give(d.key, d.unit, label, value, answers, 1.6 * d.widest, d.notes ?? (d.unit === 'm' ? [SQUARE] : undefined), d.hidden);
  }
  if (view === 'down_the_line') { // turn from behind: the shoulders hardly change width near a full turn, so only the model's own depth guess is left
    const yaw = (p: 'shoulder' | 'hip') => { const e = E.top; if (!e) return null; const j = p === 'shoulder' ? [11, 12] : [23, 24], sw = k.swapped[p === 'shoulder' ? 'leadShoulder' : 'leadHip'], a = i.frames.flatMap((f, q) => { if (!f.world || Math.abs(f.t - e.timeS) > 0.03) return []; const flip = (k.hand === 'left') !== !!sw?.[q], L = f.world[j[flip ? 1 : 0]], T = f.world[j[flip ? 0 : 1]]; if (!L || !T) return []; const y = Math.atan2(sgn * (L.x - T.x), L.z! - T.z!) * D; return isFinite(y) ? [y] : []; }); return a.length >= 3 ? quantile(a, 0.5) : null; }, S = yaw('shoulder');
    const notes = ['rough estimate: from behind, turn comes only from the pose model\'s guess of depth', 'film face on for a better figure'], put = (key: string, v: number | null, sd: number) => v === null ? none(key, 'deg', 'experimental', E.top ? 'needs the pose model\'s 3D points' : WHY.top) : give(key, 'deg', 'experimental', v, worlds.map(() => v + sd * n()), 60, notes);
    put('shoulderTurnTop', S, 18); none('hipTurnTop', 'deg', 'experimental', 'from behind, the hips are too narrow for a turn figure'); none('xFactorTop', 'deg', 'experimental', 'from behind, the two turns are each too rough to subtract'); handPath(); } else none('handPathOver', 'm', 'measured', NEEDS.down_the_line);
  none('hipTurnImpact', 'deg', 'experimental', 'one camera cannot tell: hips turned this little look almost as wide as hips not turned at all'); handSpeed();
  function handPath() { // how much farther from the body the hands come down than they went up, at the same heights
    const label = 'measured', t0 = E.takeaway?.timeS, t1 = E.top?.timeS, t2 = E.impact?.timeS, hip = base.get(key('trailHip', 'address')), sh = base.get(key('trailShoulder', 'address')); if (!scale) return none('handPathOver', 'm', label, 'no scale: needs the ball at rest or the golfer\'s height'); if (t0 === undefined || t1 === undefined || t2 === undefined || !hip || !sh) return none('handPathOver', 'm', label, WHY.address);
    const track = (a: number, b: number) => { const p: XY[] = []; for (let t = a; t <= b; t += 1 / 240) { const h = i.hands.at(t); if (h) p.push({ x: X(h.x), y: Y(h.y) }); } return p; }, up = track(t0, t1), down = track(t1, t2), xAt = (p: XY[], y: number) => { for (let q = 1; q < p.length; q++) if ((p[q - 1].y - y) * (p[q].y - y) <= 0 && p[q].y !== p[q - 1].y) return p[q - 1].x + (p[q].x - p[q - 1].x) * (y - p[q - 1].y) / (p[q].y - p[q - 1].y); return null; }, d = [0.35, 0.45, 0.55, 0.65, 0.75, 0.85].flatMap(f => { const y = hip.y + f * (sh.y - hip.y), a = xAt(up, y), b = xAt(down, y); return a === null || b === null ? [] : [b - a]; });
    if (d.length < 4) return none('handPathOver', 'm', label, 'the hands were not seen both going up and coming down'); const v = d.reduce((a, b) => a + b, 0) / d.length; give('handPathOver', 'm', label, v, worlds.map(c => (v + Math.hypot(0.022, 1.4 * (i.swayM ?? 0)) * n()) * c.size), 0.12, ['positive = the hands come down farther from the body than they went up', SQUARE]);
  }
  function handSpeed() { // spec S9: speed of the middle of both hands across the picture. Movement toward the camera is not seen, but there is little of it near impact.
    const keys = ['handSpeedPeak', 'handSpeedImpact'], miss = view !== 'face_on' ? NEEDS.face_on : !scale ? 'no scale: needs the ball at rest or the golfer\'s height' : !E.impact ? WHY.impact : null, hit = E.impact?.timeS ?? 0; if (miss) { keys.forEach(q => none(q, 'm/s', 'measured', miss)); return; }
    const near = far ? (far - 0.35) / far : 0.92, nearSd = far ? 0.1 / far : 0.035, v = (t: number) => { const b = Math.min(hit, t + 0.03), h = speedAt(i.hands.samples, t, b - 0.06, b); return h && { t, v: Math.hypot(h.vx, h.vy) * m * near, sd: h.sd * m * near }; }; // the hands hang about 0.35 m nearer the camera than the feet
    const all: { t: number; v: number; sd: number }[] = []; for (let t = hit - 0.25; t <= hit; t += 1 / 120) { const q = v(t); if (q) all.push(q); } const peak = all.length ? all.reduce((a, b) => b.v - 2 * b.sd > a.v - 2 * a.sd ? b : a) : null, at = v(hit - 0.002), before = v(hit - 0.012), rate = at && before ? (at.v - before.v) / 0.01 : 0;
    for (const [q, p, drift] of [['handSpeedPeak', at && peak, 0], ['handSpeedImpact', at, rate * (E.impact?.sdS ?? 0)]] as const) { if (!p) none(q, 'm/s', 'measured', 'too few pictures of the hands just before impact'); else give(q, 'm/s', 'measured', p.v, worlds.map(c => (p.v + p.sd * n() + drift * n()) * c.size * (1 + nearSd * n() + 0.03 * n())), 0.5 * p.v, [SQUARE, 'middle of both hands, movement toward the camera not included']); }
  }
  // Tempo.
  const T0 = E.takeaway, T1 = E.top, T2 = E.impact, z = worlds.map(() => [n(), n(), n()]), time = (key: string, unit: string, miss: string | null, f: (a: number, b: number, c: number) => number, span: number) => miss ? none(key, unit, 'measured', miss) : give(key, unit, 'measured', f(T0?.timeS ?? 0, T1!.timeS, T2!.timeS), z.map(q => f((T0?.timeS ?? 0) + (T0?.sdS ?? 0) * q[0], T1!.timeS + T1!.sdS * q[1], T2!.timeS + T2!.sdS * q[2])), span);
  const noTop = !T1 ? WHY.top : !T2 ? WHY.impact : null, noBack = noTop ?? (T0 ? null : WHY.address); time('backswingTime', 's', noBack, (a, b) => b - a, 0.3); time('downswingTime', 's', noTop, (_, b, c) => c - b, 0.08); time('tempoRatio', 'ratio', noBack, (a, b, c) => (b - a) / (c - b), 1.5);
  for (const [q, unit] of [['backswingTime', 's'], ['downswingTime', 's'], ['tempoRatio', 'ratio']]) { const m = metrics[q]; if (m.value !== null && m.high! - m.low! > m.value) none(q, unit, 'measured', 'the swing was not seen sharply enough to time it. Film at 240 pictures a second in bright light'); } // a range as wide as the number itself says nothing
  if (i.clock) for (const q of ['backswingTime', 'downswingTime', 'handSpeedPeak', 'handSpeedImpact']) metrics[q] = { ...metrics[q], label: 'calculated', assumptions: [...metrics[q].assumptions ?? [], i.clock] }; // a rate the file does not hold: the ratio is still measured, times and speeds are not
  const slowed = i.clockUnknown ?? (T1 && T2 && T2.timeS - T1.timeS > 0.6 ? 'the downswing lasts longer than any full swing does, so this looks like slow motion. Enter the rate it was filmed at' : undefined);
  if (slowed) for (const [q, unit] of [['backswingTime', 's'], ['downswingTime', 's'], ['handSpeedPeak', 'm/s'], ['handSpeedImpact', 'm/s']]) none(q, unit, 'measured', slowed);
  return { metrics, draws };
}
