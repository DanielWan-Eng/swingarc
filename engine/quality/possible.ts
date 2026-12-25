// A club cannot send the ball off faster than a set multiple of its own speed. When two rough readings break that, only the pairs
// that obey it are kept, and both numbers become the average of those. Sharp readings that break it are a fault, not noise, so they are left to be reported.
export interface Pair { ball: number; ballSd: number; club: number; clubSd: number }
export function possiblePair(m: Pair, most: number): Pair & { changed: boolean; impossible: boolean } {
  const N = 60; let w = 0, all = 0, b = 0, bb = 0, c = 0, cc = 0;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) { const x = 4 * i / N, y = 4 * j / N, p = Math.exp(-(x * x + y * y) / 2), B = m.ball + x * m.ballSd, C = m.club + y * m.clubSd; all += p; if (C <= 0 || B <= 0 || B > most * C) continue; w += p; b += p * B; bb += p * B * B; c += p * C; cc += p * C * C; }
  const share = w / all, same = { ...m, changed: false, impossible: share < 0.002 }; if (share > 0.85 || share < 0.002) return same;
  return { ball: b / w, ballSd: Math.sqrt(bb / w - (b / w) ** 2), club: c / w, clubSd: Math.sqrt(cc / w - (c / w) ** 2), changed: true, impossible: false };
}
