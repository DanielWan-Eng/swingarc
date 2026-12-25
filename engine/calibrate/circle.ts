// Measures the ball's centre and size to a fraction of a pixel.
// It looks for a ring of bright-to-dark edges, so side lighting, dimples and a tee do not pull it off.
import { alignedGroups, averageAligned, changedDisc } from './align';
import { bestSmallBall, fitSmallBall, toLight } from './smallBall';
export interface Circle { x: number; y: number; r: number; rmsPx: number; edges: number; contrast: number; sdDiameterPx: number } // sdDiameterPx: 1 sd of everything that can shift the size, checked on held-out pictures
export function averageGray(frames: Float32Array[]): Float32Array {
  const out = new Float32Array(frames[0].length);
  for (const f of frames) for (let i = 0; i < out.length; i++) out[i] += f[i] / frames.length;
  return out;
}
function kasa(P: [number, number][], bx: number, by: number) {
  const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (const [a, b] of P) { const v = [a - bx, b - by, 1], z = v[0] ** 2 + v[1] ** 2; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) A[i][j] += v[i] * v[j]; A[i][3] += v[i] * z; } }
  for (let i = 0; i < 3; i++) for (let r = 0; r < 3; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 4; c++) A[r][c] -= f * A[i][c]; }
  const p = A[0][3] / A[0][0] / 2, q = A[1][3] / A[1][1] / 2;
  return { x: bx + p, y: by + q, r: Math.sqrt(A[2][3] / A[2][2] + p * p + q * q) };
}
/** Sizes a ball that stays put, from many frames. Each frame is first lined up with the middle one, so a hand-held phone does not
 *  smear the average. `gone`: frames from after the ball has left, which show the ground behind it. Separate groups of frames show what noise is left. */
