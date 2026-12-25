import { expect, test } from 'vitest';
import type { Metric } from '../engine/analysis';
import { titleOf, warningText, write } from '../web/lib/numbers';
const m = (value: number | null, unit: string, sd = 1): Metric => ({ value, unit, label: 'measured', low: value === null ? null : value - sd, high: value === null ? null : value + sd, confidence: 1 });
test('speeds and distances follow the chosen units', () => { expect(write('ballSpeed', m(71.5, 'm/s'), 'imperial')).toMatchObject({ value: '160', unit: 'mph', range: '158 to 162' }); expect(write('ballSpeed', m(71.5, 'm/s'), 'metric')).toMatchObject({ value: '257', unit: 'km/h' }); expect(write('carry', m(228.6, 'm'), 'imperial')).toMatchObject({ value: '250', unit: 'yd' }); expect(write('peakHeight', m(30, 'm'), 'imperial')).toMatchObject({ value: '98', unit: 'ft' }); });
test('body shifts are in centimetres and spin is rounded to 50', () => { expect(write('hipShiftTop', m(-0.052, 'm', 0.01), 'imperial')).toMatchObject({ value: '-5', unit: 'cm' }); expect(write('spin', m(2631, 'rpm', 400), 'imperial')).toMatchObject({ value: '2,650', range: '2,250 to 3,050' }); });
test('a missing number is never written as a number', () => expect(write('clubSpeed', m(null, 'm/s'), 'imperial')).toBeNull());
test('minus zero is written as zero', () => expect(write('launchAngle', m(-0.01, 'deg'), 'imperial')!.value).toBe('0.0'));
test('names and warnings are words, not codes', () => { expect(titleOf('shoulderTurnTop')).toBe('Shoulder turn, top'); expect(titleOf('clubSpeed')).toBe('Club speed'); expect(warningText('dropped_frames')).not.toMatch(/_/); expect(warningText('some_new_code')).toBe('Some new code.'); });
