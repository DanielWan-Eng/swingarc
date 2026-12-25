import { expect, test } from 'vitest';
import { roughHit } from '../engine/analyseClip';
import { pose, T_IMPACT } from './swingModel';
const times = Array.from({ length: 580 }, (_, i) => i / 240), head = (t: number) => { const h = pose(t).head; return { x: h.x * 350, y: -h.y * 350 }; };
test('finds the hit to within 0.03 s from the club path alone', () => expect(Math.abs(roughHit(times, head, head(0.4))! - T_IMPACT)).toBeLessThan(0.03));
test('no answer when the club never comes back', () => expect(roughHit(times.slice(0, 280), head, head(0.4))).toBeNull());
