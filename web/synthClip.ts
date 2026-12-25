// Makes a 240 fps test video with a known swing and a known shot, so the whole chain can be checked against the truth.
import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny';
import { CAM, project, rng, type Shot } from '../tests/synth';
import { clubSpeedAt, pose, T_IMPACT } from '../tests/swingModel';
export interface SynthOptions { shot: Shot; fps?: number; codec?: 'hevc' | 'avc'; exposureS?: number; noise?: number; seed?: number; seconds?: number; dropFrames?: number[]; bitrate?: number }
export async function makeClip(o: SynthOptions, onProgress?: (p: number) => void) {
  const { shot, fps = 240, codec = 'hevc', exposureS = 1 / 2000, noise = 9, seed = 1, seconds = 2.45, bitrate = 60e6 } = o, W = 1920, H = 1080, r = rng(seed), at = project(shot, CAM), ppm = CAM.f / CAM.D;
  const cv = () => { const c = new OffscreenCanvas(W, H); return c.getContext('2d')!; }, X = (x: number) => CAM.u0 + x * ppm, Y = (y: number) => CAM.v0 - y * ppm;
  const bg = cv(); { // sky, trees, grass with texture
    let g = bg.createLinearGradient(0, 0, 0, 640); g.addColorStop(0, '#7fb0e0'); g.addColorStop(1, '#d6e6f2'); bg.fillStyle = g; bg.fillRect(0, 0, W, 660);
    for (let i = 0; i < 260; i++) { const x = r.u() * W, y = 560 + r.u() * 70, s = 40 + r.u() * 60; bg.fillStyle = `rgb(${30 + r.u() * 34},${66 + r.u() * 40},${34 + r.u() * 22})`; bg.beginPath(); bg.arc(x, y, s, 0, 7); bg.fill(); }
    g = bg.createLinearGradient(0, 640, 0, H); g.addColorStop(0, '#5f8f45'); g.addColorStop(1, '#4c7d35'); bg.fillStyle = g; bg.fillRect(0, 650, W, H - 650);
    for (let i = 0; i < 26000; i++) { const y = 650 + r.u() ** 0.8 * 430, l = 3 + 7 * (y - 650) / 430; bg.strokeStyle = r.u() < 0.5 ? 'rgba(130,170,80,.35)' : 'rgba(40,74,28,.35)'; bg.beginPath(); const x = r.u() * W; bg.moveTo(x, y); bg.lineTo(x + (r.u() - 0.5) * 4, y - l); bg.stroke(); }
  }
  const limb = (g: OffscreenCanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, w: number, a: string, b: string) => { const L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / L * w / 2, ny = (x2 - x1) / L * w / 2, q = g.createLinearGradient(x1 - nx, y1 - ny, x1 + nx, y1 + ny); q.addColorStop(0, b); q.addColorStop(0.45, a); q.addColorStop(1, b); g.strokeStyle = q; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  const golfer = (g: OffscreenCanvasRenderingContext2D, t: number) => {
    const p = pose(t), turn = Math.max(-1, Math.min(1, p.arm / 150)), hipX = X(-0.04 + 0.05 * Math.max(0, turn)), hipY = Y(0.93), sx = X(-0.02), sy = Y(1.47), hx = X(p.hands.x), hy = Y(p.hands.y);
    limb(g, hipX - 34, hipY, X(-0.30), Y(0.10), 64, '#3a4358', '#1f2636'); limb(g, hipX + 34, hipY, X(0.27), Y(0.10), 64, '#414b62', '#232a3b'); limb(g, X(-0.30), Y(0.06), X(-0.38), Y(0.03), 34, '#f0f0f0', '#a9a9a9'); limb(g, X(0.27), Y(0.06), X(0.37), Y(0.03), 34, '#f0f0f0', '#a9a9a9');
    limb(g, hipX, hipY - 10, sx, sy + 40, 128, '#c33a3a', '#7d1f22'); const sh = 62 * (1 - 0.35 * Math.abs(turn)); limb(g, sx - sh, sy + 16, sx + sh, sy + 16, 74, '#cf4141', '#8a2528');
    limb(g, sx, sy - 10, sx, sy - 40, 38, '#d9a17c', '#a26f50'); g.fillStyle = '#dba681'; g.beginPath(); g.ellipse(sx, Y(1.68), 38, 48, 0, 0, 7); g.fill(); g.fillStyle = '#20283a'; g.beginPath(); g.ellipse(sx, Y(1.735), 42, 27, 0, Math.PI, 0); g.fill(); g.fillRect(sx - 42, Y(1.735) - 2, 84, 8);
    g.fillStyle = '#2b1c14'; for (const e of [-14, 14]) { g.beginPath(); g.ellipse(sx + e, Y(1.69), 4, 3, 0, 0, 7); g.fill(); } g.fillStyle = '#b57c5a'; g.fillRect(sx - 3, Y(1.68), 6, 12); g.fillStyle = '#8c4a3c'; g.fillRect(sx - 10, Y(1.645), 20, 3);
    limb(g, sx - sh, sy + 20, hx - 5, hy, 34, '#d9a17c', '#a26f50'); limb(g, sx + sh, sy + 20, hx + 5, hy, 34, '#e0aa85', '#a8755a'); g.fillStyle = '#e6b491'; g.beginPath(); g.arc(hx, hy, 20, 0, 7); g.fill();
  };
  const club = (g: OffscreenCanvasRenderingContext2D, t: number) => { const p = pose(t), hx = X(p.hands.x), hy = Y(p.hands.y), cx = X(p.head.x), cy = Y(p.head.y), a = Math.atan2(cy - hy, cx - hx); g.strokeStyle = '#d5d9de'; g.lineWidth = 4; g.lineCap = 'butt'; g.beginPath(); g.moveTo(hx, hy); g.lineTo(cx, cy); g.stroke(); g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = '#15171c'; g.beginPath(); g.ellipse(0, 0, 13, 20, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.45)'; g.beginPath(); g.ellipse(-4, -6, 3, 7, 0, 0, 7); g.fill(); g.restore(); };
  const ball = (g: OffscreenCanvasRenderingContext2D, t: number) => { const q = t <= T_IMPACT ? { u: CAM.u0, v: CAM.v0, d: CAM.f * 0.04267 / CAM.D } : at(t - T_IMPACT); if (q.u > W + 40) return; const R = q.d / 2, s = g.createRadialGradient(q.u - R * 0.35, q.v - R * 0.4, R * 0.1, q.u, q.v, R * 1.05); s.addColorStop(0, '#ffffff'); s.addColorStop(0.6, '#f1f1ec'); s.addColorStop(1, '#b9bdb6'); g.fillStyle = s; g.beginPath(); g.arc(q.u, q.v, R, 0, 7); g.fill(); };
  const grain = [0, 1, 2, 3].map(() => { const c = new OffscreenCanvas(480, 270), g = c.getContext('2d')!, d = g.createImageData(480, 270); for (let i = 0; i < d.data.length; i += 4) { const v = r.n() * noise; d.data[i] = d.data[i + 1] = d.data[i + 2] = v > 0 ? 255 : 0; d.data[i + 3] = Math.min(60, Math.abs(v)); } g.putImageData(d, 0, 0); return c; });
  const main = cv(), tmp = cv(), target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), src = new CanvasSource(main.canvas, { codec, bitrate, keyFrameInterval: 0.5 }); out.addVideoTrack(src); await out.start();
  const N = Math.round(seconds * fps), skip = new Set(o.dropFrames ?? []);
  for (let i = 0; i < N; i++) {
    if (skip.has(i)) continue; const t = i / fps, fast = Math.abs(t - T_IMPACT) < 0.45 && t > T_IMPACT - 0.3, S = fast ? 10 : 1;
    for (let k = 0; k < S; k++) { const u = t + (S === 1 ? 0 : (k + 0.5) / S - 0.5) * exposureS, g = S === 1 ? main : tmp; g.globalAlpha = 1; g.drawImage(bg.canvas, 0, 0); golfer(g, u); g.fillStyle = 'rgba(20,45,12,.35)'; g.beginPath(); g.ellipse(CAM.u0 + 5, CAM.v0 + 8, 12, 3.5, 0, 0, 7); if (t <= T_IMPACT) g.fill(); ball(g, u); club(g, u); if (S > 1) { main.globalAlpha = 1 / (k + 1); main.drawImage(tmp.canvas, 0, 0); main.globalAlpha = 1; } }
    if (noise) main.drawImage(grain[i % 4], Math.floor(r.u() * -200), Math.floor(r.u() * -100), 480 * 5, 270 * 5);
    await src.add(t, 1 / fps); if (i % 30 === 0) onProgress?.(i / N);
  }
  await out.finalize(); const blob = new Blob([target.buffer!], { type: 'video/mp4' });
  const head = (t: number) => { const p = pose(t).head; return { x: X(p.x), y: Y(p.y) }; };
  return { blob, truth: { impactS: T_IMPACT, clubMph: clubSpeedAt(T_IMPACT) / 0.44704, ballMph: shot.ballMph, launchDeg: shot.launchDeg, startDeg: shot.startDeg, spinRpm: shot.spinRpm, ballDiameterPx: CAM.f * 0.04267 / CAM.D, head } };
}
