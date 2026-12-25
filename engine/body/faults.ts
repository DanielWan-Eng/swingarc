// Likely faults (spec S10). A fault is only named when it is at least 80% likely after allowing for every error in the measure behind it.
// The limits are common coaching conventions, not measured truths. Check them with a coach before grading golfers on them.
import type { Metric } from '../analysis';
import type { BodyEvent, EventName, Found } from './events';
import type { Measured } from './measures';
export interface BodyFault { id: string; title: string; severity: 'amber' | 'red'; frame: number; timeS: number; evidence: string; metric: string; chance: number }
export interface FaultCheck { id: string; title: string; status: 'fault' | 'ok' | 'unsure' | 'not_checked'; evidence: string; metric: string; limit: number; chance: number | null }
interface Rule { id: string; title: string; metric: string; when: EventName; over: 1 | -1; amber: number; red: number; say: (v: string) => string; hideable?: true } // over 1: a fault above the limit, -1: below it. hideable: the view can hide it, so it is never called fine
export const RULES: Rule[] = [
  { id: 'sway', title: 'Hips sway away from the target', metric: 'hipShiftTop', when: 'top', over: -1, amber: -0.05, red: -0.1, say: v => `hips ${v} from address at the top` },
  { id: 'slide', title: 'Hips slide too far toward the target', metric: 'hipShiftImpact', when: 'impact', over: 1, amber: 0.17, red: 0.23, say: v => `hips ${v} toward the target at impact` },
  { id: 'head_sway', title: 'Head drifts away from the target', metric: 'headShiftTop', when: 'top', over: -1, amber: -0.09, red: -0.14, say: v => `head ${v} from address at the top` },
  { id: 'head_outside_ankle', title: 'Head outside the trail ankle', metric: 'headInsideTrailAnkleTop', when: 'top', over: -1, amber: 0, red: -0.05, say: v => `head ${v} inside the trail ankle at the top` },
  { id: 'head_ahead', title: 'Head moves toward the target before impact', metric: 'headShiftImpact', when: 'impact', over: 1, amber: 0.05, red: 0.1, say: v => `head ${v} toward the target at impact` },
  { id: 'reverse_spine', title: 'Spine leans toward the target at the top', metric: 'spineSideTiltTop', when: 'top', over: -1, amber: -3, red: -12, say: v => `spine tilt ${v} at the top, below zero is toward the target` },
  { id: 'bent_lead_arm', title: 'Lead arm bends at the top', metric: 'leadArmBendTop', when: 'top', over: 1, amber: 35, red: 60, say: v => `lead elbow bent ${v} at the top`, hideable: true },
  { id: 'chicken_wing', title: 'Lead elbow bends after impact', metric: 'leadArmBendThrough', when: 'lead_arm_level_through', over: 1, amber: 40, red: 65, say: v => `lead elbow bent ${v} in the follow-through`, hideable: true },
  { id: 'early_extension', title: 'Hips move toward the ball', metric: 'hipToBallImpact', when: 'impact', over: 1, amber: 0.06, red: 0.11, say: v => `hips ${v} closer to the ball at impact` },
  { id: 'loss_of_posture', title: 'Stands up out of posture', metric: 'spineBendChange', when: 'impact', over: -1, amber: -12, red: -20, say: v => `forward bend changed by ${v} from address to impact` },
  { id: 'over_the_top', title: 'Hands come down over the top', metric: 'handPathOver', when: 'lead_arm_level_down', over: 1, amber: 0.07, red: 0.13, say: v => `hands ${v} farther out coming down than going up` },
  { id: 'head_lift', title: 'Head lifts before impact', metric: 'headRiseImpact', when: 'impact', over: 1, amber: 0.06, red: 0.1, say: v => `head ${v} higher at impact than at address` },
  { id: 'straight_knees', title: 'Knees too straight at address', metric: 'trailKneeFlexAddress', when: 'address', over: -1, amber: 9, red: 3, say: v => `trail knee bent ${v} at address` },
  { id: 'deep_knees', title: 'Knees bent too much at address', metric: 'trailKneeFlexAddress', when: 'address', over: 1, amber: 45, red: 60, say: v => `trail knee bent ${v} at address` },
  { id: 'rushed_tempo', title: 'Backswing is rushed', metric: 'tempoRatio', when: 'top', over: -1, amber: 2.2, red: 1.7, say: v => `backswing to downswing ${v} to 1` },
  { id: 'slow_tempo', title: 'Backswing is slow for the downswing', metric: 'tempoRatio', when: 'top', over: 1, amber: 5, red: 6.5, say: v => `backswing to downswing ${v} to 1` },
];
const show = (m: Metric) => { const f = (x: number) => m.unit === 'm' ? (100 * x).toFixed(0) : m.unit === 'ratio' ? x.toFixed(1) : x.toFixed(0); return `${f(m.value!)}${m.unit === 'm' ? ' cm' : m.unit === 'deg' ? ' degrees' : ''} (${f(m.low!)} to ${f(m.high!)})`; };
export function findFaults({ metrics, draws }: Measured, found: Found): { faults: BodyFault[]; checks: FaultCheck[] } {
  const faults: BodyFault[] = [], checks: FaultCheck[] = [];
  for (const r of RULES) {
    const m = metrics[r.metric], d = draws[r.metric], c = (status: FaultCheck['status'], evidence: string, chance: number | null) => checks.push({ id: r.id, title: r.title, status, evidence, metric: r.metric, limit: r.amber, chance }); if (!m || m.value === null || !d) { c('not_checked', m?.reason ?? 'not measured', null); continue; }
    const past = (limit: number) => d.filter(x => r.over * (x - limit) > 0).length / d.length, chance = past(r.amber), text = r.say(show(m)), e: BodyEvent | undefined = found.events[r.when];
    c(chance >= 0.8 ? 'fault' : chance <= 0.2 && !r.hideable ? 'ok' : 'unsure', r.hideable && chance < 0.8 ? `${text}, but a bend pointing at the camera cannot be seen` : text, chance); if (chance >= 0.8 && e) faults.push({ id: r.id, title: r.title, severity: past(r.red) >= 0.8 ? 'red' : 'amber', frame: e.frame, timeS: e.timeS, evidence: text, metric: r.metric, chance });
  }
  return { faults: faults.sort((a, b) => (b.severity === 'red' ? 1 : 0) - (a.severity === 'red' ? 1 : 0) || b.chance - a.chance), checks };
}
