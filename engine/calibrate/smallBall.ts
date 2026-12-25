// Size of a phone-sized ball (about 8 to 60 px). Fits a picture of a ball to the pixels: a matt ball under any light, a blurred
// edge, the ring that phone sharpening adds, and the ground around it. When frames from after the ball has left are given, the
// ground behind the ball is known, so an underside as dark as the grass can still be found.
// The lens blurs light, not picture brightness. Fitting picture brightness reads a bright ball about 0.3 px too wide, so
// pixels are first turned back into something close to light.
const phi = (z: number) => { const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), x = z / Math.SQRT2, e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return 0.5 * (1 + (z >= 0 ? e : -e)); };
const GAMMA = 1.8; // between pure light (2.2) and picture brightness (1), because the video codec adds some blur after the light is encoded
export const toLight = (v: number, curve = GAMMA) => 255 * Math.pow(Math.max(v, 1) / 255, curve);
const CURVES = [1.3, 2.3], HALO = 9, INNER = 10, AROUND = 16, N = INNER + AROUND, C = N + 1, HALO_PX = 1.3, BLUR = Math.log(0.8), BLUR_SD = 0.4, STEP = [0.02, 0.02, 0.02, 0.03], SECTORS = 12;
export interface SmallBall { x: number; y: number; r: number; blurPx: number; rms: number; sdR: number; sway?: number } // sdR: scatter only, from how far each part of the outline pulls the answer. sway: most the radius moves (px) under another brightness curve
function solve(M: number[][], b: number[]) {
  const m = M.map((r, i) => [...r, b[i]]), n = b.length;
  for (let i = 0; i < n; i++) for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i] / m[i][i]; for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c]; }
  return m.map((r, i) => r[n] / r[i]);
}
const GX = [-0.973906528517, -0.865063366689, -0.679409568299, -0.433395394129, -0.148874338982, 0.148874338982, 0.433395394129, 0.679409568299, 0.865063366689, 0.973906528517], GW = [0.066671344309, 0.149451349151, 0.219086362516, 0.269266719310, 0.295524224715, 0.295524224715, 0.269266719310, 0.219086362516, 0.149451349151, 0.066671344309];
const DZ = 0.12, NZ = 260, ORDER = [0, 0, 0, 1, 1, 2];
/** A matt ball under any light is close to 9 simple terms of the surface direction. This blurs their radial parts, steep rim included. */
function shading(R: number, s: number, z0: number, T: Float64Array) {
  T.fill(0);
  for (let j = 0; j < NZ; j++) {
    const r = Math.max(0.5, z0 + j * DZ), a = Math.max(0.05, r - 3.5 * s), b = Math.min(R, r + 3.5 * s); if (b <= a) continue;
    for (let g = 0; g < 10; g++) {
      const x = (a + b) / 2 + (b - a) / 2 * GX[g], q = x / R, z = Math.sqrt(1 - q * q), w = GW[g] * (b - a) / 2 * Math.exp(-0.5 * ((r - x) / s) ** 2) / s / 2.5066 * Math.sqrt(x / r), F = [1, z, z * z, q, q * z, q * q];
      for (let f = 0; f < 6; f++) T[f * NZ + j] += w * F[f] * Math.max(0, 1 - (4 * ORDER[f] ** 2 - 1) * s * s / 8 / r / x);
    }
  }
}
type Start = { x: number; y: number; r: number };
/** Tries the fit from several sizes, because a ball half in shade can look like a smaller ball. All answers are then judged on the same pixels, with
 *  each pixel's miss capped so that a few odd ones cannot decide. Rivals that fit nearly as well widen the size error. */
