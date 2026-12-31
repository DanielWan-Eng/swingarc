// Finds the first pictures of the ball after the hit without needing a long track: the ball can only be on a straight line
// from where it sat, as wide as it was, and dimmer the longer the streak. Then measures and solves them together.
import { clubFront, contactMoment } from './contact';
import { BALL_DIAMETER_M } from '../flight/fly';
import { FASTEST, MAX_ERROR, ROUGH_ERROR, solveShortFlight, type Look, type Moment, type ShortFlight, type ShortFlightInput } from './shortFlight';
import { steady } from './steady';
import { fitStreak, TONE, type Streak } from './streak';
export interface FlightFrames {
  frames: { t: number; g: Float32Array }[];         // every picture from about 8 before the hit to 10 after, same crop, grey 0 to 255
  W: number; H: number; x0?: number; y0?: number;   // crop size, and its corner in the full picture
  rest: { u: number; v: number; diameterPx: number; diameterSdPx?: number }; // full picture
  camera: Pick<ShortFlightInput, 'focalPx' | 'cx' | 'cy' | 'width' | 'height' | 'spinRpm' | 'rollDeg' | 'readout' | 'exposure' | 'startPriorSdDeg' | 'pitchDeg' | 'pitchSdDeg' | 'view'>;
  restFrame?: number;                               // which of these pictures the resting place was read in (default 5, about 3 before the hit)
  dir?: 1 | -1; clubPxPerS?: { value: number; sd: number }; maxLooks?: number;
}
export type FoundLook = Look & { frame: number; streak: Streak };
export interface FoundFlight { result: ShortFlight; looks: FoundLook[]; lastRest: number; timing?: Pick<ShortFlightInput, 'contact' | 'hitAfter' | 'hitBefore' | 'frameS'>; points: { t: number; u: number; v: number; diameterPx: number; cov: [number, number, number] }[] } // points: whole streaks, their middles, ready for fitBallLaunch
const DEBUG = !!(globalThis as { STREAK_DEBUG?: boolean }).STREAK_DEBUG;
const med = (a: number[]) => { const s = a.sort((x, y) => x - y); return s[s.length >> 1]; };
/** Pictures that only repeat the one before (a phone or an editor filled a gap). They show the ball where it was earlier, under a later time, so they must go. */
export function repeats(F: { g: Float32Array }[], W: number, H: number): boolean[] {
  const B = 8, nx = Math.floor(W / B), ny = Math.floor(H / B), small = F.map(({ g }) => { const o = new Float32Array(nx * ny); for (let y = 0; y < ny * B; y++) for (let x = 0; x < nx * B; x++) o[Math.floor(y / B) * nx + Math.floor(x / B)] += g[y * W + x] / B / B; return o; });
  const all: number[] = [Infinity], most: number[] = [Infinity]; for (let k = 1; k < F.length; k++) { let s = 0; const a = F[k].g, b = F[k - 1].g; for (let n = 0; n < a.length; n += 3) s += Math.abs(a[n] - b[n]); all.push(s); most.push(small[k].map((v, n) => Math.abs(v - small[k - 1][n])).sort().at(-3) ?? 0); }
  const usual = med(all.slice(1)); return F.map((_, k) => k > 0 && (all[k] < 0.2 * usual || (k > 1 && k < F.length - 1 && most[k] < 0.25 * Math.min(most[k - 1], most[k + 1])))); // even the noise is the same, or everything that moves before and after stands still for one picture
}
export function findShortFlight(i: FlightFrames): FoundFlight {
  const twice = i.frames.length > 3 ? repeats(i.frames, i.W, i.H) : []; if (!twice.some(Boolean)) return find(i);
  const kept = i.frames.map((_, k) => k).filter(k => !twice[k]), r = find({ ...i, frames: kept.map(k => i.frames[k]), restFrame: Math.max(0, kept.findLastIndex(k => k <= (i.restFrame ?? 5))) });
  return { ...r, lastRest: r.lastRest < 0 ? -1 : kept[r.lastRest], looks: r.looks.map(l => ({ ...l, frame: kept[l.frame] })) }; // numbered as they were given
}
function find(i: FlightFrames): FoundFlight {
  const { W, H } = i, D = i.rest.diameterPx, R = D / 2, ox = i.x0 ?? 0, oy = i.y0 ?? 0, rx = i.rest.u - ox, ry = i.rest.v - oy, none = (reason: string, lastRest = -1): FoundFlight => ({ result: { ok: false, reason }, looks: [], lastRest, points: [] });
  const disc: number[] = []; for (let y = Math.max(0, Math.ceil(ry - 1.1 * R)); y <= Math.min(H - 1, ry + 1.1 * R); y++) for (let x = Math.max(0, Math.ceil(rx - 1.1 * R)); x <= Math.min(W - 1, rx + 1.1 * R); x++) if (Math.hypot(x - rx, y - ry) < 1.1 * R) disc.push(y * W + x);
  if (i.camera.view === 'down_the_line') return { ...none(''), result: solveShortFlight({ ...i.camera, looks: [], rest: i.rest, frameS: 1 }) }; // the solver says why
  if (i.frames.length < 6 || disc.length < 8) return none('too few pictures around the hit');
  const calm = steady(i.frames.map(f => f.g), W, H, Math.min(i.restFrame ?? 5, i.frames.length - 1)).frames, F = i.frames.map((f, k) => ({ t: f.t, g: calm[k] })); // from here on every place is where it would be had the camera stayed still
  const lin = (g: Float32Array) => { let s = 0, n = 0; for (const k of disc) if (Math.hypot(k % W - rx, Math.floor(k / W) - ry) < 0.85 * R) { s += (g[k] / 255) ** TONE; n++; } return s / n; };
  // Is the ball still there? Compare the whole patch with how it looked before and after, so a pale ball on pale grass or a white club cannot fool it.
  const glow = (g: Float32Array, k: number) => 255 * (g[k] / 255) ** TONE, still = disc.map(k => med(F.slice(0, 4).map(f => glow(f.g, k)))), gone = disc.map(k => med(F.slice(-4).map(f => glow(f.g, k)))), change = disc.reduce((s, _, k) => s + (still[k] - gone[k]) ** 2, 0), miss = F.map(f => disc.reduce((s, k, j) => s + (glow(f.g, k) - still[j]) ** 2, 0) / change), usual = med(miss.slice(0, 4)), here = miss.map(m => 1 - Math.sqrt(Math.max(0, m - usual)));
  if (!(change / disc.length > 64) || usual > 0.5) return none('the resting ball does not disappear in these pictures');
  let last = -1; for (let k = 0; k < F.length; k++) if (here[k] > 0.7) last = k; if (last < 0 || last > F.length - 3) return none('the hit is not in these pictures');
  // A camera ticks evenly, but some files round each time to 1/600 s, which is 40% of a frame. Spread that rounding over all the pictures.
  const raw = F.map(f => f.t), T0 = med(raw.slice(2).map((t, k) => (t - raw[k]) / 2)), num = [0]; for (let k = 1; k < raw.length; k++) num.push(num[k - 1] + Math.max(1, Math.round((raw[k] - raw[k - 1]) / T0)));
  const mn = num.reduce((s, x) => s + x, 0) / num.length, mt = raw.reduce((s, x) => s + x, 0) / raw.length, T = num.reduce((s, x, k) => s + (x - mn) * (raw[k] - mt), 0) / num.reduce((s, x) => s + (x - mn) ** 2, 0), even = num.map(x => mt + T * (x - mn)), uneven = Math.sqrt(raw.reduce((s, t, k) => s + (t - even[k]) ** 2, 0) / raw.length), rounded = uneven > 1.5e-4 && uneven < 0.3 * T;
  const time = rounded ? even : raw, timeSd = rounded ? Math.max(5e-5, uneven / 8) : Math.max(1e-5, Math.min(uneven, 0.1 * T));
  // Empty picture: middle value over pictures spread around the hit. Where the ball sat, only pictures from after it left.
  const all = F.map((_, k) => k), pick = (a: number[], n: number) => a.length <= n ? a : Array.from({ length: n }, (_, k) => a[Math.round(k * (a.length - 1) / (n - 1))]), wide = pick(all, 9), later = pick(all.filter(k => k > last + 2), 7), memo = new Float32Array(W * H).fill(-1);
  const empty = (x: number, y: number) => { const n = y * W + x; if (memo[n] < 0) memo[n] = med((Math.hypot(x - rx, y - ry) < 0.8 * D ? later : wide).map(k => F[k].g[n])); return memo[n]; };
  // The resting ball shows how it is lit: bright side, dark side. The flying ball is lit the same way.
  const cx0 = Math.max(0, Math.round(rx - 2 * D)), cy0 = Math.max(0, Math.round(ry - 2 * D)), cw = Math.min(W - 1, Math.round(rx + 2 * D)) - cx0 + 1, ch = Math.min(H - 1, Math.round(ry + 2 * D)) - cy0 + 1, sit = new Float32Array(cw * ch), bare = new Float32Array(cw * ch), calmest = all.filter(k => k < Math.max(1, last)).slice(-5);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const k = (y + cy0) * W + x + cx0; sit[y * cw + x] = med(calmest.map(n => F[n].g[k])); bare[y * cw + x] = med(pick(all.filter(n => n > last + 2), 7).map(n => F[n].g[k])); }
  const spot = { u: rx - cx0, v: ry - cy0 }, lit = fitStreak({ frame: sit, background: bare, W: cw, H: ch, start: { tail: spot, head: spot }, diameterPx: D, ballLight: Math.min(1.2, lin(F[last].g)), still: true });
  const light = lit?.light ?? Math.min(1.2, lin(F[last].g)), seen: { frame: number; runs: { score: number; dir: number; a: number; lo: number; hi: number }[] }[] = [], looks: { frame: number; s: Streak }[][] = [], upto = Math.min(F.length - 1, last + (i.maxLooks ?? 4));
  const st = Math.max(1, Math.round(D / 12)), across = [-0.6, -0.3, 0, 0.3, 0.6].map(x => x * R), side = [1.7, 2.1].map(x => x * R);
  for (let k = last + 1; k <= upto; k++) {
    const g = F[k].g, d = (x: number, y: number) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= W || y >= H ? NaN : g[y * W + x] - empty(x, y); }, runs: { score: number; dir: number; a: number; lo: number; hi: number }[] = [];
    for (const dir of i.dir ? [i.dir] : [1, -1]) for (let deg = -10; deg <= 45; deg += Math.max(1, 40 / (D + 10))) {
      const a = deg * Math.PI / 180, ux = dir * Math.cos(a), uy = -Math.sin(a), c: number[] = [];
      for (let s = 0.9 * D; ; s += st) {
        const x = rx + s * ux, y = ry + s * uy; if (x < 0 || y < 0 || x >= W || y >= H) break;
        const at = (n: number) => d(x - n * uy, y + n * ux), mid = across.map(at).filter(v => !isNaN(v)), l = side.map(n => at(-n)).filter(v => !isNaN(v)), r = side.map(at).filter(v => !isNaN(v)), avg = (a: number[]) => a.length ? a.reduce((p, q) => p + q, 0) / a.length : 0;
        const by = Math.max(avg(l), avg(r)); c.push(avg(mid) - (by < -0.25 * empty(Math.round(x), Math.round(y)) ? 0 : by)); // the lamps may flicker: judge the streak against the ground next to it, unless that is the dark club
      }
      const w = Math.max(1, Math.round(0.35 * D / st)), sm = c.map((_, j) => { let s = 0, n = 0; for (let q = Math.max(0, j - w); q <= Math.min(c.length - 1, j + w); q++) { s += c[q]; n++; } return s / n; });
      if (sm.length < 5) continue; const noise = 1.48 * med(sm.map(Math.abs)), bar = Math.max(5, Math.min(12, 2.5 * noise));
      for (let j = 0; j < sm.length; j++) { if (sm[j] < bar) continue; let e = j, score = 0, miss = 0, end = j; while (e < sm.length && miss * st < 0.4 * D) { if (sm[e] >= bar) { score += sm[e]; end = e; miss = 0; } else miss++; e++; } if ((end - j + 1) * st > 0.7 * D) runs.push({ score: score * st, dir, a, lo: (0.9 * D) + j * st, hi: (0.9 * D) + end * st }); j = e; }
    }
    // Something dark in front of the grass is the club: leave those pixels, and the spot where the ball sat, out of the fit.
    const found: { frame: number; s: Streak }[] = [], taken: { x: number; y: number }[] = []; runs.sort((a, b) => b.score - a.score);
    for (const q of runs) {
      if (found.length >= 2 || taken.length >= 4) break; const ux = q.dir * Math.cos(q.a), uy = -Math.sin(q.a), m = (q.lo + q.hi) / 2, c = { x: rx + m * ux, y: ry + m * uy }; if (taken.some(p => Math.hypot(p.x - c.x, p.y - c.y) < 1.2 * D)) continue; taken.push(c);
      const xs = [rx + q.lo * ux, rx + q.hi * ux], ys = [ry + q.lo * uy, ry + q.hi * uy], pad = Math.ceil(2.2 * D), bx0 = Math.max(0, Math.floor(Math.min(...xs) - pad)), bx1 = Math.min(W - 1, Math.ceil(Math.max(...xs) + pad)), by0 = Math.max(0, Math.floor(Math.min(...ys) - pad)), by1 = Math.min(H - 1, Math.ceil(Math.max(...ys) + pad)), w = bx1 - bx0 + 1, h = by1 - by0 + 1, sub = new Float32Array(w * h), bg = new Float32Array(w * h), stop = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { sub[y * w + x] = g[(y + by0) * W + x + bx0]; bg[y * w + x] = empty(x + bx0, y + by0); if (Math.hypot(x + bx0 - rx, y + by0 - ry) < 1.05 * D) stop[y * w + x] = 1; }
      // Lamps flicker and phones adjust exposure: bring the empty picture to the brightness of the ground around the streak.
      const now: number[] = [], was: number[] = []; for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const e = bg[y * w + x], s = sub[y * w + x]; if (s > 0.6 * e && s < 1.6 * e) { now.push(s); was.push(e); } }
      if (now.length > 0.1 * w * h) { const g = Math.min(1.35, Math.max(0.65, med(now.map((s, j) => s / Math.max(1, was[j]))))); for (let j = 0; j < bg.length; j++) bg[j] *= g; }
      // Dark patches that reach well outside the ball's path are the club. Smaller ones are the ball's own shaded underside, or the dark rim sharpening leaves, and must stay in.
      const near = 2, grow = Math.max(2, Math.round(0.1 * D)), dark = new Uint8Array(w * h), px = rx + q.lo * ux - bx0, py = ry + q.lo * uy - by0;
      for (let y = near; y < h - near; y++) for (let x = near; x < w - near; x++) { let s = 0; for (let v = -near; v <= near; v++) for (let u = -near; u <= near; u++) s += sub[(y + v) * w + x + u] - bg[(y + v) * w + x + u]; if (s / 25 < -10) dark[y * w + x] = 1; }
      for (let k0 = 0; k0 < dark.length; k0++) if (dark[k0] === 1) { const part = [k0]; dark[k0] = 2; let far = 0; for (let n = 0; n < part.length; n++) { const c = part[n], x = c % w, y = (c - x) / w; far = Math.max(far, Math.abs((y - py) * ux - (x - px) * uy)); for (const e of [c - 1, c + 1, c - w, c + w]) if (dark[e] === 1) { dark[e] = 2; part.push(e); } }
        if (far > 1.5 * R + 3) for (const c of part) { const x = c % w, y = (c - x) / w; for (let v = Math.max(0, y - grow); v <= Math.min(h - 1, y + grow); v++) for (let u = Math.max(0, x - grow); u <= Math.min(w - 1, x + grow); u++) stop[v * w + u] = 1; } }
      const s = fitStreak({ frame: sub, background: bg, W: w, H: h, start: { tail: { u: xs[0] - bx0, v: ys[0] - by0 }, head: { u: xs[1] - bx0, v: ys[1] - by0 } }, diameterPx: D, ballLight: light, shade: lit?.shade, widthSd: 0.02 + 0.025 * (k - last), blocked: stop }); if (!s) continue;
      for (const p of [s.tail, s.head, s.mid]) { p.u += bx0 + ox; p.v += by0 + oy; } const line = Math.atan2(-(s.mid.v - i.rest.v), Math.abs(s.mid.u - i.rest.u)), own = Math.atan2(-(s.head.v - s.tail.v), q.dir * (s.head.u - s.tail.u)); if (s.lengthPx > D && Math.abs(own - line) > 0.12 + 0.1 * D / s.lengthPx) continue; // must point back to where it sat
      found.push({ frame: k, s });
    }
    if (DEBUG) console.log('frame', k, runs.slice(0, 4).map(r => `${r.dir} ${(r.a * 57.3).toFixed(0)}deg ${r.lo.toFixed(0)}-${r.hi.toFixed(0)} s${r.score.toFixed(0)}`).join(' | '), 'found', found.map(f => `${f.s.lengthPx.toFixed(0)} c${f.s.contrast.toFixed(0)}`).join(' '));
    looks.push(found); seen.push({ frame: k, runs });
  }
  const share = Math.min(1, Math.max(0.05, lin(F[last + 1].g) / Math.min(1.2, lin(F[last].g)))), hitAfter: Moment = { t: time[last], e: here[last] > 0.9 ? 0.1 : -0.5 }, hitBefore: Moment = { t: time[last + 1], e: Math.min(0.5, share + 0.1 - 0.5) }; // light left where the ball sat caps how long it was still there
  const base = (dir: 1 | -1): Omit<ShortFlightInput, 'looks'> => { const now = clubFront(F[last].g, empty, W, H, { x: rx, y: ry, d: D }, dir), old = last > 0 ? clubFront(F[last - 1].g, empty, W, H, { x: rx, y: ry, d: D }, dir) : null, c = now && contactMoment(now, old, time[last], time[last] - (time[last - 1] ?? 0), i.clubPxPerS); return { rest: i.rest, frameS: T, ...i.camera, hitAfter, hitBefore, timeSdS: timeSd, ...(c && { contact: c }) }; };
  // Take the largest set of looks that agree with one flight. Dimmer second choices come last.
  const sets: { frame: number; s: Streak }[][] = [[]]; for (const f of looks) for (const s of sets.slice()) for (const x of f) sets.push([...s, x]);
  const tries = sets.filter(s => s.length).map(s => ({ s, w: s.reduce((p, x) => p + 1 + Math.min(1, x.s.contrast * x.s.lengthPx / (60 * D)), 0) })).sort((a, b) => b.w - a.w).slice(0, 24), cache = new Map<number, Omit<ShortFlightInput, 'looks'>>();
  const strong = looks.filter(f => f.some(x => x.s.contrast > 15)).length;
  const club = new Set<Streak>();
  for (const { s } of tries) {
    if (s.some(x => club.has(x.s))) continue;
    if (2 * s.length < strong || (s.length === 2 && strong > 3)) break; // most clear streaks disagree with these few: better no speed than a wrong one. Two of four can agree by luck
    const dir = s[0].s.mid.u > i.rest.u ? 1 : -1; if (s.some(x => (x.s.mid.u > i.rest.u ? 1 : -1) !== dir)) continue; if (!cache.has(dir)) cache.set(dir, base(dir));
    const L: FoundLook[] = s.map(({ frame, s }) => ({ frame, streak: s, t: time[frame], tail: s.tail, head: s.head, cov: s.cov, endBiasPx: s.endBiasPx, diameterPx: s.diameterPx, diameterSdPx: s.diameterSdPx })); let input: ShortFlightInput = { ...cache.get(dir)!, looks: L };
    // Real video is shaken and squeezed, which moves a streak by more than its picture shows. How badly the pictures miss one flight says by how much, so the errors grow to match and the range with them. Past a tenth of the ball it is no longer the same flight.
    const honest = (x: ShortFlightInput): ShortFlightInput => { if (L.length < 3) return x; const miss = solveShortFlight({ ...x, steps: 0 }).cost ?? Infinity, grow = miss / (4 * L.length - 5), typical = med(L.flatMap(l => l.cov.map((r, k) => Math.sqrt(r[k])))); if (!(grow > 1.5) || Math.sqrt(grow) * typical > 0.1 * D) return x; return { ...x, looks: x.looks.map(l => ({ ...l, cov: l.cov.map(r => r.map(c => c * grow)) })) }; };
    const agree = (x: ShortFlightInput) => (solveShortFlight({ ...x, steps: 0 }).cost ?? Infinity) < (L.length > 2 ? 6 + 10 * L.length : 4 + 5 * L.length); // two pictures can be made to agree by luck, so they must agree well
    if (DEBUG) console.log('try', L.map(l => `${l.frame}:${l.streak.lengthPx.toFixed(0)}`).join(' '), solveShortFlight({ ...input, steps: 0 }).cost?.toFixed(1), 'contact', input.contact && [input.contact.delayS * 1e3, input.contact.sdS * 1e3], 'before', input.hitBefore?.e, 'after', input.hitAfter?.e);
    if (!agree(input)) { const { contact: _, ...rest } = input; void _; const bare = input.contact && agree(rest) ? rest : honest(rest); if (!agree(bare)) continue; input = bare; } // a misread club must not cost us the ball
    // The club can cover the empty spot just after the hit and pass for the ball still sitting there. Then the moment of the hit is wrong, and the pictures fit far better without it.
    if (L.length > 2) { const { hitAfter: _a, hitBefore: _b, ...free } = input, cost = (x: ShortFlightInput) => solveShortFlight({ ...x, steps: 0 }).cost ?? Infinity; void _a; void _b; if (cost(input) - cost(free) > 10) input = free; }
    input = honest(input);
    const result = solveShortFlight({ ...input, maxErrorFrac: L.length > 2 ? ROUGH_ERROR : MAX_ERROR }); // two pictures can hide a mix-up of fast ball and slow shutter, so they must do better
    // The ball is the fastest thing to leave that spot. If something else, seen twice on one line, left at the same moment and moves clearly further per picture, then this was the club.
    // Closer than two ball widths to the spot it may be the club or a flying tee, so that does not count. The other thing's own two places say when it left. The moment worked out for this flight must not be used: if this is the club, that moment is wrong.
    if (result.ok || result.atLeastMps) {
      const out = (l: FoundLook) => Math.hypot(l.streak.mid.u - i.rest.u, l.streak.mid.v - i.rest.v), a = L[0], b = L[L.length - 1], pace = L.length > 1 ? (out(b) - out(a)) / (b.frame - a.frame) : out(a) / Math.max(0.2, a.frame - last - (result.ok ? (result.fit.impactTimeS - F[last].t) / T : 0.5));
      const lit = seen.flatMap(f => f.runs.filter(r => r.dir === dir && r.score > 100 && r.lo + r.hi > 4 * D && !L.some(l => l.frame === f.frame && Math.abs(out(l) - (r.lo + r.hi) / 2) < 1.2 * D)).map(r => ({ k: f.frame, a: r.a, m: (r.lo + r.hi) / 2, long: r.hi - r.lo, lo: r.lo, hi: r.hi })));
      // A patch of sunlit grass can brighten as a shadow moves. It is seen in the same place in two pictures, and nothing that flies is. Nor does anything here go faster than a golf ball can.
      const other = lit.filter(p => !lit.some(q => q.k !== p.k && Math.abs(q.a - p.a) < 0.06 && Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo) > 0.5 * Math.min(p.long, q.long))), top = FASTEST * T * D / BALL_DIAMETER_M;
      if (other.some(p => other.some(q => { const v = (q.m - p.m) / (q.k - p.k), left = p.k - p.m / v - last; return q.k > p.k && v > 1.3 * pace && v < top && Math.abs(q.a - p.a) < 0.06 && left > -0.3 && left < 1.2 && Math.max(p.long, q.long) < 1.1 * v + 2 * D; }))) { for (const x of s) club.add(x.s); continue; }
    }
    return { result, looks: L, lastRest: last, timing: { contact: input.contact, hitAfter, hitBefore, frameS: T }, points: L.filter(l => l.streak.tailSeen && l.streak.headSeen).map(l => { const c = l.cov, m = (a: number, b: number) => (c[a][b] + c[a + 2][b] + c[a][b + 2] + c[a + 2][b + 2]) / 4; return { t: l.t, u: l.streak.mid.u, v: l.streak.mid.v, diameterPx: l.streak.diameterPx, cov: [m(0, 0), m(0, 1), m(1, 1)] }; }) };
  }
  return none(looks.some(f => f.length) ? 'the pictures of the ball do not add up to one flight' : 'the ball was not seen in flight', last);
}
