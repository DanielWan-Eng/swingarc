// Clips that were slowed down before we got them: finds repeated pictures, gives each kept picture its true time,
// and works out the slowdown when the clip also shows the swing at full speed. Pure functions, no video code.
import { analyseTiming, type RateFrom, type Timing } from './timing';
export interface Repeats {
  kind: 'none' | 'repeats' | 'unsure'; reason?: string; isNew: boolean[]; /** the same, but for every part of the file, not only the one kept */ fresh: boolean[]; /** new pictures per second of file time, null when unsure */ newFps: number | null;
  /** which new picture is on screen at each frame; a lost picture still uses up a number, so later ones do not move */ slot: number[];
  repeats: number; /** frames at another speed, left out */ leftOut: number; /** each picture was held for a changing number of frames */ uneven?: boolean;
}
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return !s.length ? NaN : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// [new pictures, frames]: 1 of 2 is every picture shown twice, 2 of 5 is 24 a second in a 60 fps file.
const PATTERNS = [[1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [2, 3], [3, 4], [4, 5], [5, 6], [2, 5], [3, 5], [5, 12]], NEAR = 5, SWITCH = 5;
const STATES = PATTERNS.flatMap(([n, of], k) => Array.from({ length: of }, (_, p) => ({ k, p, isNew: (p * n) % of < n }))), FIRST = PATTERNS.map((_, k) => STATES.findIndex(s => s.k === k));

/** diff[i] = mean absolute change in brightness (0 to 255) from the frame before. A repeat is almost zero while the frames on both sides of it are not;
 *  a still golfer has no such neighbours, so still frames are left undecided and follow the regular pattern found around them. */
export function findRepeats(diff: number[], timesS: number[]): Repeats {
  const N = diff.length, unsure = (reason: string): Repeats => ({ kind: 'unsure', reason, isNew: diff.map(() => true), fresh: diff.map(() => true), newFps: null, slot: diff.map((_, i) => i), repeats: 0, leftOut: 0 });
  if (N < 12) return unsure('too few frames to tell');
  const gap = median(timesS.slice(1).map((t, i) => t - timesS[i]).filter(g => g > 1e-6)), cell = [0]; // the frame's place in the file, counting lost frames
  for (let i = 1; i < N; i++) cell.push(cell[i - 1] + Math.round((timesS[i] - timesS[i - 1]) / gap));
  const M = cell[N - 1] + 1; if (M > 4 * N) return unsure('the file has long gaps between frames');
  const frameS = (timesS[N - 1] - timesS[0]) / (M - 1), says = new Int8Array(M), weight = new Float64Array(M); // says: 1 new, -1 repeat, 0 cannot tell
  const top = (a: number, b: number) => { let m = 0; for (let j = Math.max(1, a); j <= Math.min(N - 1, b); j++) m = Math.max(m, diff[j]); return m; };
  const beside = diff.map((_, i) => Math.min(top(i - NEAR, i - 1), top(i + 1, i + NEAR))), moves = Math.min(1, Math.max(0.3, 0.3 * [...beside].sort((x, y) => x - y)[Math.floor(0.95 * N)])); // only real movement counts, not flicker in a still scene
  for (let i = 1; i < N; i++) {
    const around = beside[i], c = cell[i]; if (around < moves) continue;
    says[c] = diff[i] <= 0.15 * around ? -1 : diff[i] >= moves && diff[i] >= 0.4 * around ? 1 : 0; weight[c] = Math.min(1, around);
  }
  // Cheapest run of patterns through the clip: each disagreement costs its weight, changing pattern costs SWITCH.
  const S = STATES.length, from = new Int16Array(M * S); let cost = STATES.map(s => 0.01 * PATTERNS[s.k][1]);
  const fee = (s: number, c: number) => says[c] && (says[c] > 0) !== STATES[s].isNew ? weight[c] : 0; cost = cost.map((x, s) => x + fee(s, 0));
  for (let c = 1; c < M; c++) {
    let b = 0; for (let s = 1; s < S; s++) if (cost[s] < cost[b]) b = s;
    cost = STATES.map((q, s) => { const of = PATTERNS[q.k][1], prev = FIRST[q.k] + (q.p + of - 1) % of, stay = cost[prev] <= cost[b] + SWITCH; from[c * S + s] = stay ? prev : b; return (stay ? cost[prev] : cost[b] + SWITCH) + fee(s, c); });
  }
  const path = new Int16Array(M); path[M - 1] = cost.indexOf(Math.min(...cost)); for (let c = M - 1; c > 0; c--) path[c - 1] = from[c * S + path[c]];
  // Two speeds in one file cannot share one time scale: keep the longest part that moves.
  const parts: { a: number; b: number; proof: number; wrong: number }[] = [];
  for (let c = 0; c < M; c++) {
    let p = parts[parts.length - 1]; const s = STATES[path[c]];
    if (!p || STATES[path[c - 1]].k !== s.k) parts.push(p = { a: c, b: c, proof: 0, wrong: 0 }); else if (from[c * S + path[c]] !== FIRST[s.k] + (s.p + PATTERNS[s.k][1] - 1) % PATTERNS[s.k][1]) p.wrong += 2;
    p.b = c; p.proof += says[c] ? weight[c] : 0; p.wrong += fee(path[c], c);
  }
  const moving = parts.filter(p => p.proof >= 8); if (!moving.length) return unsure('the picture hardly changes, so repeats cannot be told from a still scene');
  const main = moving.reduce((x, y) => y.b - y.a > x.b - x.a ? y : x); if (main.wrong > 0.15 * main.proof) return findHolds(diff, cell, frameS) ?? unsure('the repeated pictures follow no regular pattern');
  const [n, of] = PATTERNS[STATES[path[main.a]].k], count = new Int32Array(M); for (let c = main.a, k = -1; c <= main.b; c++) { if (STATES[path[c]].isNew) k++; count[c] = Math.max(0, k); }
  let last = -1, leftOut = 0; const isNew: boolean[] = [], shown: boolean[] = [], slot: number[] = [];
  for (let i = 0; i < N; i++) {
    const c = cell[i], inside = c >= main.a && c <= main.b; if (!inside) leftOut++;
    const seen = !i || c !== cell[i - 1] && (says[c] ? says[c] > 0 : STATES[path[c]].isNew), fresh = inside && seen && count[c] > last; if (fresh) last = count[c]; shown.push(seen);
    isNew.push(fresh); slot.push(inside ? count[c] : -1);
  }
  const repeats = N - leftOut - isNew.filter(Boolean).length;
  return { kind: n < of ? 'repeats' : 'none', isNew, fresh: shown, newFps: n / of / frameS, slot, repeats, leftOut };
}

/** Slow motion made by holding every picture for a while, not always equally long (6, 6, 6, 8 frames). Null unless nearly every hold is about as long as the others. */
function findHolds(diff: number[], cell: number[], frameS: number): Repeats | null {
  const N = diff.length, R = 10, high = [...diff].sort((a, b) => a - b)[Math.floor(0.97 * N)], jump = diff.flatMap((d, i) => { if (!i || d < Math.max(0.3, 0.15 * high)) return []; let m = 0; for (let j = Math.max(1, i - R); j <= Math.min(N - 1, i + R); j++) m = Math.max(m, diff[j]); return d >= 0.4 * m ? [i] : []; });
  const gaps = jump.slice(1).map((j, k) => cell[j] - cell[jump[k]]), usual = median(gaps); if (gaps.length < 12 || usual < 3) return null;
  const like = (g: number) => g >= 0.6 * usual && g <= 1.45 * usual; let best = { a: 0, b: -1 }, a = 0; for (let k = 0; k <= gaps.length; k++) if (k === gaps.length || !like(gaps[k])) { if (k - 1 - a > best.b - best.a) best = { a, b: k - 1 }; a = k + 1; }
  const run = jump.slice(best.a, best.b + 2); if (run.length < 12 || run.length < 0.7 * jump.length) return null;
  const from = run[0], to = run[run.length - 1], hold = (cell[to] - cell[from]) / (run.length - 1), at = new Map(run.map((j, k) => [j, k])), n = diff.map((_, i) => i < from ? Math.floor((cell[i] - cell[from]) / hold) : i > to ? run.length - 1 + Math.floor((cell[i] - cell[to]) / hold) : -1); // where nothing moves, the same beat goes on
  let k = -1; for (let i = from; i <= to; i++) n[i] = k = at.get(i) ?? k; const first = n[0], slot = n.map(x => x - first), isNew = slot.map((x, i) => !i || x > slot[i - 1]);
  return { kind: 'repeats', isNew, fresh: isNew, newFps: 1 / (hold * frameS), slot, repeats: isNew.filter(x => !x).length, leftOut: 0, uneven: true };
}
/** True time of each kept picture = its number / the rate it was filmed at. Null when the repeats are unclear. */
export function retime(fileS: number[], r: Repeats, captureFps: number): { timesS: number[]; fileTimesS: number[]; slowdown: number } | null {
  if (r.newFps === null || !(captureFps > 0)) return null;
  const keep = r.isNew.flatMap((x, i) => x ? [i] : []), first = r.slot[keep[0]];
  return { timesS: keep.map(i => (r.slot[i] - first) / captureFps), fileTimesS: keep.map(i => fileS[i]), slowdown: captureFps / r.newFps };
}

export interface Picture { t: number; g: Float32Array } // time in the file, small grey picture (0 to 255), repeats already removed
export type Slowdown = { slowdown: number; /** one standard deviation */ sd: number; pairs: number; /** file time between the two versions */ splitS: number; slowIsAfter: boolean } | { slowdown: null; reason: string };
/** Matches each full-speed picture to its twin in the slow part, then fits slow time against full-speed time with a straight line.
 *  Two different swings fail: the twins look different, or the times do not fall on one line. */
export function findSlowdown(p: Picture[]): Slowdown {
  const no = (reason: string): Slowdown => ({ slowdown: null, reason }), N = p.length; if (N < 40) return no('too few pictures to compare');
  const dist = (a: number, b: number) => { const x = p[a].g, y = p[b].g; let s = 0; for (let i = 0; i < x.length; i++) s += Math.abs(x[i] - y[i]); return s / x.length; };
  const step = p.map((_, i) => i ? dist(i, i - 1) : 0), gap = median(p.slice(1).map((q, i) => q.t - p[i].t));
  const cut = (i: number) => step[i] > 3 * (step[i - 1] ?? 0) && step[i] > 3 * (step[i + 1] ?? 0);
  // The full-speed swing changes most from picture to picture, so its frames lead this list.
  const quick = p.map((_, i) => i).filter(i => i > 0 && !cut(i)).sort((a, b) => step[b] - step[a]).slice(0, 150), most = step[quick[0]]; if (!(most > 0.5)) return no('the picture hardly changes');
  const pairs = quick.filter(i => step[i] > 0.15 * most).map(i => { let j = -1, d = Infinity; for (let k = 0; k < N; k++) if (Math.abs(p[k].t - p[i].t) > 0.25) { const e = dist(i, k); if (e < d) { d = e; j = k; } } return { i, j, x: p[i].t, y: j < 0 ? NaN : p[j].t }; }).filter(q => q.j >= 0).sort((a, b) => a.x - b.x);
  const tol = 1.5 * gap; let best = { n: 0, k: 0, a: 0 };
  for (let u = 0; u < pairs.length; u++) for (let v = u + 1; v < pairs.length; v++) {
    const dx = pairs[v].x - pairs[u].x, k = (pairs[v].y - pairs[u].y) / dx; if (dx < 0.1 || k < 1.5 || k > 40) continue;
    const a = pairs[u].y - k * pairs[u].x; let n = 0; for (const q of pairs) if (Math.abs(q.y - a - k * q.x) < tol) n++; if (n > best.n) best = { n, k, a };
  }
  const NONE = 'no part of this video repeats another part more slowly', on = pairs.filter(q => Math.abs(q.y - best.a - best.k * q.x) < tol); if (on.length < 12) return no(NONE);
  const x0 = on[0].x, x1 = on[on.length - 1].x, near = pairs.filter(q => q.x > x0 - 0.25 && q.x < x1 + 0.25); if (on.length < 0.7 * near.length) return no('the two parts do not move in step, so they look like different swings');
  // Every moving full-speed picture, placed between slow pictures by how alike its neighbours are.
  let fit: { x: number; y: number; like: number }[] = [];
  for (let i = 1; i < N; i++) {
    if (p[i].t < x0 || p[i].t > x1 || step[i] < 0.1 * most || cut(i)) continue; const want = best.a + best.k * p[i].t; let j = 0; for (let k = 1; k < N; k++) if (Math.abs(p[k].t - want) < Math.abs(p[j].t - want)) j = k;
    let m = -1, d = Infinity; for (let k = Math.max(1, j - 4); k <= Math.min(N - 2, j + 4); k++) { const e = dist(i, k); if (e < d) { d = e; m = k; } } if (m < 0) continue;
    const l = dist(i, m - 1) ** 2, r = dist(i, m + 1) ** 2, c = d * d, bend = l - 2 * c + r; fit.push({ x: p[i].t, y: p[m].t + (bend > 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / bend)) : 0) * gap, like: d / step[i] });
  }
  const line = (q: typeof fit) => { const n = q.length, mx = q.reduce((s, o) => s + o.x, 0) / n, my = q.reduce((s, o) => s + o.y, 0) / n, sxx = q.reduce((s, o) => s + (o.x - mx) ** 2, 0), k = q.reduce((s, o) => s + (o.x - mx) * (o.y - my), 0) / sxx, off = q.map(o => o.y - my - k * (o.x - mx)), rms = Math.sqrt(off.reduce((s, o) => s + o * o, 0) / Math.max(1, n - 2)); return { k, off, rms, sd: Math.max(rms, 0.05 * gap) / Math.sqrt(sxx) }; };
  if (fit.length < 12) return no('too few matching pictures'); const all = fit.length, l0 = line(fit), lim = Math.max(0.3 * gap, 4 * median(l0.off.map(Math.abs))); fit = fit.filter((_, i) => Math.abs(l0.off[i]) < lim);
  if (fit.length < 12 || fit.length < 0.7 * all) return no('too few matching pictures'); const l = line(fit);
  if (median(fit.map(q => q.like)) > 0.35) return no('the matching pictures look too different, so these are probably two different swings');
  if (l.rms > 0.6 * gap) return no('the two parts drift out of step, so these are probably two different swings');
  const y0 = Math.min(...fit.map(q => q.y)), y1 = Math.max(...fit.map(q => q.y)), after = y0 > x1; if (!after && y1 > x0) return no(NONE);
  const [a, b] = after ? [x1, y0] : [y1, x0]; let s = -1; p.forEach((q, i) => { if (i && q.t > a && q.t <= b && (s < 0 || step[i] > step[s])) s = i; }); // the join is the biggest change between them
  return { slowdown: l.k, sd: l.sd, pairs: fit.length, splitS: s < 0 ? b : p[s].t, slowIsAfter: after };
}

