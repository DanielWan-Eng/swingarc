// PGA Tour averages, spec 3.2. Smash is the published pair rounded to two places.
export type Club = 'driver' | '3-wood' | '5-wood' | 'hybrid' | '4-iron' | '5-iron' | '6-iron' | '7-iron' | '8-iron' | '9-iron' | 'pitching-wedge';
const T: [Club, number, number, number, number][] = [
  ['driver', 115, 171, 10.4, 2545], ['3-wood', 110, 162, 9.3, 3663], ['5-wood', 106, 156, 9.7, 4322], ['hybrid', 102, 149, 10.2, 4587],
  ['4-iron', 98, 140, 10.8, 4782], ['5-iron', 96, 135, 11.9, 5280], ['6-iron', 94, 130, 14.0, 6204], ['7-iron', 92, 123, 16.1, 7124],
  ['8-iron', 89, 118, 17.8, 8078], ['9-iron', 87, 112, 20.0, 8793], ['pitching-wedge', 84, 104, 23.7, 9316],
];
export const CLUBS = Object.fromEntries(T.map(([n, clubMph, ballMph, launchDeg, spinRpm]) =>
  [n, { clubMph, ballMph, launchDeg, spinRpm, smash: Math.round(100 * ballMph / clubMph) / 100 }])) as Record<Club, { clubMph: number; ballMph: number; launchDeg: number; spinRpm: number; smash: number }>;