export function measureRestingBall(frames: Float32Array[], W: number, H: number, guess: { x: number; y: number; r: number }, gone: Float32Array[] = []): Circle | null {
  if (!frames.length || !(guess.r > 0)) return null; const ref = frames[frames.length >> 1], R = guess.r, G = Math.min(4, Math.floor(frames.length / 3)), A = alignedGroups(ref, frames, W, H, guess, 0, 1.6 * R + 8, Math.max(1, G)), all = A?.gray ?? averageGray(frames); // every G-th frame to a group, so a slow change of light or focus reaches all groups alike
  const bare = gone.length ? averageAligned(all, gone, W, H, guess, 1.3 * R + 2, 2 * R + 14) : null, ground = bare && bare.left < 0.35 ? bare.gray : undefined; // if the ground no longer matches, it moved or was dug up, so do without it
  const disc = ground && changedDisc(all, ground, W, H, guess), rings = [0.85, 1, 1.15].map(f => findRing(all, W, H, { ...guess, r: f * R })).filter(q => q !== null).sort((a, b) => b.edges / (0.1 + b.rmsPx) - a.edges / (0.1 + a.rmsPx)), ring = rings[0] ?? null;
  const c = size(all, W, H, ring, [...(disc ? [disc] : []), guess], ground, false); if (!c) return null; if (c.r >= SMALL) return c;
  const d = (A?.groups ?? []).map(g => fitSmallBall(g, W, H, c, ground, { near: true })).filter(q => q !== null).map(q => 2 * q.r);
  const m = d.reduce((s, x) => s + x, 0) / d.length, sd = d.length > 1 ? Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (d.length - 1) / d.length) : 0.05;
  return { ...c, sdDiameterPx: Math.hypot(c.sdDiameterPx, sd) };
}
type Ring = Omit<Circle, 'sdDiameterPx'>;
const SMALL = 32; // below this radius the rim's shading and the phone's sharpening would shift the edge, so the whole ball is fitted instead
/** From the ring, and from other sensible starts, to the size and its doubt. */
function size(gray: Float32Array, W: number, H: number, ring: Ring | null, more: { x: number; y: number; r: number }[], ground?: Float32Array, quick = false): Circle | null {
  const f = ring ?? more[0]; if (!f) return null;
  if (f.r < SMALL) {
    const far = more.filter(q => Math.abs(q.r / f.r - 1) > 0.1), s = bestSmallBall(gray, W, H, [f, ...(quick ? [] : [{ ...f, r: 0.85 * f.r }, { ...f, r: 1.18 * f.r }, ...far])], ground);
    if (s) return { x: s.x, y: s.y, r: s.r, rmsPx: ring && Math.abs(s.r / ring.r - 1) < 0.15 ? ring.rmsPx : 0.5, edges: ring?.edges ?? 0, contrast: ring?.contrast ?? 0, sdDiameterPx: Math.hypot(0.17, 8 * s.sdR, s.sway ?? 0) }; // sway is in radius px at the ends of what phones do, so in width it is about 1 sd
  }
  return ring && { ...ring, sdDiameterPx: Math.hypot(0.35, 0.004 * 2 * ring.r, 2 * ring.rmsPx / Math.sqrt(ring.edges / 6)) };
}
export function measureCircle(gray: Float32Array, W: number, H: number, guess: { x: number; y: number; r: number }, ground?: Float32Array, quick = false): Circle | null { const f = findRing(gray, W, H, guess); return f && size(gray, W, H, f, [guess], ground, quick); }
/** The outline alone: a circle through the edge found on each spoke. */
function findRing(gray: Float32Array, W: number, H: number, guess: { x: number; y: number; r: number }): Ring | null {
  // Work in log brightness. A sphere darkens toward its edge, so in plain brightness the strongest step on the
  // shaded side sits inside the ball. In log brightness it sits at the true outline.
  let floor = Infinity; for (const x of gray) if (x < floor) floor = x;
  const g = gray.map(x => 100 * Math.log(Math.max(0, x - Math.max(0, floor)) + Math.max(0, floor) + 12));
  const light = gray.map(v => toLight(v)), sample = (g: Float32Array, x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) return NaN;
    const a = x - ix, b = y - iy, o = iy * W + ix;
    return (g[o] * (1 - a) + g[o + 1] * a) * (1 - b) + (g[o + W] * (1 - a) + g[o + W + 1] * a) * b;
  };
  const S = (x: number, y: number) => sample(g, x, y);
  const NA = 72, dirs = Array.from({ length: NA }, (_, k) => [Math.cos(k * 2 * Math.PI / NA), Math.sin(k * 2 * Math.PI / NA)]);
  // Local contrast sets the cap, so one bright highlight cannot outvote the rest of the ring.
  const near: number[] = [], R = guess.r;
  for (let y = -1.8 * R; y <= 1.8 * R; y += R / 6) for (let x = -1.8 * R; x <= 1.8 * R; x += R / 6) { const s = S(guess.x + x, guess.y + y); if (!isNaN(s)) near.push(s); }
  near.sort((a, b) => a - b);
  const span = near[Math.floor(near.length * 0.95)] - near[Math.floor(near.length * 0.05)];
  if (!(span > 15)) return null;
  const score = (x: number, y: number, r: number, h: number, cap: number) => {
    let s = 0;
    for (const [c, d] of dirs) { const e = S(x + (r - h) * c, y + (r - h) * d) - S(x + (r + h) * c, y + (r + h) * d); if (!isNaN(e)) s += Math.max(-cap / 2, Math.min(cap, e)); }
    return s / NA;
  };
  let best = { ...guess, s: -1e9 };
  const h1 = Math.max(0.9, R * 0.06), cap = span * 0.22;
  for (let r = R * 0.7; r <= R * 1.45; r += R * 0.05) for (let y = -0.35 * R; y <= 0.35 * R; y += R * 0.07) for (let x = -0.35 * R; x <= 0.35 * R; x += R * 0.07) {
    const s = score(guess.x + x, guess.y + y, r, h1, cap); if (s > best.s) best = { x: guess.x + x, y: guess.y + y, r, s };
  }
  for (let st = R * 0.04; st > 0.02; st /= 2) for (let moved = true, n = 0; moved && n < 40; n++) {
    moved = false;
    for (const [dx, dy, dr] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const c = { x: best.x + dx * st, y: best.y + dy * st, r: best.r + dr * st }, s = score(c.x, c.y, c.r, Math.max(0.75, Math.min(h1, st * 2)), cap);
      if (s > best.s || (dx === 1 && !n && !moved && (best.s = score(best.x, best.y, best.r, Math.max(0.75, Math.min(h1, st * 2)), cap)) < s)) { best = { ...c, s }; moved = true; }
    }
  }
  // Sub-pixel edge on each spoke: the centre of the brightness step near the ring.
  const w = Math.max(1.6, best.r * 0.05), E: [number, number][] = [], steps: number[] = [], q = 0.25;
  for (let k = 0; k < 180; k++) {
    const c = Math.cos(k * Math.PI / 90), d = Math.sin(k * Math.PI / 90), e: number[] = [];
    for (let r = best.r - w; r <= best.r + w; r += q) e.push(S(best.x + (r - 0.6) * c, best.y + (r - 0.6) * d) - S(best.x + (r + 0.6) * c, best.y + (r + 0.6) * d));
    const m = e.reduce((b, v, i) => v > e[b] ? i : b, 0);
    if (!(e[m] > span * 0.05) || m === 0 || m === e.length - 1) continue;
    const den = e[m - 1] - 2 * e[m] + e[m + 1], r = best.r - w + (m + (den < 0 ? 0.5 * (e[m - 1] - e[m + 1]) / den : 0)) * q;
    // Log brightness finds the outline but leans outward. Halfway in light, not in picture brightness, is where the edge really is.
    const e1 = Math.min(1.75, best.r * 0.15), L = (r: number) => sample(light, best.x + r * c, best.y + r * d), mid = (L(r - e1) + L(r + e1)) / 2;
    let a = r - e1, b = r + e1; if (!(L(a) > L(b))) continue;
    for (let n = 0; n < 12; n++) { const x = (a + b) / 2; if (L(x) > mid) a = x; else b = x; }
    E.push([best.x + a * c, best.y + a * d]); steps.push(L(r - e1) - L(r + e1));
  }
  if (E.length < 80) return null;
  // Where the shaded side is as dark as the grass there is no real edge, only texture. Trust the spokes with a clear step, if they go far enough round.
  const clear = 0.4 * [...steps].sort((a, b) => a - b)[Math.floor(steps.length * 0.75)], strong = E.filter((_, i) => steps[i] >= clear);
  let P = strong.length >= 80 ? strong : E, f = kasa(P, best.x, best.y);
  for (let k = 0; k < 10; k++) {
    const e = P.map(([a, b]) => Math.abs(Math.hypot(a - f.x, b - f.y) - f.r)), md = [...e].sort((a, b) => a - b)[e.length >> 1];
    const Q = P.filter((_, i) => e[i] < Math.max(0.25, 3 * md)); if (Q.length === P.length || Q.length < 60) break;
    P = Q; f = kasa(P, best.x, best.y);
  }
  const rms = Math.sqrt(P.reduce((s, [a, b]) => s + (Math.hypot(a - f.x, b - f.y) - f.r) ** 2, 0) / P.length);
  if (!isFinite(f.r) || rms > Math.max(0.5, f.r * 0.008)) return null; // a scattered ring means the outline was not found
  return { ...f, rmsPx: rms, edges: P.length, contrast: span };
}
