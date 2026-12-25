// Broadcast graphics, drawn the same way in the viewer and in the exported MP4. Everything depends only on the frame's own time.
export interface ClubSample { t: number; x: number; y: number; speed: number; phase: 'back' | 'down'; /** the club was out of sight just before this point */ gap?: boolean }
export interface Card { id: string; title: string; value: string; unit: string; range?: string; label: 'measured' | 'calculated' | 'estimated'; at: number }
export interface BallSample { t: number; x: number; y: number }
export interface Scene {
  width: number; height: number; club: ClubSample[]; ball: BallSample[]; ballExit: ((t: number) => { x: number; y: number }) | null; impactT: number;
  cards: Card[]; flight: { path: { x: number; y: number }[]; carryYd: number; apexYd: number } | null; side: 'left' | 'right'; maxSpeed: number;
}
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** The path up to time t, cut exactly at t. */
function upTo<T extends { t: number; x: number; y: number; gap?: boolean }>(p: T[], t: number): T[] {
  if (!p.length || t < p[0].t) return [];
  const n = p.findIndex(q => q.t > t); if (n === -1) return p.slice();
  const a = p[n - 1], b = p[n], k = (t - a.t) / (b.t - a.t), out = p.slice(0, n);
  if (k > 1e-9 && !b.gap) out.push({ ...a, gap: false, t, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) });
  return out;
}
export const trailUntil = (club: ClubSample[], t: number) => upTo(club, t);
/** Splits the trail where the club was out of sight. */
export function segments(p: ClubSample[]): ClubSample[][] { const o: ClubSample[][] = []; p.forEach((q, i) => { if (!i || q.gap) o.push([]); o[o.length - 1].push(q); }); return o; }
/** Takes out frame-to-frame wobble with a short curve fit centred on each point, so the trail neither lags nor cuts corners. Drawing only: measurements use the raw points. */
export function smoothTrail(p: ClubSample[], reach = 3, slowPx = 55, slowReach = 9): ClubSample[] {
  return segments(p).flatMap(s => s.map((q, i) => {
    let n = Math.min(reach, i, s.length - 1 - i); if (n < 2) return q;
    while (n < slowReach && n < i && n < s.length - 1 - i && Math.hypot(s[i + n + 1].x - s[i - n - 1].x, s[i + n + 1].y - s[i - n - 1].y) < 2 * slowPx) n++; // slow club: more frames cover the same short distance
    let m0 = 0, m2 = 0, m4 = 0; const a = { x: 0, y: 0 }, b = { x: 0, y: 0 }; // least-squares parabola, evaluated at its centre
    for (let k = -n; k <= n; k++) { const r = s[i + k]; m0++; m2 += k * k; m4 += k ** 4; a.x += r.x; a.y += r.y; b.x += k * k * r.x; b.y += k * k * r.y; }
    const d = m0 * m4 - m2 * m2; return { ...q, x: (m4 * a.x - m2 * b.x) / d, y: (m4 * a.y - m2 * b.y) / d };
  }));
}
/** Drops up to three points at each end of a stretch that double back: the clubhead was only partly in the picture. */
export function trimHooks(p: ClubSample[]): ClubSample[] {
  const head = (s: ClubSample[]) => { let cut = 0; for (let i = 0; i < 3 && s.length > i + 7; i++) { const a = { x: s[i + 1].x - s[i].x, y: s[i + 1].y - s[i].y }, b = { x: s[i + 6].x - s[i + 2].x, y: s[i + 6].y - s[i + 2].y }; if (a.x * b.x + a.y * b.y < 0) cut = i + 1; } return s.slice(cut); };
  return segments(p).flatMap((s, i) => { const q = head(head(s).reverse()).reverse(); return q.map((c, j) => ({ ...c, gap: i > 0 && j === 0 })); });
}
export const overlayScale = (width: number, height: number) => Math.min(width, height) / 1080 || 1;
export function tracerAt(s: Pick<Scene, 'ball' | 'ballExit' | 'impactT' | 'width' | 'height'>, t: number) {
  if (t < s.impactT || !s.ball.length) return { tracked: [] as BallSample[], modelled: [] as BallSample[] };
  const tracked = upTo(s.ball, t), end = s.ball[s.ball.length - 1], modelled: BallSample[] = [];
  if (t > end.t && s.ballExit) { modelled.push(end); const n = 24; for (let i = 1; i <= n; i++) { const u = i === n ? t : lerp(end.t, t, i / n); modelled.push({ t: u, ...s.ballExit(u) }); } }
  return { tracked, modelled };
}
export const cardsAt = (s: Pick<Scene, 'cards'>, t: number) => s.cards.filter(c => t >= c.at);
export function speedColor(v: number, alpha = 1) { // yellow, orange, red as speed builds
  const st = [[255, 214, 64], [255, 138, 30], [240, 32, 40]], u = Math.max(0, Math.min(1, v)) * 2, i = Math.min(1, Math.floor(u)), k = u - i;
  return `rgba(${st[i].map((c, j) => Math.round(lerp(c, st[i + 1][j], k))).join(',')},${alpha})`;
}
/** Smooth points along the trail so it shows curves, not corners. */
function curve(p: ClubSample[], per = 5): ClubSample[] {
  if (p.length < 3) return p; const o: ClubSample[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    const f = (k: 'x' | 'y', u: number) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3);
    for (let n = 0; n < per; n++) { const u = n / per; o.push({ t: lerp(b.t, c.t, u), x: f('x', u), y: f('y', u), speed: lerp(b.speed, c.speed, u), phase: b.phase }); }
  }
  o.push(p[p.length - 1]); return o;
}
const FONT = '"Barlow Condensed","Arial Narrow","Helvetica Neue",Arial,sans-serif';
export function drawOverlay(g: Ctx, s: Scene, t: number, layers: { trail?: boolean; tracer?: boolean; cards?: boolean } = {}) {
  const { trail = true, tracer = true, cards = true } = layers, k = overlayScale(s.width, s.height);
  g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
  if (trail) for (const part of segments(trailUntil(s.club, t))) drawTrail(g, curve(part), s.maxSpeed, k);
  if (tracer) drawTracer(g, s, t, k);
  if (cards) { drawCards(g, s, t, k); drawFlight(g, s, t, k); }
  g.restore();
}
function drawTrail(g: Ctx, p: ClubSample[], max: number, k: number) {
  const stroke = (pts: ClubSample[], w: number, col: (q: ClubSample, i: number) => string) => {
    for (let i = 1; i < pts.length; i++) { g.strokeStyle = col(pts[i], i); g.lineWidth = w; g.beginPath(); g.moveTo(pts[i - 1].x, pts[i - 1].y); g.lineTo(pts[i].x, pts[i].y); g.stroke(); }
  };
  const back = p.filter(q => q.phase === 'back'), down = p.filter(q => q.phase === 'down'); if (back.length && down.length) down.unshift({ ...back[back.length - 1], phase: 'down' });
  const outline = (pts: ClubSample[], w: number, a: number) => { if (pts.length < 2) return; g.strokeStyle = `rgba(6,14,28,${a})`; g.lineWidth = w; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke(); };
  outline(back, 9 * k, 0.45); stroke(back, 4.5 * k, () => 'rgba(150,205,255,0.95)');
  outline(down, 17 * k, 0.55); stroke(down, 11 * k, q => speedColor(q.speed / max)); stroke(down, 3 * k, () => 'rgba(255,255,255,0.75)');
}
function drawTracer(g: Ctx, s: Scene, t: number, k: number) {
  const { tracked, modelled } = tracerAt(s, t);
  const run = (p: BallSample[], w: number, c: string) => { if (p.length < 2) return; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke(); };
  run(tracked, 13 * k, 'rgba(6,14,28,0.6)'); run(tracked, 7.5 * k, '#ff2b2b'); run(tracked, 2.5 * k, 'rgba(255,235,235,0.9)');
  if (modelled.length) { g.setLineDash([18 * k, 14 * k]); run(modelled, 10 * k, 'rgba(6,14,28,0.5)'); run(modelled, 5.5 * k, '#ff7a7a'); g.setLineDash([]); }
}
const EASE = 0.05;
function panel(g: Ctx, x: number, y: number, w: number, h: number, bar: string, k: number) { g.fillStyle = 'rgba(8,20,43,0.86)'; g.beginPath(); g.roundRect(x, y, w, h, 7 * k); g.fill(); g.fillStyle = bar; g.fillRect(x, y + 7 * k, 6 * k, h - 14 * k); }
function drawCards(g: Ctx, s: Scene, t: number, k: number) {
  const w = 300 * k, h = 116 * k, gap = 12 * k, x0 = s.side === 'left' ? 36 * k : s.width - w - 36 * k; let y = 40 * k;
  for (const c of cardsAt(s, t)) {
    const a = Math.min(1, (t - c.at) / EASE + 0.15), x = x0 + (s.side === 'left' ? -1 : 1) * (1 - a) * 40 * k; g.globalAlpha = a;
    panel(g, x, y, w, h, c.label === 'measured' ? '#ffcf3f' : '#6fb7ff', k);
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#b9c8e4'; g.font = `600 ${23 * k}px ${FONT}`; g.fillText(c.title, x + 22 * k, y + 31 * k);
    g.fillStyle = '#fff'; g.font = `700 ${62 * k}px ${FONT}`; g.fillText(c.value, x + 22 * k, y + 87 * k); const vw = g.measureText(c.value).width;
    g.font = `600 ${25 * k}px ${FONT}`; g.fillStyle = '#dfe8f8'; g.fillText(c.unit, x + 30 * k + vw, y + 87 * k);
    if (c.range) { g.textAlign = 'right'; g.fillText(c.range, x + w - 14 * k, y + 87 * k); }
    g.textAlign = 'left'; g.font = `500 ${15 * k}px ${FONT}`; g.fillStyle = '#8fa3c7'; g.fillText(c.label === 'measured' ? 'measured from video' : c.label, x + 22 * k, y + 107 * k);
    g.globalAlpha = 1; y += h + gap;
  }
}
/** Side view of the whole modelled flight. Dashed, because it is calculated. */
function drawFlight(g: Ctx, s: Scene, t: number, k: number) {
  const carry = s.cards.find(c => c.id === 'carry'); if (!s.flight || !carry || t < carry.at) return;
  const w = 300 * k, h = 150 * k, x = s.side === 'left' ? 36 * k : s.width - w - 36 * k, y = 40 * k + s.cards.length * 128 * k, a = Math.min(1, (t - carry.at) / EASE + 0.15), P = s.flight.path, end = P[P.length - 1].x;
  g.globalAlpha = a; panel(g, x, y, w, h, '#6fb7ff', k); const sc = (w - 52 * k) / end, X = (m: number) => x + 28 * k + m * sc, Y = (m: number) => y + h - 38 * k - m * sc * 1.6;
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1.5 * k; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(end), Y(0)); g.stroke();
  const n = Math.max(2, Math.round(P.length * Math.min(1, (t - carry.at) / 0.12))); g.setLineDash([9 * k, 6 * k]); g.strokeStyle = '#ff7a7a'; g.lineWidth = 3.5 * k; g.beginPath(); P.slice(0, n).forEach((q, i) => i ? g.lineTo(X(q.x), Y(q.y)) : g.moveTo(X(q.x), Y(q.y))); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#b9c8e4'; g.font = `600 ${17 * k}px ${FONT}`; g.textAlign = 'left'; g.fillText(`PEAK ${Math.round(s.flight.apexYd * 3)} FT`, x + 22 * k, y + h - 13 * k); g.textAlign = 'right'; g.fillText('MODELLED FLIGHT', x + w - 14 * k, y + h - 13 * k); g.globalAlpha = 1;
}
