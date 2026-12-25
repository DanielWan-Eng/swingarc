import { describe, expect, test } from 'vitest';
import { cardsAt, trailUntil, tracerAt, speedColor, type Scene } from '../render/overlay';
import { buildAnalysis } from '../engine/analysis';
const club = Array.from({ length: 100 }, (_, i) => ({ t: i / 240, x: i * 5, y: 400, speed: i, phase: i < 60 ? 'back' as const : 'down' as const }));
const scene: Scene = { width: 1920, height: 1080, club, ball: [{ t: 0.3, x: 1000, y: 800 }, { t: 0.304, x: 1080, y: 785 }, { t: 0.308, x: 1160, y: 770 }], ballExit: null, impactT: 0.3,
  cards: [{ id: 'clubSpeed', title: 'CLUB SPEED', value: '105', unit: 'mph', label: 'measured', at: 0.3 }, { id: 'carry', title: 'CARRY', value: '230', unit: 'yd', range: '± 18', label: 'calculated', at: 0.35 }], flight: null, side: 'left', maxSpeed: 47 };
describe('graphics, spec 8.2', () => {
  test('the trail is never ahead of the club, and ends exactly at the frame time', () => {
    for (const t of [0.1, 0.1234, 0.29]) { const tr = trailUntil(club, t); expect(Math.max(...tr.map(p => p.t))).toBeCloseTo(t, 9); expect(tr[tr.length - 1].x).toBeCloseTo(t * 240 * 5, 6); }
    expect(trailUntil(club, -1)).toEqual([]);
  });
  test('same time, same picture: nothing depends on a clock', () => expect(trailUntil(club, 0.2)).toEqual(trailUntil(club, 0.2)));
  test('the tracer starts at impact and never runs ahead of the ball', () => {
    expect(tracerAt(scene, 0.299).tracked).toEqual([]);
    const a = tracerAt(scene, 0.306).tracked; expect(a[a.length - 1].x).toBeCloseTo(1120, 6);
  });
  test('modelled part only appears after tracking ends, joined to the last tracked point', () => {
    const s = { ...scene, ballExit: (t: number) => ({ x: 1160 + (t - 0.308) * 20000, y: 770 - (t - 0.308) * 3750 }) };
    expect(tracerAt(s, 0.306).modelled).toEqual([]);
    const m = tracerAt(s, 0.32).modelled; expect(m[0]).toMatchObject({ x: 1160, y: 770 }); expect(m[m.length - 1].t).toBeCloseTo(0.32, 9);
  });
  test('a card appears only once its number exists', () => { expect(cardsAt(scene, 0.29)).toEqual([]); expect(cardsAt(scene, 0.31).map(c => c.id)).toEqual(['clubSpeed']); });
  test('faster is warmer', () => expect(speedColor(1, 1)).not.toBe(speedColor(0, 1)));
});
describe('results file, spec 9', () => {
  const clip = { id: 'x', view: 'face_on' as const, width: 1920, height: 1080, frameCount: 600, medianFps: 240, timeScale: 1, rateFrom: 'file' as const, captureFps: 240, handedness: 'right' as const, club: 'driver' as const };
  const cal = { metresPerPixel: 0.00286, ballDiameterPx: 14.9, ballDiameterSdPx: 0.15, cameraDistanceM: 4 };
  const launch = { speedMps: 67, speedSd: 0.8, launchDeg: 12, launchSdDeg: 0.2, startDeg: 0, impactTimeS: 1.4, impactSdS: 1e-4, used: 9 };
  const cs = { speedMps: 46, sd: 0.9, used: 10 };
  test('labels: speed and launch measured, smash and carry calculated, each with a range', () => {
    const a = buildAnalysis({ clip, calibration: cal, launch, clubSpeed: cs });
    expect(a.metrics.ballSpeed.label).toBe('measured'); expect(a.metrics.launchAngle.label).toBe('measured'); expect(a.metrics.smash.label).toBe('calculated'); expect(a.metrics.carry.label).toBe('calculated');
    expect(a.metrics.carry.low!).toBeLessThan(a.metrics.carry.value!); expect(a.metrics.ballSpeed.unit).toBe('m/s'); expect(a.metrics.carry.unit).toBe('m');
    expect(a.metrics.ballSpeed.assumptions).toContain('shot starts roughly square to the camera');
  });
  test('missing data is null with a reason, never zero', () => {
    const a = buildAnalysis({ clip, calibration: null, launch: null, clubSpeed: null, reasons: { ballSpeed: 'ball seen in only 2 frames' } });
    for (const k of ['ballSpeed', 'launchAngle', 'clubSpeed', 'smash', 'carry']) { expect(a.metrics[k].value).toBeNull(); expect(a.metrics[k].reason).toBeTruthy(); }
    expect(a.metrics.ballSpeed.reason).toBe('ball seen in only 2 frames'); expect(a.flight).toBeNull();
  });
  test('an impossible smash factor is flagged', () => expect(buildAnalysis({ clip, calibration: cal, launch, clubSpeed: { ...cs, speedMps: 38 } }).warnings).toContain('smash_too_high'));
  test('a camera that is not square is flagged', () => expect(buildAnalysis({ clip, calibration: cal, launch: { ...launch, startDeg: 12 }, clubSpeed: cs }).warnings).toContain('camera_not_square'));
});
