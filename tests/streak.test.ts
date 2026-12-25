// The blurred ball as a picture: where it was when the shutter opened and closed.
import { describe, expect, test } from 'vitest';
import { fitStreak } from '../engine/ball/streak';
import { rng } from './synth';
import { expose, grass, LOOK, type Look } from './streakScene';
const quant = (a: number[], q: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * q)];
/** One random streak. All sizes, tone curves, lights and shades differ from shot to shot. */
function one(seed: number, o: { D?: number; L?: number; off?: number; look?: Partial<Look>; cutX?: number } = {}) {
  const g = rng(seed), D = o.D ?? 14 + 20 * g.u(), L = o.L ?? D * (1 + 3.5 * g.u()), a = (5 + 12 * g.u()) * Math.PI / 180, W = Math.ceil(L + 5 * D), H = Math.ceil(L * 0.35 + 4 * D);
  const look = { ...LOOK, gamma: 1.9 + 0.6 * g.u(), ballLight: 0.65 + 0.3 * g.u(), shade: 0.5 * g.u(), noise: 1.5 + 2.5 * g.u(), block: 1 + 2 * g.u(), W, H, ...o.look, seed }, bg = grass(look);
  const tail = { u: 2.2 * D + g.u(), v: H - 1.8 * D + g.u() }, head = { u: tail.u + L * Math.cos(a), v: tail.v - L * Math.sin(a) }, at = (t: number) => ({ u: tail.u + t * (head.u - tail.u), v: tail.v + t * (head.v - tail.v) });
  const im = expose(bg, at, D, 0, 1, look), n = o.off ?? 0.25 * D, start = { tail: { u: tail.u + n * g.n(), v: tail.v + 0.3 * n * g.n() }, head: { u: head.u + n * g.n(), v: head.v + 0.3 * n * g.n() } };
  return { im, bg, W, H, D, L, a, tail, head, start, look };
}
describe('fitting the streak itself', () => {
  test('60 streaks, 1 to 4.5 ball widths of blur: both ends close, and the stated range holds the truth', () => {
    const mid: number[] = [], end: number[] = []; let hit = 0, n = 0, lost = 0;
    for (let s = 1001; s <= 1060; s++) { // seeds 1 to 60 were used to set the error floor, these were not
      const q = one(s), r = fitStreak({ frame: q.im, background: q.bg, W: q.W, H: q.H, start: q.start, diameterPx: q.D, ballLight: q.look.ballLight }); if (!r) { lost++; continue; }
      const c = Math.cos(q.a), d = -Math.sin(q.a), E = [r.tail.u - q.tail.u, r.tail.v - q.tail.v, r.head.u - q.head.u, r.head.v - q.head.v], al = (w: number[]) => { const e = w.reduce((x, y, i) => x + y * E[i], 0), v = w.reduce((x, y, i) => x + y * w.reduce((p, z, j) => p + z * r.cov[i][j], 0), 0); hit += +(Math.abs(e) < 1.96 * Math.sqrt(v)); n++; return Math.abs(e) / q.D; };
      end.push(al([c, d, 0, 0]), al([0, 0, c, d])); mid.push(al([c / 2, d / 2, c / 2, d / 2])); al([-d / 2, c / 2, -d / 2, c / 2]); expect(r.tailSeen && r.headSeen, `seed ${s}`).toBe(true);
    }
    console.log(`streak fit, share of a ball width: ends median ${quant(end, 0.5).toFixed(3)} p95 ${quant(end, 0.95).toFixed(3)} | middle median ${quant(mid, 0.5).toFixed(3)} p95 ${quant(mid, 0.95).toFixed(3)} | coverage ${(hit / n).toFixed(3)} lost ${lost}`);
    expect(lost).toBeLessThan(2); expect(quant(mid, 0.95)).toBeLessThan(0.05); expect(quant(end, 0.95)).toBeLessThan(0.15); expect(hit / n).toBeGreaterThan(0.9);
  });
  test('sun from above, underside darker than the grass, very short exposure: the resting ball shows how it is lit, so it is not lost', () => {
    const e: number[] = []; let lost = 0;
    for (let s = 1; s <= 30; s++) {
      const q = one(700 + s, { D: 10 + 0.3 * s, L: 3 + 0.25 * s, look: { shade: 0.95, ballLight: 0.75 } }), rest = { u: 2.5 * q.D, v: q.H / 2 }, still = expose(q.bg, () => rest, q.D, 5, 1, q.look), lit = fitStreak({ frame: still, background: q.bg, W: q.W, H: q.H, start: { tail: rest, head: rest }, diameterPx: q.D, still: true }); expect(lit, `seed ${s} at rest`).not.toBeNull(); expect(Math.hypot(lit!.mid.u - rest.u, lit!.mid.v - rest.v)).toBeLessThan(0.1 * q.D);
      const r = fitStreak({ frame: q.im, background: q.bg, W: q.W, H: q.H, start: q.start, diameterPx: q.D, ballLight: lit!.light, shade: lit!.shade }); if (!r) { lost++; continue; } e.push(Math.hypot(r.mid.u - (q.tail.u + q.head.u) / 2, r.mid.v - (q.tail.v + q.head.v) / 2) / q.D);
    }
    console.log(`lit from above: lost ${lost}/30, middle median ${quant(e, 0.5).toFixed(3)} p95 ${quant(e, 0.95).toFixed(3)} ball widths`); expect(lost).toBeLessThan(2); expect(quant(e, 0.95)).toBeLessThan(0.08);
  });
  test('running out of the picture: the end inside is still measured, the other is not claimed', () => {
    const e: number[] = [];
    for (let s = 1; s <= 25; s++) {
      const q = one(200 + s, { L: undefined }), W = Math.round(q.tail.u + 0.7 * (q.head.u - q.tail.u)), crop = (a: Float32Array) => { const o = new Float32Array(W * q.H); for (let y = 0; y < q.H; y++) for (let x = 0; x < W; x++) o[y * W + x] = a[y * q.W + x]; return o; };
      const r = fitStreak({ frame: crop(q.im), background: crop(q.bg), W, H: q.H, start: { tail: q.start.tail, head: { u: W - 1, v: q.tail.v + 0.7 * (q.head.v - q.tail.v) } }, diameterPx: q.D, ballLight: q.look.ballLight })!; expect(r, `seed ${s}`).not.toBeNull();
      if (q.L > 1.8 * q.D) { expect(r.headSeen, `seed ${s}`).toBe(false); expect(r.tailSeen).toBe(true); } e.push(Math.hypot(r.tail.u - q.tail.u, r.tail.v - q.tail.v) / q.D);
    }
    console.log(`cut by the picture edge, inner end: median ${quant(e, 0.5).toFixed(3)} p95 ${quant(e, 0.95).toFixed(3)} ball widths`); expect(quant(e, 0.9)).toBeLessThan(0.25);
  });
  test('nothing there: no streak', () => { let n = 0; for (let s = 1; s <= 20; s++) { const q = one(400 + s), im = expose(q.bg, null, q.D, 0, 1, q.look, undefined, 1); if (fitStreak({ frame: im, background: q.bg, W: q.W, H: q.H, start: q.start, diameterPx: q.D, ballLight: q.look.ballLight })) n++; } expect(n).toBe(0); });
});
