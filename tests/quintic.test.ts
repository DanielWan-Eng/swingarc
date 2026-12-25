// Real footage, two professional measurements per shot. Nothing in the engine is tuned to this file.
import { expect, test } from 'vitest';
import tracks from './clips/quintic/tracks.json';
import truth from './clips/quintic/truth.json';
import { fitBallLaunch } from '../engine/metrics/ballLaunch';
export function runQuintic(cameraM = 1.5) {
  return tracks.shots.map(s => {
    const pts = s.points.filter(p => p.whole).map(p => ({ t: p.frame / tracks.captureFps, u: p.u, v: p.v }));
    const rest = s.rest ?? { u: pts[0].u, v: pts[0].v, diameterPx: 142.9 }; // resting size was 142.5 to 143.6 on every shot where it could be read
    const r = fitBallLaunch({ points: pts, rest: { ...rest, diameterSdPx: 0.4 }, focalPx: cameraM * rest.diameterPx / 0.04267, cx: 427, cy: 240, height: 480, spinRpm: 2700 })!;
    const T = truth.shots[String(s.shot) as keyof typeof truth.shots];
    return { shot: s.shot, mph: r.speedMps / 0.44704, sd: r.speedSd / 0.44704, launch: r.launchDeg, rms: r.rmsPx, n: r.used, T };
  });
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const rows = runQuintic();
test('ten real drives against TrackMan and 10,000 fps lab measurement', () => {
  for (const r of rows) console.log(`shot ${r.shot}: ours ${r.mph.toFixed(1)} mph ${r.launch.toFixed(1)} deg | TrackMan ${r.T.trackman.ballMph} ${r.T.trackman.launchDeg} | lab ${r.T.quintic.ballMph} ${r.T.quintic.launchDeg} | fit ${r.rms.toFixed(2)}px n${r.n}`);
  const st = (n: string, a: number[], u: string) => console.log(`${n}: bias ${mean(a).toFixed(2)}${u}, spread ${Math.sqrt(mean(a.map(x => (x - mean(a)) ** 2))).toFixed(2)}, worst ${a.reduce((m, x) => Math.abs(x) > Math.abs(m) ? x : m, 0).toFixed(2)}`);
  st('speed ours-TrackMan', rows.map(r => 100 * (r.mph / r.T.trackman.ballMph - 1)), '%'); st('speed ours-lab', rows.map(r => 100 * (r.mph / r.T.quintic.ballMph - 1)), '%');
  st('speed TrackMan-lab', rows.map(r => 100 * (r.T.trackman.ballMph / r.T.quintic.ballMph - 1)), '%');
  st('launch ours-TrackMan', rows.map(r => r.launch - r.T.trackman.launchDeg), ' deg'); st('launch ours-lab', rows.map(r => r.launch - r.T.quintic.launchDeg), ' deg');
  st('launch TrackMan-lab', rows.map(r => r.T.trackman.launchDeg - r.T.quintic.launchDeg), ' deg');
  for (const r of rows) expect(Math.abs(r.mph / r.T.trackman.ballMph - 1), `shot ${r.shot} speed`).toBeLessThan(0.04);
  for (const r of rows) expect(Math.abs(r.launch - r.T.quintic.launchDeg), `shot ${r.shot} launch`).toBeLessThan(1.5);
});
