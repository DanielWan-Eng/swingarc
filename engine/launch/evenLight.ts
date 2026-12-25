// Lamps on mains power pulse 100 or 120 times a second, so at 240 pictures a second each one is lit differently, and differently
// from line to line. Brings every picture to the same light, patch by patch. A ball or club covers too little of a patch to matter.
export function evenLight(F: Float32Array[], W: number, H: number): Float32Array[] {
  const n = F.length; if (n < 5) return F; const cw = Math.max(16, Math.round(W / 14)), ch = Math.max(12, Math.round(H / 12)), nx = Math.ceil(W / cw), ny = Math.ceil(H / ch), some = F.length > 15 ? F.filter((_, i) => i % Math.ceil(n / 15) === 0) : F;
  const spots: number[][] = [], base: number[][] = [], v = new Array<number>(some.length);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const s: number[] = [], b: number[] = [], x1 = Math.min(W, (i + 1) * cw), y1 = Math.min(H, (j + 1) * ch), d = Math.max(1, Math.floor(Math.sqrt((x1 - i * cw) * (y1 - j * ch) / 160)));
    for (let y = j * ch; y < y1; y += d) for (let x = i * cw; x < x1; x += d) { const k = y * W + x; for (let q = 0; q < some.length; q++) v[q] = some[q][k]; v.sort((a, c) => a - c); const m = v[v.length >> 1]; if (m > 6 && m < 245) { s.push(k); b.push(m); } } spots.push(s); base.push(b); }
  const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1], gains = F.map(f => { const all: number[] = [], g = spots.map((s, c) => { if (s.length < 12) return NaN; const m = mid(s.map((k, q) => f[k] / base[c][q])); all.push(m); return m; }), whole = all.length ? mid(all) : 1; return g.map(x => isNaN(x) ? whole : x); });
  const swing = Math.max(...gains.map(g => mid(g.map(x => Math.abs(x - 1))))); if (swing < 0.012) return F; // steady light
  return F.map((f, t) => { const g = gains[t], o = new Float32Array(W * H);
    for (let y = 0, k = 0; y < H; y++) { const b = Math.min(ny - 1, Math.max(0, (y + 0.5) / ch - 0.5)), j = Math.min(ny - 2, b | 0), q = ny > 1 ? b - j : 0, J = Math.max(0, j) * nx, K = ny > 1 ? J + nx : J;
      for (let x = 0; x < W; x++, k++) { const a = Math.min(nx - 1, Math.max(0, (x + 0.5) / cw - 0.5)), i = Math.max(0, Math.min(nx - 2, a | 0)), p = nx > 1 ? a - i : 0, e = nx > 1 ? 1 : 0; o[k] = f[k] / Math.max(0.2, (1 - q) * ((1 - p) * g[J + i] + p * g[J + i + e]) + q * ((1 - p) * g[K + i] + p * g[K + i + e])); } }
    return o; });
}
