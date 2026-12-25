// Finds the clubhead through the whole swing with no hand marks. Small pictures first (coarse.ts) to know roughly where it is, then an
// exact fit of the blurred head in finer pictures (fit.ts). Nothing is filled in: a frame without a clear head is null, with the reason.
import { coarsePass } from './find/coarse';
import { fitHead, pane, type Fit } from './find/fit';
import { others } from './find/moving';
import { fitHead as outline } from './find/outline';
import { clean, shrink, toFilm } from './find/steady';
export interface ClubFrame { t: number; /** middle of the clubhead, middle of the exposure, in the picture as filmed */ x: number | null; y: number | null; /** one standard error of x and of y, pixels */ sd: number | null; /** 0 to 1 */ confidence: number; /** where the head was as the shutter opened and closed */ ends: [{ x: number; y: number }, { x: number; y: number }] | null; reason?: string }
export interface ClubTrack { frames: ClubFrame[]; ball: { x: number; y: number; d: number } | null; /** last frame with the ball at rest */ impactFrame: number | null; /** share of the time between frames that the shutter was open, from the streaks */ shutterShare: number | null; reason?: string }
export interface ClubOptions { /** resting ball in full-size pixels, if known */ ball?: { x: number; y: number; d: number } | null; /** when it was hit, on the clock of the frames, if known */ impactS?: number | null; /** places marked by hand, full-size pixels. Not needed: they only steer the path where it went wrong, and are never handed back as measured */ marks?: { t: number; x: number; y: number }[] }
interface Dot { i: number; t: number; x: number; y: number; w: number }
const LOST = 'no clubhead could be followed to the ball';
const middle = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
/** Smooth curve through the nearby points, leaving out point `skip`: place and speed (per second) at time t. Points that disagree lose their say. */
function curve(P: Dot[], t: number, reach: number, skip = -1): { x: number; y: number; vx: number; vy: number; n: number; spread: number } | null {
  const N = P.filter(p => p.i !== skip && Math.abs(p.t - t) <= reach), L = N.filter(p => p.t < t).length, R = N.length - L; if (N.length < 3 || (skip >= 0 && (!L || !R) && N.length < 4)) return null;
  const q = N.length >= 7 && Math.min(L, R) >= 2 ? 4 : N.length >= 4 ? 3 : 2; let w = N.map(p => p.w), cx: number[] = [], cy: number[] = [], res: number[] = [];
  for (let it = 0; it < 4; it++) {
    const A = Array.from({ length: q }, () => new Array<number>(q + 2).fill(0)); N.forEach((p, j) => { const u = (p.t - t) / reach, b = [1, u, u * u, u * u * u], W = w[j] * (1 - 0.7 * u * u); for (let r = 0; r < q; r++) { for (let c = 0; c < q; c++) A[r][c] += W * b[r] * b[c]; A[r][q] += W * b[r] * p.x; A[r][q + 1] += W * b[r] * p.y; } });
    for (let r = 0; r < q; r++) { A[r][r] += 1e-9; let m = r; for (let k = r + 1; k < q; k++) if (Math.abs(A[k][r]) > Math.abs(A[m][r])) m = k; [A[r], A[m]] = [A[m], A[r]]; for (let k = 0; k < q; k++) if (k !== r) { const f = A[k][r] / A[r][r]; for (let c = r; c < q + 2; c++) A[k][c] -= f * A[r][c]; } }
    cx = A.map((r, k) => r[q] / r[k]); cy = A.map((r, k) => r[q + 1] / r[k]); const at = (c: number[], u: number) => c.reduce((s, v, k) => s + v * u ** k, 0);
    res = N.map(p => { const u = (p.t - t) / reach; return Math.hypot(p.x - at(cx, u), p.y - at(cy, u)); }); const s = Math.max(0.35, 1.2 * middle(res)); w = N.map((p, j) => { const z = res[j] / (4 * s); return p.w * (z < 1 ? (1 - z * z) ** 2 : 1e-4); });
  }
  return { x: cx[0], y: cy[0], vx: cx[1] / reach, vy: cy[1] / reach, n: N.length, spread: middle(res) };
}
export function trackClub(input: Iterable<{ t: number; gray: ArrayLike<number> }>, W: number, H: number, o: ClubOptions = {}): ClubTrack {
  const k = Math.max(1, Math.round(Math.max(W, H) / 1000)), times: number[] = [], fine: Uint8Array[] = [], small: Uint8Array[] = []; let w = 0, h = 0, cw = 0, ch = 0;
  for (const f of input) { const a = shrink(f.gray, W, H, k), b = shrink(a.p, a.w, a.h, 2); w = a.w; h = a.h; cw = b.w; ch = b.h; times.push(f.t); fine.push(a.p); small.push(b.p); }
  const n = times.length, empty = (reason: string): ClubTrack => ({ frames: times.map(t => ({ t, x: null, y: null, sd: null, confidence: 0, ends: null, reason })), ball: null, impactFrame: null, shutterShare: null, reason });
  if (n < 24) return empty('the clip is too short to follow the club');
  const full = 2 * k, B0 = o.ball ? { x: (o.ball.x + 0.5) / full - 0.5, y: (o.ball.y + 0.5) / full - 0.5, d: o.ball.d / full } : null;
  const C = coarsePass(small, times, cw, ch, { ball: B0, impactS: o.impactS, marks: o.marks?.map(m => ({ i: times.reduce((b, t, i) => Math.abs(t - m.t) < Math.abs(times[b] - m.t) ? i : b, 0), x: (m.x + 0.5) / full - 0.5, y: (m.y + 0.5) / full - 0.5 })) }), { hit, shake, glow, fast, fps } = C; if (!hit) return empty('no resting ball that leaves was found, so the moment of the hit is unknown');
  const lost = !C.nodes.length;
  const ball = { x: (hit.x + 0.5) * full - 0.5, y: (hit.y + 0.5) * full - 0.5, d: hit.d * full }, dF = hit.d * 2, dt = 1 / fps;
  let dots: Dot[] = C.nodes.map(p => ({ i: p.i, t: times[p.i], x: p.x * 2 + 0.5, y: p.y * 2 + 0.5, w: 1 }));
  const reach = (i: number) => (fast[i] ? (dt > 0.006 ? 4.2 : 5.5) : 9) * Math.max(dt, 1 / 240), sideOf = (t: number) => t <= times[hit.last] + dt / 2, runs = () => [dots.filter(p => sideOf(p.t)), dots.filter(p => !sideOf(p.t))]; // the hit jolts the head, so no curve runs across it
  const near = (i: number, skip = -1) => { const D = runs()[sideOf(times[i]) ? 0 : 1], q = D.filter(p => p.i !== skip), a = q.filter(p => p.i < i).pop(), b = q.find(p => p.i > i), gap = a && b ? b.i - a.i : a || b ? 2 * Math.abs((a ?? b)!.i - i) : 99; if (gap > Math.max(6, 0.055 * fps)) return null; return curve(q, times[i], reach(i) * (gap > 6 ? 2 : 1)); };
  const panes = new Map<number, ReturnType<typeof pane>>();
  const look = (i: number, x: number, y: number, half: number) => {
    const x0 = Math.max(0, Math.floor(x - half)), y0 = Math.max(0, Math.floor(y - half)), pw = Math.min(w, Math.ceil(x + half)) - x0, ph = Math.min(h, Math.ceil(y + half)) - y0; if (pw < 8 || ph < 8) return null;
    const cut = (j: number) => clean(fine[j], w, h, shake[j], glow[j], 2, x0, y0, pw, ph), p = pane(cut(i), others(i, n, fps, fast[i], hit.last).map(cut), x0, y0, pw, ph); panes.set(i, p); return p;
  };
  const fits: (Fit & { vx: number; vy: number } | null)[] = times.map(() => null); let shape = (_: number) => ({ r: 0.75 * dF, half: 0.95 * dF }), smear = 0.3, share: number | null = null;
  /** Everything needed to place the head in frame i: where to look, which way it goes, how fast (per frame). */
  const setup = (i: number, skip: boolean) => {
    const own = dots.find(p => p.i === i), g = near(i, skip ? i : -1) ?? (own && near(i)); if (!g) return null;
    const vx = g.vx * dt, vy = g.vy * dt, v = Math.hypot(vx, vy), ux = v > 0.05 ? vx / v : 1, uy = v > 0.05 ? vy / v : 0, at = own && Math.hypot(own.x - g.x, own.y - g.y) < 0.4 * v + dF ? { x: (own.x + g.x) / 2, y: (own.y + g.y) / 2 } : g, z = shape(i);
    if (at.x < 0 || at.y < 0 || at.x > w - 1 || at.y > h - 1) return null; const P = look(i, at.x, at.y, 3 * z.half + Math.max(0.5, smear) * v + 0.4 * v + 6); if (!P) return null;
    const a = near(Math.max(0, i - 2)), b = near(Math.min(n - 1, i + 2)), turn = a && b ? a.vx * b.vy - a.vy * b.vx : 0, inner = a && v > 0.5 * dF && Math.abs(turn) > 0.03 * (a.vx ** 2 + a.vy ** 2) ? Math.sign(turn) : 0; // the hands are on the inside of the bend
    return { P, at: { x: at.x, y: at.y }, vx, vy, v, ux, uy, inner, z };
  };
  const pass = (known: boolean) => {
    for (let i = 0; i < n; i++) {
      const q = setup(i, known); fits[i] = null; if (!q) continue; const { v } = q;
      const f = fitHead(q.P, { ...q.at, ...q.z, long: Math.max(1, smear * v) }, q.ux, q.uy, q.inner, known ? { along: 0.15 * v + 2, across: 0.05 * v + 2 } : { along: 0.35 * v + 0.35 * dF, across: 0.12 * v + 0.35 * dF }, { size: known, smear: known }); if (f && f.clear > 1.5 && f.share > 0.3 && f.cost < -30) fits[i] = { ...f, vx: q.vx, vy: q.vy };
    }
    dots = fits.flatMap((f, i) => f ? [{ i, t: times[i], x: f.x, y: f.y, w: 1 / (f.sd ** 2 + 0.3) }] : []);
  };
  pass(false);
  // The head keeps its size from frame to frame and the shutter stays open for the same share of every frame: learn both from all frames together, then place it again.
  const good = fits.flatMap((f, i) => f && f.clear > 2 && f.share > 0.5 ? [{ i, r: f.r, half: f.half, v: Math.hypot(f.vx, f.vy) }] : []);
  if (good.length >= 8) {
    const learn = (G: { i: number; r: number; half: number }[]) => (i: number) => { const q = [...G].sort((a, b) => Math.abs(a.i - i) - Math.abs(b.i - i)).slice(0, 9); return { r: middle(q.map(p => p.r)), half: middle(q.map(p => p.half)) }; }; shape = learn(good);
    const able = good.filter(g => fast[g.i] && g.v > 0.6 * dF).sort((a, b) => b.v - a.v), quick = able.filter((_, j) => able.length <= 16 || Math.floor(j * 16 / able.length) !== Math.floor((j - 1) * 16 / able.length)); // slow and fast ones alike
    if (quick.length >= 6) {
      const S = quick.map(g => setup(g.i, false)).filter(q => q !== null), tries = [0.05, 0.15, 0.25, 0.35, 0.5, 0.65, 0.8, 0.95].map(s => { const F = S.map(q => fitHead(q.P, { ...q.at, ...q.z, long: Math.max(1, s * q.v) }, q.ux, q.uy, q.inner, { along: 0.15 * q.v + 2, across: 3 }, { size: false, smear: true })), ok = F.filter(f => f !== null), one = { r: middle(ok.map(f => f.r)), half: middle(ok.map(f => f.half)) }; // with one size for all frames, only the right smear suits slow and fast frames alike
        return { s, F, cost: S.map((q, j) => { const f = F[j]; return f ? Math.min(0, fitHead(q.P, { x: f.x, y: f.y, ...one, long: f.long }, q.ux, q.uy, q.inner, { along: 2, across: 1 }, { size: true, smear: true })?.cost ?? 0) : 0; }) }; });
      const best = S.map((_, j) => Math.min(-1, ...tries.map(q => q.cost[j]))), worth = (q: typeof tries[0]) => q.cost.reduce((c, v, j) => c + v / best[j], 0); // every frame has the same say, however strong its contrast
      const top = tries.reduce((a, b) => worth(b) > worth(a) ? b : a); smear = top.s; share = tries.some(q => Math.abs(q.s - top.s) > 0.22 && worth(q) > 0.97 * worth(top)) ? null : top.s; /* if quite another smear fits as well, do not claim to know it */ const G2 = top.F.flatMap((f, j) => f && f.share > 0.5 ? [{ i: quick[j].i, r: f.r, half: f.half }] : []), rest = good.filter(g => !G2.some(q => q.i === g.i) && g.v < dF); if (G2.length > 4) shape = learn([...G2, ...rest]);
    }
  }
  pass(true);
  // The drawing is hard to fool but sits a little off a head that is half shine and half shadow. The outline of the same change (outline.ts) does not, as long as the two roughly agree and the outline is of one piece.
  const dB = o.ball ? o.ball.d / k : dF, shave = Math.max(1, Math.min(3, Math.round(0.26 * dB))), neat = new Set<number>();
  // Cut by the edge of the picture: what is left of the head, or the shaft, gives a wrong place. Never shown, and never used to vouch for other frames.
  const cut = new Set<number>(), atEdge = (f: Fit) => { const m = 0.8 * f.half + 0.4 * f.long; return f.x < m || f.y < m || f.x > w - 1 - m || f.y > h - 1 - m; };
  fits.forEach((f, i) => {
    if (f && atEdge(f)) { cut.add(i); return; } const P = panes.get(i); if (!f || !P) return; const v = Math.hypot(f.vx, f.vy) || 1, N = Array.from(P.noise).sort((a, b) => a - b)[P.noise.length >> 1] / 1.5;
    const q = outline({ D: P.now.map((a, j) => a - P.back[j]), N, x0: P.x0, y0: P.y0, w: P.w, h: P.h, W: w, H: h }, f.x, f.y, 1.05 * dB, shave, Math.min(smear * v, f.long), f.vx / v, f.vy / v); if (!q) return; if (q.open) { cut.add(i); return; } // the head is the far end of the club, so nothing that moves should run on from it to the edge
    const gap = Math.hypot(q.x - f.x, q.y - f.y) / dB;
    if (gap > 0.72 || q.doubt > 0.1 * dB) return; f.x = q.x; f.y = q.y; f.sd = Math.hypot(0.4, 0.12 * gap * dB, q.doubt); neat.add(i);
  });
  fits.forEach((f, i) => { if (f && atEdge(f)) cut.add(i); }); dots = fits.flatMap((f, i) => f && !cut.has(i) ? [{ i, t: times[i], x: f.x, y: f.y, w: (neat.has(i) ? 1 : 0.2) / (f.sd ** 2 + 0.3) }] : []);
  const frames = times.map((t, i): ClubFrame => {
    const f = fits[i], none = (reason: string): ClubFrame => ({ t, x: null, y: null, sd: null, confidence: 0, ends: null, reason });
    if (lost) return none(LOST);
    if (!f) { const g = near(i), seen = dots.length ? dots : [{ i: hit.last }], by = [[...dots].reverse().find(p => p.i < i), dots.find(p => p.i > i)], edge = by[0] && by[1] && by.some(p => { const c = near(p!.i), m = dF + 2.5 * (c ? Math.hypot(c.vx, c.vy) * dt : 0); return p!.x < m || p!.y < m || p!.x > w - m || p!.y > h - m; }); if (!g && edge) return none('the clubhead is outside the picture'); if (g && (g.x < dF / 2 || g.y < dF / 2 || g.x > w - dF / 2 || g.y > h - dF / 2)) return none('the clubhead is outside the picture'); return none(i < seen[0].i ? 'the clubhead was not picked up this early: out of the picture, hidden, or too still' : i > seen[seen.length - 1].i ? 'the clubhead was lost after the hit' : 'the clubhead is hidden or too faint here'); }
    if (cut.has(i)) return none('the clubhead is cut by the edge of the picture, or outside it with only the shaft in view');
    const g = curve(runs()[sideOf(t) ? 0 : 1], t, reach(i), i), v = Math.hypot(f.vx, f.vy), off = g ? Math.hypot(g.x - f.x, g.y - f.y) : 0.5 * dF, limit = 0.25 * dF + 0.12 * v + 1.5; const g2 = curve(dots, t, reach(i) * (fps < 180 ? 1 : 0.8), i), across = (c: typeof g) => c && v > 0.5 * dF ? Math.abs((f.x - c.x) * f.vy - (f.y - c.y) * f.vx) / v : 0, aside = g ? Math.min(across(g), across(g2)) : across(g2); // the track bends smoothly even through the hit, only its speed jumps; but a wrong track after the hit must not cost the right one before it
    if (off > 2 * limit || aside > 0.35 * dF + 0.05 * v) return none('what moves here does not fit the path of the clubhead');
    const sd = k * (neat.has(i) ? Math.hypot(0.3, 0.8 * off, f.sd, 0.02 * v, 0.04 * dB) : Math.hypot(0.6, 0.8 * off, 1.5 * f.sd, 0.03 * v, 0.2 * dB)) // set on 35 made-up shots, held 95% on 35 others
      , p = toFilm(shake[i], w, h, f.x, f.y, 2), out = (x: number) => (x + 0.5) * k - 0.5, half = share === null ? null : share * k / 2;
    const confidence = Math.max(0.02, Math.min(0.99, (1 - off / (2 * limit)) * Math.min(1, f.clear / 4) ** 0.5 * Math.min(1, f.share / 0.7) ** 0.5));
    if (confidence < 0.15) return none('something moves here, but it is too unsure that it is the clubhead');
    return { t, x: out(p.x), y: out(p.y), sd, confidence, ends: half === null ? null : [{ x: out(p.x) - half * f.vx, y: out(p.y) - half * f.vy }, { x: out(p.x) + half * f.vx, y: out(p.y) + half * f.vy }] };
  });
  const rest = toFilm(shake[hit.last], w, h, hit.x * 2 + 0.5, hit.y * 2 + 0.5, 2);
  return { frames, ball: { ...ball, x: (rest.x + 0.5) * k - 0.5, y: (rest.y + 0.5) * k - 0.5 }, impactFrame: hit.last, shutterShare: share, ...(lost ? { reason: LOST } : {}) };
}
