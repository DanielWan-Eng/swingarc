// A fast ball is a streak. This draws the streak a moving ball would leave and fits it to the picture, giving where the
// ball was when the shutter opened (tail) and closed (head), each with a real error estimate. Light adds up in the sensor before
// the phone applies its tone curve, so the drawing is done in linear light. A longer streak is fainter, so even when one end is
// hidden by the club or cut off by the picture edge, brightness still says roughly how long the streak is.
export interface Spot { u: number; v: number }
export interface StreakInput {
  frame: Float32Array; background: Float32Array; W: number; H: number; start: { tail: Spot; head: Spot }; diameterPx: number;
  ballLight?: number;    // brightness of the resting ball in linear light, 0 to 1
  shade?: [number, number]; // how much brighter the ball gets to the right and downwards, from fitting the resting ball
  still?: boolean;       // fit a ball that is not moving, to learn its light and shade
  blocked?: Uint8Array;  // 1 where something else, such as the clubhead, is in front
  minContrast?: number;  // code values
  widthSd?: number;      // how much wider or narrower than at rest the ball may look, as a share. Grows with time in the air: it may fly toward the camera
}
export interface Streak {
  tail: Spot; head: Spot; mid: Spot; cov: number[][]; // cov is for [tail u, tail v, head u, head v], px squared
  tailSeen: boolean; headSeen: boolean; diameterPx: number; diameterSdPx: number; lengthPx: number; light: number; shade: [number, number]; contrast: number; noise: number;
  endBiasPx: number;     // weak ends are the first thing compression throws away: both ends may sit this much too far in
}
export const TONE = 2.2; // sRGB and phone video are close to this; the fit may move it
export function solveSym(H: number[][], b: number[][]): number[][] {
  const n = H.length, m = H.map((r, i) => [...r, ...b[i]]);
  for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; [m[i], m[p]] = [m[p], m[i]]; const d = m[i][i] || 1e-300; for (let r = 0; r < n; r++) if (r !== i) { const f = m[r][i] / d; if (f) for (let c = i; c < m[r].length; c++) m[r][c] -= f * m[i][c]; } for (let c = i; c < m[i].length; c++) m[i][c] /= d; }
  return m.map(r => r.slice(n));
}
const GH = [[-1, 0.5], [1, 0.5]]; // two-point average over the lens blur, exact up to third order
const NP = 10; // tail u, tail v, head u, head v, radius, log light, shade x, shade y, tone, background gain
export function fitStreak(i: StreakInput): Streak | null {
  const { frame, background, W, H, diameterPx: D } = i, R0 = D / 2, light0 = i.ballLight ?? 0.75, PSF = 0.85;
  const lit = i.shade ? 0.2 : i.still ? 0.8 : 0.3, wide = i.widthSd ?? 0.03, sd = [0, 0, 0, 0, wide * R0, 0.28, lit, lit, 0.3, 0.04], mean = [0, 0, 0, 0, R0, Math.log(light0), ...(i.shade ?? [0, 0]), TONE, 0]; // zero sd = no prior
  let q = [i.start.tail.u, i.start.tail.v, i.start.head.u, i.start.head.v, ...mean.slice(4)], cut = { tail: false, head: false };
  type Px = { x: Float32Array; y: Float32Array; I: Float32Array; lb: Float32Array; n: number; step: number };
  /** Pixels around the streak, leaving out blocked ones and any hidden end. */
  const gather = (q: number[]): Px => {
    const L = Math.hypot(q[2] - q[0], q[3] - q[1]) || 1, ux = (q[2] - q[0]) / L, uy = (q[3] - q[1]) / L, m = R0 + 0.55 * D + 1, x0 = Math.max(0, Math.floor(Math.min(q[0], q[2]) - m)), x1 = Math.min(W - 1, Math.ceil(Math.max(q[0], q[2]) + m)), y0 = Math.max(0, Math.floor(Math.min(q[1], q[3]) - m)), y1 = Math.min(H - 1, Math.ceil(Math.max(q[1], q[3]) + m));
    const step = Math.max(1, Math.round(Math.sqrt((L + 2 * m) * 2 * m / 2600))), X: number[] = [], Y: number[] = [], I: number[] = [], B: number[] = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (step > 1 && (x + y * 2) % (step * step)) continue; const k = y * W + x; if (i.blocked?.[k]) continue;
      const s = (x - q[0]) * ux + (y - q[1]) * uy, n = -(x - q[0]) * uy + (y - q[1]) * ux; if (Math.hypot(s - Math.min(L, Math.max(0, s)), n) > m) continue;
      if ((cut.tail && s < 1.15 * R0) || (cut.head && s > L - 1.15 * R0)) continue;
      X.push(x); Y.push(y); I.push(frame[k]); B.push(Math.log(Math.max(1, background[k]) / 255));
    }
    return { x: Float32Array.from(X), y: Float32Array.from(Y), I: Float32Array.from(I), lb: Float32Array.from(B), n: X.length, step };
  };
  /** Share of the exposure the ball covered each pixel, and the same weighted by where on the ball the pixel was. */
  const cover = (P: Px, q: number[]) => {
    if (i.still) q = [q[0] - 0.25, q[1], q[0] + 0.25, q[1], ...q.slice(4)];
    const L = Math.max(0.5, Math.hypot(q[2] - q[0], q[3] - q[1])), ux = (q[2] - q[0]) / L, uy = (q[3] - q[1]) / L, R = q[4], c0 = new Float32Array(P.n), cx = new Float32Array(P.n), cy = new Float32Array(P.n);
    for (let k = 0; k < P.n; k++) {
      const dx = P.x[k] - q[0], dy = P.y[k] - q[1], S = dx * ux + dy * uy, N = -dx * uy + dy * ux;
      for (const [b, wb] of GH) {
        const n = N + b * PSF, h2 = R * R - n * n; if (h2 <= 0) continue; const h = Math.sqrt(h2);
        for (const [a, wa] of GH) {
          const s = S + a * PSF, lo = Math.max(0, s - h), hi = Math.min(L, s + h); if (hi <= lo) continue;
          const c = wa * wb * (hi - lo) / L, along = s - (lo + hi) / 2; c0[k] += c; cx[k] += c * (along * ux - n * uy) / R; cy[k] += c * (along * uy + n * ux) / R;
        }
      }
    }
    return { c0, cx, cy };
  };
  const draw = (P: Px, C: ReturnType<typeof cover>, q: number[], out: Float32Array) => {
    const a = Math.exp(q[5]), g = q[8], e = 1 / g; for (let k = 0; k < P.n; k++) out[k] = 255 * Math.min(1, Math.max(1e-6, Math.exp(g * P.lb[k]) * (1 + q[9]) * (1 - C.c0[k]) + a * (C.c0[k] + q[6] * C.cx[k] + q[7] * C.cy[k]))) ** e; // no picture is whiter than white
    return out;
  };
  const prior = (q: number[]) => q.reduce((s, x, j) => s + (sd[j] ? ((x - mean[j]) / sd[j]) ** 2 : 0), 0), C2 = 4.7;
  let P = gather(q), noise = 4, J: Float32Array[] = [], w = new Float32Array(0), r = new Float32Array(0), A: number[][] = [];
  const run = (rounds: number) => {
    for (let round = 0; round < rounds; round++) {
      P = gather(q); if (P.n < 40) return false;
      const at = q.slice(); let lam = 1e-2, C = cover(P, q), m = draw(P, C, q, new Float32Array(P.n)); J = Array.from({ length: NP }, () => new Float32Array(P.n)); r = new Float32Array(P.n); w = new Float32Array(P.n);
      for (let it = 0; it < 14; it++) {
        for (let k = 0; k < P.n; k++) r[k] = P.I[k] - m[k];
        const a = Array.from(r, Math.abs).sort((x, y) => x - y); noise = Math.max(1, 1.48 * a[a.length >> 1]); const s2 = Math.max(noise, round === 0 ? [40, 40, 20, 20, 10, 10][it] ?? 0 : 0); // start forgiving, or a badly drawn ball would itself be thrown out
        for (let k = 0; k < P.n; k++) { const z = r[k] / s2 / C2; w[k] = z * z < 1 ? (1 - z * z) ** 2 : 0; } // things that are not the streak lose their say
        const h = [0.05, 0.05, 0.05, 0.05, 0.03, 0.01, 0.02, 0.02, 0.02, 0.005], tmp = new Float32Array(P.n);
        for (let j = 0; j < NP; j++) { const b = q.slice(); b[j] += h[j]; draw(P, j < 5 ? cover(P, b) : C, b, tmp); for (let k = 0; k < P.n; k++) J[j][k] = (tmp[k] - m[k]) / h[j]; }
        const n2 = s2 * s2, cost = (r: Float32Array) => { let c = 0; for (let k = 0; k < P.n; k++) c += w[k] * r[k] * r[k]; return c / n2; };
        A = J.map((a, x) => J.map((b, y) => { let s = 0; if (y >= x) for (let k = 0; k < P.n; k++) s += w[k] * a[k] * b[k]; return s / n2; })); for (let x = 0; x < NP; x++) for (let y = 0; y < x; y++) A[x][y] = A[y][x];
        const g = J.map((a, j) => { let s = 0; for (let k = 0; k < P.n; k++) s += w[k] * a[k] * r[k]; return s / n2 - (sd[j] ? (q[j] - mean[j]) / sd[j] ** 2 : 0); });
        for (let j = 0; j < NP; j++) if (sd[j]) A[j][j] += 1 / sd[j] ** 2; if (i.still) for (const j of [2, 3]) A[j][j] = 1;
        const c0 = cost(r) + prior(q); let moved = 0;
        for (let tr = 0; tr < 6; tr++) {
          const d = solveSym(A.map((row, a) => row.map((x, b) => a === b ? x * (1 + lam) + 1e-9 : x)), g.map(x => [x])).map(x => x[0]), big = Math.max(...d.slice(0, 4).map(Math.abs)) / (0.5 * D), qn = q.map((x, j) => x + d[j] / Math.max(1, big));
          if (!(qn[4] > 0.6 * R0 && qn[4] < 1.5 * R0 && qn[8] > 1 && qn[8] < 3.5 && qn.every(isFinite))) { lam *= 8; continue; }
          const Cn = cover(P, qn), mn = draw(P, Cn, qn, new Float32Array(P.n)), rn = new Float32Array(P.n); for (let k = 0; k < P.n; k++) rn[k] = P.I[k] - mn[k];
          const c1 = cost(rn) + prior(qn); if (c1 <= c0) { moved = Math.max(...qn.slice(0, 4).map((x, j) => Math.abs(x - q[j]))); q = qn; C = Cn; m = mn; lam = Math.max(1e-6, lam / 6); break; } lam *= 8;
        }
        if (moved < 0.02 && it > (round ? 1 : 6)) break;
      }
      for (let k = 0; k < P.n; k++) r[k] = P.I[k] - m[k];
      if (Math.max(...q.slice(0, 4).map((x, j) => Math.abs(x - at[j]))) < 0.12 * D) break;
    }
    return true;
  };
  /** How much of an end's round cap can be seen, and how badly the picture disagrees with the drawing there. */
  const cap = (head: boolean) => {
    const L = Math.hypot(q[2] - q[0], q[3] - q[1]) || 1, ux = (q[2] - q[0]) / L, uy = (q[3] - q[1]) / L, [eu, ev] = head ? [q[2], q[3]] : [q[0], q[1]], sg = head ? 1 : -1; let bad = 0, n = 0, body = 0, nb = 0, up = 0, nu = 0;
    for (let k = 0; k < P.n; k++) { const s = sg * ((P.x[k] - eu) * ux + (P.y[k] - ev) * uy), c = -(P.x[k] - eu) * uy + (P.y[k] - ev) * ux; if (Math.abs(c) > 0.9 * q[4]) continue; if (s < 0 && s > -L) { up += Math.abs(P.I[k] - 255 * Math.exp(P.lb[k])); nu++; } if (Math.abs(s) < 1.1 * q[4]) { n++; bad += Math.min(r[k] ** 2, (8 * noise) ** 2); } else if (s < 0) { nb++; body += Math.min(r[k] ** 2, (8 * noise) ** 2); } }
    return { share: n * P.step ** 2 / (1.8 * 2.2 * q[4] ** 2), rough: Math.sqrt(bad / Math.max(1, n)) / Math.max(noise, Math.sqrt(body / Math.max(1, nb)), 0.12 * up / Math.max(1, nu)) }; // a bright ball is never drawn perfectly: a miss of an eighth of its brightness is normal
  };
  if (!run(4)) return null; if (i.still) { q[2] = q[0]; q[3] = q[1]; }
  let doubt = 1; // both ends rough but in plain view: a small sharpened ball that does not look like the drawing. Keep it, trust it less
  if (!i.still) { const c = { tail: cap(false), head: cap(true) }, both = c.tail.rough > 2 && c.head.rough > 2 && Math.min(c.tail.share, c.head.share) >= 0.6; if (both) doubt = Math.min(4, Math.max(c.tail.rough, c.head.rough)); for (const side of ['tail', 'head'] as const) if (c[side].share < 0.6 || (c[side].rough > 2 && !both)) cut = { ...cut, [side]: true }; }
  if (cut.tail && cut.head) return null; // only the middle of a streak: nothing to time it by
  if ((cut.tail || cut.head) && !run(3)) return null;
  // Errors next to each other are alike in compressed video, so the error estimate adds up 8 px tiles, not single pixels.
  const tiles = new Map<number, number[]>(), n2 = noise * noise; let hits = 0;
  for (let k = 0; k < P.n; k++) { if (!w[k]) continue; const id = (P.y[k] >> 3) * 100000 + (P.x[k] >> 3); let g = tiles.get(id); if (!g) tiles.set(id, g = new Array(NP).fill(0)); for (let j = 0; j < NP; j++) g[j] += w[k] * J[j][k] * r[k] / n2; hits++; }
  if (hits < 0.4 * P.n) return null;
  const I = A.map((_, a) => A.map((_, b) => +(a === b))), inv = solveSym(A, I), few = tiles.size / Math.max(1, tiles.size - 6), M = A.map((_, a) => A.map((_, b) => (a === b && sd[a] ? 1 / sd[a] ** 2 : 0) + few * [...tiles.values()].reduce((s, g) => s + g[a] * g[b], 0)));
  const mul = (X: number[][], Y: number[][]) => X.map(r => Y[0].map((_, c) => r.reduce((s, x, k) => s + x * Y[k][c], 0))), full = mul(mul(inv, M), inv), L = Math.hypot(q[2] - q[0], q[3] - q[1]), ux = (q[2] - q[0]) / (L || 1), uy = (q[3] - q[1]) / (L || 1);
  // On top: what no drawing gets right. Lighting and dimples miss by about 1% of a ball width; sharpening and compression by a quarter pixel. Partly shared by both ends.
  const own = (0.009 * D) ** 2 + 0.25 ** 2, cov = [0, 1, 2, 3].map(a => [0, 1, 2, 3].map(b => doubt ** 2 * (full[a][b] + 0.5 * inv[a][b]) + (a % 2 === b % 2 ? own : 0) + (a === b ? own * doubt : 0)));
  // A hidden end is placed by brightness alone, and how brightly the ball is lit is only known to about 28%: so is the length.
  for (const [o, hid] of [[0, cut.tail], [2, cut.head]] as const) if (hid) { const e = [ux, uy], x = (0.28 * Math.max(L, D)) ** 2; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) cov[o + a][o + b] += x * e[a] * e[b]; }
  if (!cov.every((r, k) => r.every(isFinite) && r[k] > 0)) return null;
  // A streak much shorter than the ball only reveals the square of its length, so say no more than that about its ends.
  if (L < 0.5 * D) { const e = [-ux, -uy, ux, uy], x = (0.12 * D) ** 2; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) cov[a][b] += x * e[a] * e[b]; }
  const along = (o: number) => Math.sqrt(ux * ux * cov[o][o] + 2 * ux * uy * cov[o][o + 1] + uy * uy * cov[o + 1][o + 1]);
  // Is there a streak at all: brighter than the background, by an amount that stands out from tile to tile.
  const C = cover(P, q); let up = 0, un = 0; for (let k = 0; k < P.n; k++) if (C.c0[k] > 0.6 * Math.min(1, 2 * q[4] / Math.max(L, 2 * q[4])) && w[k]) { up += P.I[k] - 255 * Math.exp(P.lb[k]); un++; }
  const contrast = up / Math.max(1, un), light = Math.exp(q[5]); if (!(contrast > (i.minContrast ?? 5)) || un < 0.12 * D * D / P.step ** 2 || contrast < 0.8 * noise) return null;
  if (Math.abs(q[4] - R0) > 4 * wide * R0 + 0.8 || Math.abs(Math.log(light / light0)) > 0.9) return null; // wrong width (compression also smears by most of a pixel), or too bright or dim to be this ball
  // A faint streak loses its weak ends to compression, not by the same amount each time.
  const endBiasPx = 0.5 * D * Math.min(1, 3 / contrast); for (let a = 0; a < 4; a++) cov[a][a] += endBiasPx ** 2;
  // The width as the picture alone gives it, with the expectation taken back out. In a real dim clip focus and compression widened the ball by a third, so it only speaks up about large changes.
  const all = 1 / Math.max(1e-6, full[4][4] + 0.5 * inv[4][4]), had = 1 / sd[4] ** 2, seen = Math.max(1e-9, all - had), r4 = R0 + (q[4] - R0) * (1 + had / seen), known = seen > 0.3 * had && Math.abs(r4 - R0) < 0.8 * R0, width = 2 * (known ? r4 : q[4]), widthSd = known ? Math.sqrt(4 / seen + (0.15 * D) ** 2 + 0.25) : 1e3;
  return { tail: { u: q[0], v: q[1] }, head: { u: q[2], v: q[3] }, mid: { u: (q[0] + q[2]) / 2, v: (q[1] + q[3]) / 2 }, cov, tailSeen: !cut.tail && along(0) < 0.3 * D, headSeen: !cut.head && along(2) < 0.3 * D, diameterPx: width, diameterSdPx: widthSd, lengthPx: L, light, shade: [q[6], q[7]], contrast, noise, endBiasPx };
}
