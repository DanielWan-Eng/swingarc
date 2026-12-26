import { expect, test } from 'vitest';
import { movieCut } from '../render/cut';
const T = (s: number, fps: number) => Array.from({ length: Math.round(s * fps) }, (_, i) => i / fps), base = { ballHitS: Infinity, bodyHitS: undefined, slowedAlready: false };
test('240 fps plays 8 times slower, around the hit', () => { const c = movieCut({ ...base, times: T(6, 240), fps: 240, ballHitS: 3 }); expect(c.slow).toBe(8); expect(c.fromS).toBeCloseTo(1.4, 6); expect(c.toS).toBeCloseTo(3.7, 6); });
test('few pictures a second are not stretched into a slide show', () => { expect(movieCut({ ...base, times: T(6, 60), fps: 60 }).slow).toBe(4); expect(movieCut({ ...base, times: T(6, 120), fps: 120 }).slow).toBe(8); expect(movieCut({ ...base, times: T(6, 30), fps: 30 }).slow).toBe(2); expect(movieCut({ ...base, times: T(6, 25), fps: 25 }).slow).toBe(2); });
test('slow motion of unknown speed is left at its own pace, whole', () => { const c = movieCut({ ...base, times: T(6, 9), fps: 9, slowedAlready: true, bodyHitS: 3 }); expect(c.slow).toBe(1); expect(c.fromS).toBe(0); expect(c.toS).toBeCloseTo(6 - 1 / 9, 6); });
test('no ball: the hit seen from the body is used, and the cut stays inside the clip', () => { const c = movieCut({ ...base, times: T(20, 60), fps: 60, bodyHitS: 0.9 }); expect(c.fromS).toBe(0); expect(c.toS).toBeCloseTo(1.6, 6); });
test('no hit at all: the whole clip', () => { const c = movieCut({ ...base, times: T(5, 60), fps: 60 }); expect(c.fromS).toBe(0); expect(c.toS).toBeCloseTo(5 - 1 / 60, 6); });
