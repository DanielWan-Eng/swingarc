// The moments of the swing, found from the hands and, where given, the clubhead and the ball. Order comes first: each is looked for between its neighbours.
import type { CleanPose } from './clean';
import type { Hands } from './hands';
import { LANDMARK_SD_M, UNSURE, type View } from './landmarks';
import { shake, smoothAt, speedAt, type Sample } from './smooth';
export type EventName = 'address' | 'takeaway' | 'club_level_back' | 'lead_arm_level_back' | 'top' | 'lead_arm_level_down' | 'club_level_down' | 'impact' | 'club_level_through' | 'lead_arm_level_through' | 'finish';
export interface BodyEvent { name: EventName; timeS: number; sdS: number; frame: number; confidence: number; sources: string[] } // same shape as the events in analysis.json, plus the frame
export interface ClubPoint { t: number; x: number | null; y: number | null }
export interface Found { events: Partial<Record<EventName, BodyEvent>>; missing: Partial<Record<EventName, string>>; still: { from: number; to: number } | null; peakMps: number; several: boolean }
const DT = 1 / 240, median = (a: number[]) => { const b = Float64Array.from(a).sort(); return b[b.length >> 1]; };
export function findEvents(k: CleanPose, h: Hands, o: { view: View; impact?: { timeS: number; sdS: number }; club?: ClubPoint[] }): Found {
  const events: Found['events'] = {}, missing: Found['missing'] = {}, S = k.pxPerM, T = k.times, seenAt = (i: number) => h.points[i]?.t ?? T[i], frameOf = (t: number) => { let b = 0; T.forEach((_, i) => { if (Math.abs(seenAt(i) - t) < Math.abs(seenAt(b) - t)) b = i; }); return b; }, out: Found = { events, missing, still: null, peakMps: 0, several: false };
  const put = (name: EventName, timeS: number, sdS: number, ...sources: string[]) => { events[name] = { name, timeS, sdS, frame: frameOf(timeS), confidence: Math.round(100 * Math.max(0.05, Math.min(0.99, 1 - 6 * sdS))) / 100, sources }; };
  const all: EventName[] = ['address', 'takeaway', 'lead_arm_level_back', 'top', 'lead_arm_level_down', 'impact', 'lead_arm_level_through', 'finish'], none = (why: string, names = all) => { for (const n of names) if (!events[n]) missing[n] ??= why; return out; };
  if (o.impact) put('impact', o.impact.timeS, o.impact.sdS, 'ball');
  type G = { t: number; x: number; y: number; vx: number; vy: number; v: number; vsd: number; sd: number }; const g: G[] = [], first = h.samples[0]?.t ?? 0, end = h.samples[h.samples.length - 1]?.t ?? -1;
  for (let t = first; t <= end; t += DT) { const p = h.at(t); if (p) g.push({ t, x: p.x / S, y: p.y / S, vx: p.vx / S, vy: p.vy / S, v: Math.hypot(p.vx, p.vy) / S, vsd: p.vsd / S, sd: p.sd / S }); }
  if (g.length < 12) return none('the hands were not seen well enough');
  const span = (a: number, b: number) => g.filter(p => p.t >= a && p.t <= b), hitS = o.impact?.timeS, near = hitS === undefined ? g : span(hitS - 0.15, hitS + 0.03); if (!near.length) return none('the hands were not seen around impact');
  // From behind, hands at the bottom of the swing move along the camera's line of sight and look almost still, so there the fastest drop marks the downswing.
  const front = o.view === 'face_on', drive = (p: G) => front ? p.v : p.vy, peak = near.reduce((a, b) => drive(b) > drive(a) ? b : a); out.peakMps = near.reduce((m, p) => Math.max(m, p.v), 0); const least = o.view === 'face_on' ? 2.5 : o.impact ? 1.2 : 1.5; if (out.peakMps < least) return none('no full swing found: the hands move too slowly. If this is slow motion, enter the rate it was filmed at');
  out.several = hitS === undefined && g.some(p => Math.abs(p.t - peak.t) > 1.2 && drive(p) > 0.8 * drive(peak));
  // Top: back from the fastest moment to where the hands stop, then the instant they turn round.
  let low: G | null = null; for (let i = g.indexOf(peak); i >= 0; i--) { const p = g[i]; if (p.t < peak.t - 0.75) break; if (!low || p.v < low.v) low = p; if (low.v < 0.25 * peak.v && p.v > Math.max(2 * low.v, low.v + 0.06 * peak.v) && low.t - p.t > 0.02) break; }
  let top: number | null = null;
  if (low && low.v < 0.25 * peak.v && low.t > first + 0.03) {
    // Spec: the hands' last change from up to down. Height shows the same from any side, unlike the sideways drift of the hands with the body.
    // From behind, hands above the camera that move toward the target also seem to sink, by about a quarter of a metre a second at most.
    const W = span(low.t - 0.2, peak.t), v = Math.hypot(median(W.map(p => p.vsd)), o.view === 'face_on' ? 0.15 : 0.25); let i = W.reduce((a, p, q) => p.vy > W[a].vy ? q : a, 0); while (i > 0 && W[i].vy > 0) i--; // back from the steepest drop: at their fastest the hands may already be rising
    if (i > 0 && i < W.length - 1) { const a = W[i], b = W[i + 1]; let q = i, r = i + 1; while (q > 0 && W[q].vy > -v) q--; while (r < W.length - 1 && W[r].vy < v) r++; const turn = turnBack(h.samples, a.t + (b.t - a.t) * a.vy / (a.vy - b.vy)); top = turn.t; put('top', top, Math.hypot((W[r].t - W[q].t) / 3.5, 0.004, 1.5 * turn.every, b.t - a.t > 2 * DT ? (b.t - a.t) / 4 : 0), 'hands'); } // almost level between q and r: the turn could be anywhere there
    else { top = low.t; put('top', top, 0.03, 'hands'); }
  }
  if (top === null) none('the clip starts after the top, or the hands were lost there', ['address', 'takeaway', 'lead_arm_level_back', 'top']);
  // Takeaway: the last time the hands were at rest, then the start of the movement worked back from its first few centimetres.
  let rest: { x: number; y: number } | null = null; const tTop = top ?? peak.t;
  if (top !== null) {
    // Face on, the hands show the start. From behind they first move straight at the camera, so the shoulders and elbows, which open up sideways, are watched as well.
    const names = o.view === 'face_on' ? [] : ['leadShoulder', 'trailShoulder', 'leadElbow', 'trailElbow'] as const; type M = { t: number; p: number[]; v: number; vsd: number }; const m: M[] = [];
    for (const q of span(top - 1.9, top - 0.03)) { const e = names.map(j => k.at(j, q.t)); if (e.some(p => !p)) continue; const f = e as NonNullable<typeof e[0]>[]; m.push({ t: q.t, p: [q.x, q.y, ...f.flatMap(p => [p.x / S, p.y / S])], v: Math.hypot(q.v, ...f.map(p => Math.hypot(p.vx, p.vy) / S)), vsd: Math.hypot(q.vsd, ...f.map(p => p.vsd / S)) }); }
    const fast = m.reduce<M | null>((a, b) => b.t < top! - 0.08 && (!a || b.v > a.v) ? b : a, null); let i = fast ? m.indexOf(fast) : -1; const lim = fast ? 0.07 * fast.v : 0; while (i >= 0 && m[i].v > Math.max(lim, 3 * m[i].vsd)) i--;
    const quiet = i >= 0 ? m.filter(p => p.t >= m[i].t - 0.4 && p.t <= m[i].t && p.v < Math.max(2.5 * lim, 4 * p.vsd)) : [];
    if (quiet.length * DT < 0.08) none(i < 0 || m[i].t - first < 0.12 ? 'the clip starts after the swing began' : 'the start of the swing was too gentle to pick out from small movements', ['address', 'takeaway']);
    else {
      const t1 = m[i].t, early = quiet.filter(p => p.t < t1 - 0.06), Q = early.length > 12 ? early : quiet, r = m[0].p.map((_, d) => median(Q.map(p => p.p[d]))), away = (p: M) => p.p.map((x, d) => x - r[d]); rest = { x: r[0], y: r[1] };
      const far = m.slice(i).find(p => Math.hypot(...away(p)) > 0.16) ?? m[m.length - 1], w = away(far), L = Math.hypot(...w) || 1, moved = (p: M) => away(p).reduce((a, x, d) => a + x * w[d], 0) / L; // progress along the way the swing sets off: one steady number instead of many shaky ones
      const wob = Math.max(0.0015, 1.48 * median(Q.map(p => Math.abs(moved(p))))), from = Math.max(3 * wob, 0.008), pts: { t: number; s: number }[] = [], floor = o.view === 'face_on' ? 0.02 : 0.035; let j = m.indexOf(far); while (j > 0 && moved(m[j]) > from + 0.13) j--; for (; j >= 0; j--) { const s = moved(m[j]); if (s < from) break; pts.unshift({ t: m[j].t, s }); }
      if (pts.length < 5) put('takeaway', t1, 0.06, 'hands'); else { // s = a (t - t0)^p. How gently a golfer starts (p) is not known, so every likely p is tried and weighed by how well it fits.
        let W = 0, M1 = 0, V = 0; const n = pts.length, mt = pts.reduce((s, p) => s + p.t, 0) / n; for (let p = 1.4; p <= 3.61; p += 0.1) { const q = pts.map(z => z.s ** (1 / p)), mq = q.reduce((s, z) => s + z, 0) / n, sl = pts.reduce((s, z, d) => s + (z.t - mt) * (q[d] - mq), 0) / pts.reduce((s, z) => s + (z.t - mt) ** 2, 0); if (!(sl > 0)) continue; const t0 = mt - mq / sl, err = pts.reduce((s, z) => s + (z.s - (sl * Math.max(0, z.t - t0)) ** p) ** 2, 0) / n / 0.004 ** 2, w = Math.exp(-0.5 * (6 * err + ((p - 2.4) / 0.5) ** 2)); W += w; M1 += w * t0; V += w * t0 * t0; }
        // From behind, the first visible movement is late and shaky, so the farther back it had to be worked out, the wider the error.
        if (W > 0) put('takeaway', M1 / W, Math.hypot(Math.sqrt(Math.max(0, V / W - (M1 / W) ** 2)), floor, o.view === 'face_on' ? 0 : 0.35 * (pts[0].t - M1 / W)), 'hands'); else put('takeaway', t1, 0.06, 'hands'); }
      const start = events.takeaway!, to = Math.min(t1, start.timeS - Math.min(0.02, 0.5 * start.sdS)); out.still = { from: Math.max(first, to - 0.3), to }; put('address', Math.max(first, start.timeS - start.sdS), start.sdS, 'hands');
    }
  }
  if (!events.impact) { // no ball: where the clubhead or the hands come back to
    const C = (o.club ?? []).filter(p => p.x !== null && p.y !== null) as { t: number; x: number; y: number }[], c0 = out.still ? C.filter(p => p.t < out.still!.to + 0.03).pop() : undefined, back = c0 ? C.filter(p => p.t > tTop + 0.1 && p.t < peak.t + (front ? 0.12 : 0.3)) : [];
    const met = c0 && back.length > 5 ? meet(c0, back, S) : null; if (met) put('impact', met.t, met.sd, 'club');
    else { const W = span(peak.t - 0.06, peak.t + (front ? 0.1 : 0.3)); const r = rest; let t: number, sd = 0.012;
      if (o.view === 'face_on' && r) { const dir = Math.sign(peak.vx), c = W.find(p => dir * (p.x - r.x) >= 0.07) ?? peak; t = c.t; } // at impact the hands are 2 to 12 cm ahead of where they started
      else { const c = W.reduce((a, b) => b.y > a.y ? b : a); const drop = Math.max(0.5, peak.vy); t = c.t + 0.065 / drop; sd = Math.max(0.014, 0.035 / drop); } // the hands pass their lowest point a little before impact: about the same distance before in slow and fast swings, so a longer time in slow ones
      put('impact', t, sd, 'hands'); }
  }
  // Without a ball, the hit is only believed when the hands are seen a little past it and past their fastest moment: in a clip cut off on the way down, some late picture always looks like the hit.
  if (!o.impact && end < Math.max(events.impact!.timeS + 0.04, peak.t + 0.1)) { for (const n of all) delete events[n]; out.still = null; return none('the clip ends before the hit, or the hands were lost there'); }
  const hit = events.impact!.timeS;
  const high = top === null ? null : h.at(top), down = h.at(hit), fell = high && down ? (down.y - high.y) / S : null; // metres; a backswing on its own goes up, not down
  if (top !== null && (hit - top < 0.12 || (fell !== null && fell < 0.05))) { // no golfer gets down that fast, or without lowering the hands, so one of the two is wrong
    for (const n of ['address', 'takeaway', 'top'] as const) delete events[n]; out.still = null; if (!o.impact) delete events.impact; return none(hit - top < 0.12 ? 'the top and the hit came out too close together to be one swing' : 'the clip shows no downswing'); }
  // Lead arm level: wrist as high as the shoulder. This holds from any side, because only heights are used.
  const [far, deep] = o.view === 'face_on' ? [UNSURE, 0.02] : [1.8 * UNSURE, 0.04]; // from behind, the lead side is hidden and the arm points at the camera, which shifts its height in the picture
  const level = (a: number, b: number, up: boolean, last = false, vague = events.top?.sdS ?? 0.03): { t: number; sd: number } | null => {
    const P: { t: number; f: number; e: number }[] = [], s = up ? 1 : -1; for (let t = a; t <= b; t += DT) { const w = k.at('leadWrist', t), q = k.at('leadShoulder', t); if (w && q) P.push({ t, f: s * (w.y - q.y) / S, e: Math.hypot(far * LANDMARK_SD_M.wrist, far * LANDMARK_SD_M.shoulder, deep, w.sd / S, q.sd / S) }); }
    // The height may be off by a steady amount, so the crossing is found again for every likely amount. Where that amount leaves the arm just short of level, the moment it came closest stands in, known no better than the top is (vague), nor than the time it hung within a centimetre of there.
    const cross = (off: number) => { for (let n = last ? P.length - 1 : 1; last ? n > 0 : n < P.length; n += last ? -1 : 1) { const A = P[n - 1], B = P[n], p = A.f + off * A.e, q = B.f + off * B.e; if (B.t - A.t < 0.08 && p > 0 && q <= 0) return A.t + (B.t - A.t) * p / (p - q); } return null; };
    if (P.length < 3) return null; const near = up ? P.reduce((a, p) => p.f < a.f ? p : a) : P.reduce((a, p) => p.f > a.f ? p : a), hang = P.filter(p => Math.abs(p.f - near.f) < 0.01 && Math.abs(p.t - near.t) < 0.15).map(p => p.t), rest = hang.reduce((a, t) => a + t, 0) / hang.length, blur = vague ** 2 + hang.reduce((a, t) => a + (t - rest) ** 2, 0) / hang.length; let W = 0, all = 0, M = 0, V = 0; for (let z = -2.5; z <= 2.51; z += 0.25) { const c = cross(z), w = Math.exp(-z * z / 2), t = c ?? rest; all += w; M += w * t; V += w * (t * t + (c === null ? blur : 0)); if (c !== null) W += w; }
    if (!W) return null; const t = M / all, touch = Math.abs(near.f) < 1.96 * near.e ? Math.hypot((t - rest) / 1.96, Math.sqrt(blur)) : 0; // when an arm that only just touched level fits what was seen, the range has to reach that moment
    return { t, sd: W < (up && !last ? 0.9 : 0.5) * all ? Infinity : Math.max(touch, Math.sqrt(Math.max(0, V / all - t * t)), 0.003) }; };
  const arm = (n: EventName, r: ReturnType<typeof level>, why: string) => { if (r && r.sd <= 0.12) put(n, r.t, r.sd, 'body'); else missing[n] = r ? 'the lead arm stayed close to level, so there is no clear moment' : why; }, never = 'the lead arm was not seen reaching level';
  // The arm can be at its highest up to about a tenth of a second away from the moment the hands turn, so each search reaches that far past the top.
  if (top !== null) { arm('lead_arm_level_back', level(events.takeaway?.timeS ?? first, top + 0.1, true, true), never); arm('lead_arm_level_down', level(top - 0.1, hit, false), never); } else arm('lead_arm_level_down', level(first, hit, false, true), never);
  arm('lead_arm_level_through', level(hit, Math.min(end, hit + 0.5), true, false, 0.06), hit + 0.12 > end ? 'the clip ends too early' : never);
  // Club level: clubhead as high as the hands. Needs the clubhead.
  const club = (o.club ?? []).filter(p => p.x !== null && p.y !== null) as { t: number; x: number; y: number }[], shaft = (a: number, b: number, up: boolean, last: boolean) => { let was: { t: number; f: number } | null = null, r: number | null = null; for (const c of club) { if (c.t < a || c.t > b) continue; const q = h.at(c.t); if (!q) continue; const f = c.y - q.y; if (was && c.t - was.t < 0.05 && (up ? was.f > 0 && f <= 0 : was.f < 0 && f >= 0)) { r = was.t + (c.t - was.t) * was.f / (was.f - f); if (!last) break; } was = { t: c.t, f }; } return r; };
  const reach = (n: EventName, t: number | null) => { if (t !== null) put(n, t, 0.006, 'club', 'hands'); else missing[n] = club.length ? 'the clubhead was not seen there' : 'needs the clubhead path'; };
  reach('club_level_back', top === null ? null : shaft(events.takeaway?.timeS ?? first, top, true, false)); reach('club_level_down', shaft(tTop, hit, false, true)); reach('club_level_through', shaft(hit, hit + 0.3, true, false));
  // Finish: hands high, and still for a tenth of a second.
  const slow = Math.max(0.08 * peak.v, 0.15); let calm = -1; for (const p of span(hit + 0.12, end)) { const s = k.at('leadShoulder', p.t); if (p.v < slow && (!s || p.y * S < s.y + 0.25 * S)) { if (calm < 0) calm = p.t; if (p.t - calm > 0.1) break; } else calm = -1; }
  if (calm > 0) { const last = span(hit, calm).filter(p => p.v > 2.5 * slow).pop(); put('finish', calm, Math.max(0.05, last ? 0.6 * (calm - last.t) : 0), 'hands'); } else missing.finish = 'the clip ends before the golfer is still';
  return out;
}
/** When the clubhead comes back to where it stood at address. It is often lost in blur right there, so its path is carried across the hole, and the size of the hole goes into the error. */
function meet(c0: { x: number; y: number }, back: { t: number; x: number; y: number }[], S: number) {
  const s = shake(back), P = back.map((p, i) => ({ ...p, s: Math.max(s[i], 0.001 * S) })), miss = (p: { x: number; y: number }) => Math.hypot(p.x - c0.x, p.y - c0.y), a = P[0].t, b = P[P.length - 1].t; let best: { t: number; d: number; gap: number } | null = null;
  for (let t = a; t <= b; t += 0.0005) { const f = smoothAt(P, t); if (f && (!best || miss(f) < best.d)) best = { t, d: miss(f), gap: f.gap }; }
  return !best || best.gap > 0.05 || best.d > 0.35 * S || best.t < a + 0.001 || best.t > b - 0.002 ? null : { t: best.t, sd: Math.hypot(0.006, best.gap / 4) }; // never seen after the ball, or nowhere near it: the hands say it better
}
/** The moment the hands stop rising, close to a first answer. The downswing starts far harder than the backswing ends, which pulls a plain smooth curve early when pictures are few; a cubic does not have that pull. */
function turnBack(p: Sample[], t0: number) {
  const near = p.filter(q => Math.abs(q.t - t0) < 0.06), every = near.length > 1 ? (near[near.length - 1].t - near[0].t) / (near.length - 1) : 0.03, h = Math.max(0.05, 3.2 * every); let was: { t: number; v: number } | null = null, best: number | null = null;
  for (let t = t0 - 0.06; t < t0 + 0.09; t += 0.003) { const c = speedAt(p, t, t - h, t + h); if (!c) { was = null; continue; } if (was && was.v < 0 && c.vy >= 0) { const m = was.t + (t - was.t) * was.v / (was.v - c.vy); if (best === null || Math.abs(m - t0) < Math.abs(best - t0)) best = m; } was = { t, v: c.vy }; } return { t: best ?? t0, every }; // every = time between pictures there: with few of them the turn is known no better than about one and a half
}
