// A made-up golfer with exactly known motion. x = toward the target, y = up, metres, origin at the resting ball.
export const SWING = { address: 0.5, back: 0.85, pause: 0.04, down: 0.27, through: 0.55, arm: 0.64, club: 1.11, topArm: -152, topWrist: -98 };
export const T_IMPACT = SWING.address + SWING.back + SWING.pause + SWING.down + 0.00173; // deliberately between frames
/** The swing plane is tilted about 55 degrees, so heights look shorter to a face-on camera. */
export const TILT = 0.82;
const D = Math.PI / 180, smooth = (u: number) => u * u * u * (u * (6 * u - 15) + 10), clamp = (x: number) => Math.min(1, Math.max(0, x));
export function pose(t: number) {
  const S = SWING, tTop = T_IMPACT - S.down;
  let arm: number, wrist: number; // degrees; 0 = hanging straight down at the ball
  if (t < tTop) { const u = smooth(clamp((t - S.address) / S.back)); arm = S.topArm * u; wrist = S.topWrist * smooth(clamp((t - S.address - 0.1) / (S.back - 0.1))); }
  else if (t <= T_IMPACT) { const u = (t - tTop) / S.down; arm = S.topArm * (1 - u ** 1.9); wrist = S.topWrist * (1 - u ** 2.6); }
  else { // the ball takes about a quarter of the clubhead's speed at impact, then the swing slows to a stop
    const w = t - T_IMPACT, k = 0.76, tau = 0.19, e = tau * (1 - Math.exp(-w / tau));
    arm = k * (-S.topArm * 1.9 / S.down) * e * 0.95; wrist = k * (-S.topWrist * 2.6 / S.down) * Math.min(e, 0.12 * (1 - Math.exp(-e / 0.12)));
  }
  const top = (S.arm + S.club) * TILT, shoulder = { x: -0.02, y: top }, a = arm * D, c = (arm + wrist) * D;
  const hands = { x: shoulder.x + 0.02 + S.arm * Math.sin(a), y: top - S.arm * TILT * Math.cos(a) };
  const head = { x: hands.x + S.club * Math.sin(c), y: hands.y - S.club * TILT * Math.cos(c) };
  return { arm, wrist, shoulder, hands, head };
}
export const clubSpeedAt = (t: number, h = 1e-6) => { const a = pose(t - h).head, b = pose(t - 1e-12).head; return Math.hypot(b.x - a.x, b.y - a.y) / h; };