export function bestSmallBall(g: Float32Array, W: number, H: number, starts: Start[], ground?: Float32Array): SmallBall | null {
  const all: SmallBall[] = [], done: Start[] = [], same = (a: Start, b: Start) => Math.hypot(a.x - b.x, a.y - b.y, a.r - b.r) < 0.5; for (const s of starts) { if (done.some(d => same(d, s))) continue; const q = fitSmallBall(g, W, H, s, ground); done.push(s); if (q && q.r > 3.5) { all.push(q); done.push(q); } } if (!all.length) return null;
  const R = all.map(q => q.r), top = Math.max(...R), mid = all[R.indexOf(top)], M = all.map(q => fitSmallBall(g, W, H, mid, ground, { judge: { q, hi: top + 4.5, lo: Math.min(...R) - 6 } })?.left ?? null), lim = 3 * Math.min(...M.map(m => m ? rmsOf(m) : Infinity));
  const cost = M.map(m => m ? m.reduce((s, e) => s + Math.min(1, (e / lim) ** 2), 0) * 9 / 4 / share(top) : Infinity), k = cost.indexOf(Math.min(...cost)), w = cost.map(c => Math.exp((cost[k] - c) / 8)), sum = w.reduce((a, b) => a + b, 0); // over 4 (share): neighbours share texture. Over 8, not 2: the model is never quite right
  // The phone's brightness curve is not known. If the answer moves with it, that is doubt too.
  const sway = starts.length > 1 ? Math.max(...CURVES.map(c => Math.abs((fitSmallBall(g, W, H, all[k], ground, { near: true, curve: c })?.r ?? R[k]) - R[k]))) : 0;
  return { ...all[k], sway, sdR: Math.hypot(all[k].sdR, Math.sqrt(R.reduce((s, r, i) => s + w[i] * (r - R[k]) ** 2, 0) / sum)) };
}
/** A ball over 28 px has pixels to spare, so every other one is used. Neighbours share texture: four count as one, or two of the thinned ones. */
const THIN = 14, share = (r: number) => r > THIN ? 2 : 4;
const rmsOf = (m: Float64Array) => { const a = [...m].map(Math.abs).sort((x, y) => x - y); return 1.48 * a[a.length >> 1]; };
/** near: the start is already about right, so skip the coarse look. */
export function fitSmallBall(g: Float32Array, W: number, H: number, start: Start, ground?: Float32Array, { judge, curve = GAMMA, near = false }: { judge?: { q: SmallBall; hi: number; lo: number }; curve?: number; near?: boolean } = {}): (SmallBall & { left?: Float64Array }) | null {
  const thin = start.r > THIN, hi = judge?.hi ?? start.r + 4.5, lo = judge?.lo ?? start.r - 8, X: number[] = [], Y: number[] = [], V: number[] = [], S: number[] = [], G: number[] = [];
  for (let y = Math.max(0, Math.floor(start.y - hi)); y <= Math.min(H - 1, start.y + hi); y++) for (let x = Math.max(0, Math.floor(start.x - hi)); x <= Math.min(W - 1, start.x + hi); x++) {
    const q = Math.hypot(x - start.x, y - start.y), v = g[y * W + x]; if (q > hi || q < lo || (thin && (x + y) % 2)) continue;
    const s = 1 / (curve * Math.pow(Math.max(v, 12) / 255, curve - 1)); X.push(x); Y.push(y); V.push(toLight(v, curve) * s); S.push(s); G.push(ground ? toLight(ground[y * W + x], curve) * s : 0); // misses still count in picture brightness, where the noise is even
  }
  const n = X.length; if (n < 120) return null;
  const B = new Float64Array(n * INNER), O = new Float64Array(n * 2), I = new Uint8Array(n), D = new Float64Array(n), w = new Float64Array(n).fill(1), A = new Float64Array(N * C), coef = new Float64Array(N), T = new Float64Array(6 * NZ);
  /** Best brightness terms for this outline, then the miss at every pixel. p = centre x, y, radius, log blur. */
  const miss = (p: number[], out: Float64Array, every = 1) => { // every: look at only every so many pixels, for the coarse look
    A.fill(0); const s = Math.exp(p[3]), wide = Math.hypot(s, HALO_PX), R = p[2], z0 = R - NZ / 2 * DZ; shading(R, s, z0, T);
    for (let k = 0; k < n; k += every) {
      const dx = X[k] - p[0], dy = Y[k] - p[1], r = Math.hypot(dx, dy) || 1e-6, c = phi((R - r) / s), u = dx / r, v = dy / r, b = k * INNER, sc = S[k];
      const at = Math.max(0, Math.min(NZ - 1.001, (r - z0) / DZ)), j = Math.floor(at), h = at - j, F = (f: number) => (T[f * NZ + j] * (1 - h) + T[f * NZ + j + 1] * h) * sc, f1 = F(3), f2 = F(4), f3 = F(5);
      B[b] = c * sc; B[b + 1] = u * f1; B[b + 2] = v * f1; B[b + 3] = F(1); B[b + 4] = F(2); B[b + 5] = (u * u - v * v) * f3; B[b + 6] = 2 * u * v * f3; B[b + 7] = u * f2; B[b + 8] = v * f2; B[b + HALO] = (c - phi((R - r) / wide)) * sc;
      // Ground: 16 free levels all the way round, or, when the bare ground was seen, 16 small corrections to it for shadow.
      const a = ((Math.atan2(dy, dx) / (2 * Math.PI) + 1) % 1) * AROUND, i0 = Math.floor(a) % AROUND, i1 = (i0 + 1) % AROUND, f = a - Math.floor(a), out1 = (1 - c) * (ground ? G[k] : sc), o0 = O[2 * k] = out1 * (1 - f), o1 = O[2 * k + 1] = out1 * f, y = D[k] = V[k] - (ground ? out1 : 0), ww = w[k]; I[k] = i0;
      for (let i = 0; i < INNER; i++) { const m = B[b + i] * ww, ro = i * C; for (let j = i; j < INNER; j++) A[ro + j] += m * B[b + j]; A[ro + INNER + i0] += m * o0; A[ro + INNER + i1] += m * o1; A[ro + N] += m * y; }
      const r0 = (INNER + i0) * C, r1 = (INNER + i1) * C; A[r0 + INNER + i0] += ww * o0 * o0; A[r1 + INNER + i1] += ww * o1 * o1; A[Math.min(r0, r1) + INNER + Math.max(i0, i1)] += ww * o0 * o1; A[r0 + N] += ww * o0 * y; A[r1 + N] += ww * o1 * y;
    }
    for (let i = 0; i < N; i++) { A[i * C + i] += i === 0 ? 1e-3 : i < 4 ? 0.05 : i < HALO ? 0.2 : i === HALO ? 0.05 : ground ? 100 : 1e-3; for (let j = 0; j < i; j++) A[i * C + j] = A[j * C + i]; } // gentle limits, so shading cannot grow so steep that it passes for an edge
    for (let i = 0; i < N; i++) for (let r = i + 1; r < N; r++) { const f = A[r * C + i] / A[i * C + i]; if (f) for (let c = i; c <= N; c++) A[r * C + c] -= f * A[i * C + c]; }
    for (let i = N - 1; i >= 0; i--) { let t = A[i * C + N]; for (let j = i + 1; j < N; j++) t -= A[i * C + j] * coef[j]; coef[i] = t / A[i * C + i]; }
    for (let k = 0; k < n; k += every) { let m = -D[k]; for (let j = 0; j < INNER; j++) m += B[k * INNER + j] * coef[j]; out[k] = m + O[2 * k] * coef[INNER + I[k]] + O[2 * k + 1] * coef[INNER + (I[k] + 1) % AROUND]; }
    return out;
  };
  const sq = (r: Float64Array, every = 1) => { let s = 0; for (let k = 0; k < n; k += every) s += w[k] * r[k] * r[k]; return s; };
  const tmp = new Float64Array(n), J = STEP.map(() => new Float64Array(n)), dotW = (a: Float64Array, b: Float64Array) => { let s = 0; for (let k = 0; k < n; k++) s += w[k] * a[k] * b[k]; return s; };
  let p = [start.x, start.y, start.r, 0], res: Float64Array = new Float64Array(n), HM: number[][] = [], v2 = 1;
  /** Stop trusting pixels that do not belong: printed lines, darker than the ball round them, grass blades, a tee edge. */
  const doubt = (rim = 0) => {
    const md = [...res].map(Math.abs).sort((x, y) => x - y)[Math.floor(n * 0.4)], lim = Math.max(3, 3 * md), dark = Math.max(3, 2.5 * md);
    for (let k = 0; k < n; k++) { const z = p[2] - Math.hypot(X[k] - p[0], Y[k] - p[1]), ink = z > -0.5 && res[k] > 0, m = ink ? dark : lim, e = Math.abs(res[k]); w[k] = Math.abs(z) < rim || e <= m ? 1 : (m / e) ** (ink ? 4 : 2); }
  };
  if (judge) { p = [judge.q.x, judge.q.y, judge.q.r, Math.log(judge.q.blurPx)]; miss(p, res); for (let i = 0; i < 4; i++) { doubt(); miss(p, res); } return { ...judge.q, left: res }; }
  miss(p, res); for (let i = 0; i < (near ? 2 : 5); i++) { doubt(1.6); miss(p, res); }
  // Coarse look first, over size and then place, so the fine fit starts in the right dip.
  let best = Infinity; const c0 = p, few = n > 1000 ? 3 : n > 600 ? 2 : 1; if (!near) for (let d = -2.8; d <= 2.81; d += 0.7) { const q = [c0[0], c0[1], c0[2] + d, 0], c = sq(miss(q, tmp, few), few); if (c < best) { best = c; p = q; } }
  if (!near) for (const st of [0.6, 0.3]) for (let moved = true, k = 0; moved && k < 4; k++) { moved = false; for (const j of [0, 1, 2]) for (const s of [st, -st]) { const q = [...p]; q[j] += s; const c = sq(miss(q, tmp, few), few); if (c < best) { best = c; p = q; moved = true; break; } } }
  const settle = (rounds: number) => {
    let lam = 1e-2; miss(p, res);
    for (let it = 0; it < rounds; it++) {
      let sw = 0; for (let k = 0; k < n; k++) sw += w[k]; const s0 = sq(res); v2 = share(start.r) * Math.max(0.5, s0 / Math.max(20, sw - N)); // neighbours share texture, see share
      const cost = (s: number, b: number) => s / v2 + ((b - BLUR) / BLUR_SD) ** 2, now = cost(s0, p[3]);
      STEP.forEach((h, j) => { const q = [...p]; q[j] += h; miss(q, J[j]); for (let k = 0; k < n; k++) J[j][k] = (J[j][k] - res[k]) / h; });
      HM = J.map((a, i) => J.map((b, j) => dotW(a, b) / v2 + (i === 3 && j === 3 ? BLUR_SD ** -2 : 0))); const gr = J.map((a, i) => -dotW(a, res) / v2 - (i === 3 ? (p[3] - BLUR) / BLUR_SD ** 2 : 0));
      let big = 0;
      for (let t = 0; t < 6; t++) { const d = solve(HM.map((r, i) => r.map((x, j) => i === j ? x * (1 + lam) : x)), gr), q = p.map((x, i) => x + Math.max(-1.2, Math.min(1.2, d[i]))); q[3] = Math.max(Math.log(0.3), Math.min(Math.log(2.2), q[3])); const rn = miss(q, new Float64Array(n)); if (cost(sq(rn), q[3]) <= now) { big = Math.max(...d.slice(0, 3).map(Math.abs)); p = q; res = rn; lam /= 8; break; } lam *= 8; }
      if (big < 0.01) break;
    }
  };
  settle(8); for (let i = 0; i < 3; i++) { doubt(); miss(p, res); doubt(); settle(4); }
  if (!p.every(isFinite) || Math.abs(p[2] / start.r - 1) > 0.25) return null;
  const pull = Array.from({ length: SECTORS }, () => [0, 0, 0, 0]); let sw = 0;
  for (let k = 0; k < n; k++) { const s = Math.min(SECTORS - 1, Math.floor((Math.atan2(Y[k] - p[1], X[k] - p[0]) / (2 * Math.PI) + 0.5) * SECTORS)); for (let j = 0; j < 4; j++) pull[s][j] += w[k] * J[j][k] * res[k] / v2; sw += w[k]; }
  const col = solve(HM, [0, 0, 1, 0]), sdR = Math.sqrt(pull.reduce((s, a) => s + a.reduce((t, x, j) => t + x * col[j], 0) ** 2, 0) * SECTORS / (SECTORS - 1));
  return { x: p[0], y: p[1], r: p[2], blurPx: Math.exp(p[3]), rms: Math.sqrt(sq(res) / sw), sdR };
}