export interface Scan { timesS: number[]; repeats: Repeats; slowdown: Slowdown; /** filmed rate worked out from the video's own full-speed part, null if it has none */ fps: number | null; fpsSd: number | null }
/** Reads one pass over the file: difference scores and small grey pictures. With both versions in the file, only the slow one is kept. */
export function readScan(timesS: number[], diff: number[], small: Float32Array[]): Scan {
  const all = findRepeats(diff, timesS), slowdown: Slowdown = small.length < diff.length ? { slowdown: null, reason: 'the video is too long to search for a full-speed part' } : findSlowdown(timesS.flatMap((t, i) => all.fresh[i] ? [{ t, g: small[i] }] : []));
  if (slowdown.slowdown === null) return { timesS, repeats: all, slowdown, fps: null, fpsSd: null };
  const cut = timesS.findIndex(t => t >= slowdown.splitS - 1e-6), [a, b] = slowdown.slowIsAfter ? [cut, timesS.length] : [0, cut], r = findRepeats(diff.slice(a, b), timesS.slice(a, b)), wide = <T,>(q: T[], x: T): T[] => [...Array(a).fill(x), ...q, ...Array(timesS.length - b).fill(x)];
  const repeats = { ...r, isNew: wide(r.isNew, false), fresh: all.fresh, slot: wide(r.slot, -1), leftOut: r.leftOut + timesS.length - (b - a) };
  return { timesS, repeats, slowdown, fps: r.newFps && r.newFps * slowdown.slowdown, fpsSd: r.newFps && r.newFps * slowdown.sd };
}
export interface Slowed { /** plainly slow motion, but nobody said how slow, so no time in it is real */ unknown?: boolean; newFps: number; slowdown: number; repeats: number; leftOut: number; notes: string[] }
/** Puts the file on the true clock. When that is not safe the file's own times stay, ball speed is refused, and `timing.refused` says why. */
export function applyRate(s: Scan, captureFps: number, rateFrom: Exclude<RateFrom, 'file'>): { timing: Timing; timesS: number[]; fileTimesS: number[]; slowed: Slowed | null } {
  const { repeats: r, timesS: fileS } = s, fps = Math.round(captureFps), refuse = (refused: string) => ({ timing: { ...analyseTiming(fileS), ballSpeedPossible: false, refused }, timesS: fileS, fileTimesS: fileS, slowed: null });
  const q = retime(fileS, r, captureFps); if (!q || r.newFps === null || q.timesS.length < 2) return refuse(`could not tell which pictures are repeats (${r.reason ?? 'no usable rate'}), so ${fps} fps was not used`);
  if (r.uneven && captureFps >= 115) return refuse(`the pictures are held for uneven times, so ${fps} fps cannot be trusted for speeds`);
  if (q.slowdown < 0.98) return refuse(`the file shows ${Math.round(r.newFps)} new pictures a second, more than the ${fps} given`);
  const notes = [`plays ${q.slowdown.toFixed(2)} times slower than real life if filmed at ${fps} fps`]; if (r.repeats) notes.push(`${r.repeats} repeated pictures removed`); if (r.leftOut) notes.push(`${r.leftOut} frames at another speed left out`);
  if (s.fps && Math.abs(captureFps / s.fps - 1) > 0.03) notes.push(`the full-speed part of this video looks like ${Math.round(s.fps)} fps, not ${fps}`);
  return { timing: { ...analyseTiming(q.timesS, { captureFps, rateFrom }), timeScale: 1 / q.slowdown }, timesS: q.timesS, fileTimesS: q.fileTimesS, slowed: { newFps: r.newFps, slowdown: q.slowdown, repeats: r.repeats, leftOut: r.leftOut, notes } };
}
const SLOWEST = 20; // no camera films slower than this, so fewer different pictures a second means slow motion
/** No rate was given, but the file shows its pictures more than once, as TV and YouTube copies do. The copies go and real time stays: left in, the hands seem to stop and jump.
 *  Null when there are none, when it is unclear, or when the file mixes speeds. */
export function dropRepeats(s: Scan): { timing: Timing; timesS: number[]; fileTimesS: number[]; slowed: Slowed } | null {
  const r = s.repeats; if (r.kind !== 'repeats' || r.newFps === null || r.leftOut > 0.03 * s.timesS.length) return null; const q = retime(s.timesS, r, r.newFps); if (!q || q.timesS.length < 2) return null;
  const t0 = q.fileTimesS[0], timesS = q.timesS.map(t => t + t0); return { timing: analyseTiming(timesS), timesS, fileTimesS: q.fileTimesS, slowed: { newFps: r.newFps, unknown: r.newFps < SLOWEST, slowdown: 1, repeats: r.repeats, leftOut: r.leftOut, notes: [`only ${r.newFps.toFixed(0)} pictures a second are different: ${r.repeats} repeats removed`] } };
}
/** Ordinary rates (25, 30, 50, 60) are what slow motion is saved as, so the page must ask. Real slow motion is 115 or more. */
export const looksSlowed = (t: Timing) => t.medianFps < 115;
