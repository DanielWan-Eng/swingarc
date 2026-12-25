import type { ClipResult } from '../engine/analyseClip';
import { MPH, YD } from '../engine/flight/fly';
import { overlayScale, smoothTrail, trimHooks, type Card, type ClubSample, type Scene } from './overlay';
/** Turns results into what the graphics need. Cards go to the side the club and ball use least, so they never cover the shot. */
export function buildScene(r: ClipResult, width: number, height: number): Scene {
  const m = r.analysis.metrics, impactT = r.fit?.impactTimeS ?? Infinity, mpp = r.analysis.calibration?.metresPerPixel ?? 0;
  const pts = r.club.flatMap((p, i) => p.x === null ? [] : [{ t: p.t, x: p.x, y: p.y!, gap: i > 0 && r.club[i - 1].x === null }]), n = 2;
  const speed = pts.map((_, i) => { let u = i, v = i; while (u > 0 && i - u < n && !pts[u].gap) u--; while (v < pts.length - 1 && v - i < n && !pts[v + 1].gap) v++; const a = pts[u], b = pts[v]; return Math.hypot(b.x - a.x, b.y - a.y) / Math.max(1e-6, b.t - a.t) * (mpp || 1); });
  let top = -Infinity, slow = Infinity; pts.forEach((p, i) => { if (p.t > impactT - 0.42 && p.t < impactT - 0.16 && speed[i] < slow) { slow = speed[i]; top = p.t; } });
  pts.forEach((p, i) => { if (p.gap && p.t > impactT - 0.4 && pts[i - 1]?.t < impactT - 0.16 && p.t - pts[i - 1].t > 0.05) top = pts[i - 1].t; }); // the top itself was out of the picture
  const moving = pts.findIndex((_, i) => speed[i] > 0.04 * Math.max(...speed)), club: ClubSample[] = pts.map((p, i) => ({ ...p, speed: speed[i], phase: (p.t <= top ? 'back' : 'down') as 'back' | 'down' })).slice(Math.max(0, moving));
  const last = r.ball.length ? r.ball[r.ball.length - 1].t : impactT, cards: Card[] = [], half = (k: string) => (m[k].high! - m[k].low!) / 2;
  const add = (id: string, title: string, k: number, unit: string, digits: number, at: number, range = false) => { const q = m[id]; if (q.value !== null) cards.push({ id: id === 'carry' ? 'carry' : id, title, value: (q.value * k).toFixed(digits), unit, label: q.label as Card['label'], at, ...(range && { range: `± ${Math.round(half(id) * k)}` }) }); };
  add('clubSpeed', 'CLUB SPEED', 1 / MPH, 'mph', 0, impactT); add('ballSpeed', 'BALL SPEED', 1 / MPH, 'mph', 0, last); add('launchAngle', 'LAUNCH ANGLE', 1, '°', 1, last + 0.02); add('carry', 'CARRY', 1 / YD, 'yd', 0, last + 0.05, true);
  const all = [...club, ...r.ball], left = all.filter(p => p.x < 350 * width / 1920).length, right = all.filter(p => p.x > width - 350 * width / 1920).length;
  const fl = r.analysis.flight;
  return { width, height, club: smoothTrail(trimHooks(club), 3, 55 * overlayScale(width, height)), ball: r.ball, ballExit: r.fit ? t => { const q = r.fit!.predict(t); return { x: q.u, y: q.v }; } : null, impactT, cards, flight: fl && { path: fl.path.map(p => ({ x: p.p[0], y: p.p[1] })), carryYd: fl.carryYd, apexYd: fl.apexYd }, side: left <= right ? 'left' : 'right', maxSpeed: Math.max(1, ...club.map(c => c.speed)) };
}
