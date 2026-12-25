// Solids that make up the golfer, the club, passers-by and their shadows.
import type { Vec3 } from '../../engine/flight/fly';
import { add, mul, unit } from './camera';
import type { Light, Mat, Solid } from './raster';
import { CLUB, type ClubKind, type Pose } from './swing';
export interface Dress { shirt: Mat; trousers: Mat; skin: Mat; shoes: Mat; glove: Mat; hair: Mat; crown: Mat; face: Mat; shaft: Mat; grip: Mat }
const ball = (c: Vec3, r: number, m: Mat): Solid => ({ c, ax: [[r, 0, 0], [0, r, 0], [0, 0, r]], m }), bar = (a: Vec3, b: Vec3, ra: number, rb: number, m: Mat): Solid => ({ a, b, ra, rb, m });
export const sphere = ball, rod = bar;
/** Mirror image across the target line, for a left-hander. */
export const flip = (s: Solid): Solid => { const f = (v: Vec3): Vec3 => [v[0], v[1], -v[2]]; return 'c' in s ? { ...s, c: f(s.c), ax: s.ax.map(f) } : { ...s, a: f(s.a), b: f(s.b) }; };
export function clubSolids(p: Pose, kind: ClubKind, d: Dress): Solid[] {
  const h = CLUB[kind].half, big = kind === 'driver' || kind === 'wood', out: Solid[] = [], run = add(p.hosel, p.hands, -1), at = (s: number): Vec3 => add(add(p.hands, run, s), p.bend, s * s - s); // the shaft bows toward its lag and droop
  const butt = add(p.hands, unit(run), 0.05); out.push(bar(p.grip, butt, 0.0145, 0.0115, d.grip));
  const N = 5, s0 = 0.05 / Math.hypot(...run); for (let i = 0; i < N; i++) { const a = s0 + (1 - s0) * i / N, b = s0 + (1 - s0) * (i + 1) / N, r = (s: number) => 0.0072 - 0.0027 * s; out.push(bar(at(a), at(b), r(a), r(b), d.shaft)); }
  if (big) { out.push({ c: p.head, ax: [mul(p.toe, h[0]), mul(p.face, h[1]), mul(p.crown, h[2])], m: d.crown }, { c: add(p.head, p.face, h[1] - 0.012), ax: [mul(p.toe, h[0] * 0.88), mul(p.face, 0.012), mul(p.crown, h[2] * 0.9)], m: d.face }); out.push(bar(p.hosel, add(p.head, p.toe, -0.6 * h[0]), 0.0065, 0.009, d.crown)); }
  else { out.push({ c: p.head, ax: [mul(p.toe, h[0]), mul(p.face, h[1]), mul(p.crown, h[2])], m: d.face }, { c: add(p.head, p.crown, -0.6 * h[2]), ax: [mul(p.toe, h[0] * 0.85), mul(p.face, h[1]), mul(p.crown, h[2] * 0.4)], m: d.face }); out.push(bar(p.hosel, add(add(p.head, p.toe, -0.75 * h[0]), p.crown, -0.3 * h[2]), 0.0065, 0.0075, d.face)); }
  return out;
}
export function golferSolids(p: Pose, groundY: number, d: Dress, stanceX: number): Solid[] {
  const H = p.hub, tn = Math.max(-1.6, Math.min(1.9, p.arm * 0.62)), L: Vec3 = [Math.cos(tn), 0.18 * Math.sin(tn), -Math.sin(tn)], hip: Vec3 = [stanceX + 0.03 * Math.tanh(p.arm), groundY + 0.93, H[2] - 0.3], hl: Vec3 = [Math.cos(tn * 0.45), 0, -Math.sin(tn * 0.45)];
  const lead = add(H, L, 0.18), trail = add(H, L, -0.18), out: Solid[] = [];
  for (const s of [-1, 1]) { const j = add(hip, hl, s * 0.1), knee: Vec3 = [stanceX + s * 0.17, groundY + 0.5, hip[2] + 0.12], foot: Vec3 = [stanceX + s * 0.23, groundY + 0.06, hip[2] + 0.02]; out.push(bar(j, knee, 0.095, 0.065, d.trousers), bar(knee, foot, 0.065, 0.05, d.trousers), bar(add(foot, [0, -0.02, -0.03]), add(foot, [s * 0.03, -0.025, 0.2]), 0.045, 0.036, d.shoes)); }
  out.push(bar(add(H, [0, -0.08, -0.03]), hip, 0.15, 0.14, d.shirt), bar(lead, trail, 0.07, 0.07, d.shirt), bar(H, add(H, [0, 0.14, 0.06]), 0.055, 0.05, d.skin), { c: add(H, [-0.01, 0.24, 0.1]), ax: [[0.078, 0, 0], [0, 0.11, 0.03], [0, -0.03, 0.095]], m: d.skin }, { c: add(H, [-0.01, 0.285, 0.085]), ax: [[0.083, 0, 0], [0, 0.075, 0.02], [0, -0.03, 0.105]], m: d.hair });
  for (const [sh, m] of [[trail, d.skin], [lead, d.skin]] as const) { const elbow = add(add(sh, add(p.hands, sh, -1), 0.5), [0, -0.03, -0.02]); out.push(bar(sh, elbow, 0.055, 0.042, d.shirt), bar(elbow, p.hands, 0.04, 0.03, m)); }
  out.push(ball(add(p.hands, unit(add(p.hosel, p.hands, -1)), -0.03), 0.045, d.glove), ball(add(p.hands, unit(add(p.hosel, p.hands, -1)), 0.03), 0.043, d.skin)); return out;
}
/** Someone strolling past in the distance. */
export function walker(x: number, z: number, groundY: number, t: number, speed: number, tall: number, shirt: Mat, trousers: Mat, skin: Mat): Solid[] {
  const X = x + speed * t, a = 0.28 * Math.sin(2 * Math.PI * t * 0.9 + x * 5), g = groundY, k = tall / 1.78, q = (dx: number, y: number, dz = 0): Vec3 => [X + dx * k, g + y * k, z + dz * k];
  return [bar(q(0, 0.92), q(a, 0.08, 0.08), 0.09, 0.05, trousers), bar(q(0, 0.92), q(-a, 0.08, -0.08), 0.09, 0.05, trousers), bar(q(0, 1.38), q(0, 0.95), 0.16, 0.14, shirt), bar(q(0, 1.42, 0.17), q(-a, 0.88, 0.2), 0.05, 0.035, shirt), bar(q(0, 1.42, -0.17), q(a, 0.88, -0.2), 0.05, 0.035, shirt), ball(q(0, 1.66), 0.11, skin)];
}
/** What a solid blocks on the ground, along the sun's rays; under cloud the shade falls straight down and is faint. */
export function shade(s: Solid, groundY: number, light: Light): Solid {
  const sunny = light.sun > light.sky * 0.6, dir: Vec3 = sunny ? light.dir : [0, 1, 0], m: Mat = { col: [0, 0, 0], shadow: sunny ? 0.62 * light.sun * dir[1] / (light.sun * dir[1] + light.sky) + 0.12 : 0.4, hard: sunny ? 3 : 1 };
  const down = (p: Vec3): Vec3 => add(p, dir, -(p[1] - groundY) / dir[1]), slide = (a: Vec3): Vec3 => add(a, dir, -a[1] / dir[1]);
  return 'c' in s ? { c: down(s.c), ax: s.ax.map(slide), m: { ...m, shadow: m.shadow! * (sunny ? 1 : Math.max(0, 1 - (s.c[1] - groundY) / 0.3)) } } : { a: down(s.a), b: down(s.b), ra: s.ra, rb: s.rb, m: { ...m, shadow: m.shadow! * (sunny ? 1 : 0.35 * Math.max(0, 1 - ((s.a[1] + s.b[1]) / 2 - groundY) / 1.2)) } };
}
