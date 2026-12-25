// A wedge into an indoor net: just after the hit the club covers the empty spot, which was once read as "ball still there" and turned 77 mph into 121.
import { expect, test } from 'vitest';
import { findShortFlight } from '../engine/ball/findFlight';
import { makeShot, randomShot } from './bench';
test('a club covering the empty spot just after the hit does not bend the speed', () => {
  const o = randomShot(914003, { fps: 240, look: { scene: 'net' }, camera: { view: 'face_on', portrait: false } } as never), s = makeShot(o), T = s.truth, f0 = s.impactFrame, r0 = T.frames[f0 - 3].ball, right = T.frames[f0 + 2].ball.u > r0.u, pad = Math.max(200, 9 * r0.d);
  const x = right ? Math.max(0, Math.round(r0.u - pad)) : 0, x1 = right ? s.width : Math.min(s.width, Math.round(r0.u + pad)), y = Math.max(0, Math.round(r0.v - 0.38 * 1080)), crop = { x, y, w: x1 - x, h: Math.min(s.height, Math.round(r0.v + 70)) - y };
  const first = f0 - 8, frames = Array.from({ length: 16 }, (_, k) => first + k).filter(k => k >= 0 && k < s.frameCount).map(k => ({ t: s.times[k], g: s.grey(k, { crop }) }));
  const R = findShortFlight({ frames, W: crop.w, H: crop.h, x0: x, y0: y, rest: { u: r0.u, v: r0.v, diameterPx: r0.d, diameterSdPx: 0.015 * r0.d }, camera: { focalPx: T.focalPx, cx: T.cx, cy: T.cy, width: s.width, height: s.height, spinRpm: 2700, readout: o.readout, rollDeg: o.camera!.rollDeg, startPriorSdDeg: 12, pitchDeg: -T.camera.pitchDeg, pitchSdDeg: 2 } }).result;
  if (R.ok) expect(Math.abs(R.fit.speedMps / 0.44704 / T.ballMph - 1)).toBeLessThan(0.12); // no speed at all would also be honest
}, 60000);
