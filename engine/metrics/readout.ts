// Rolling shutter: a phone reads its picture out as a sweep, not all at once, so each spot has its own time.
// In upright video the sweep runs sideways, along the club and ball, and speeds can read 10% or more wrong.
export interface Readout { seconds: number; axis: 'x' | 'y'; dir: 1 | -1 } // dir 1: left to right, or top to bottom
export const READOUT_UNKNOWN = 'readout_unknown';
/** How long after the start of the frame the spot (x, y) was read. */
export function readoutDelay(x: number, y: number, o: Readout & { width: number; height: number }) {
  const s = o.axis === 'x' ? x / o.width : y / o.height; return o.seconds * (o.dir === 1 ? s : 1 - s);
}
/** Sweep on screen, from the turn stored in the video file. Assumes the stored rows are read first to last: Android documents
 *  this, Apple does not, so check it once with the home test. 'unknown' = the sweep may run sideways and cannot be corrected. */
export function readoutFor(i: { rotation: number; width: number; height: number; seconds?: number }): Readout | 'unknown' | undefined {
  const turn = ((i.rotation % 360) + 360) % 360, sideways = turn === 90 || turn === 270;
  if (!sideways && i.height > i.width) return 'unknown'; // upright with the turn already baked in: the direction is lost
  if (!i.seconds) return sideways ? 'unknown' : undefined;
  return { seconds: i.seconds, axis: sideways ? 'x' : 'y', dir: turn === 90 || turn === 180 ? -1 : 1 };
}
/** One sd of the speed error, as a fraction, when a sideways sweep is unknown. The read-out must fit inside one frame, so the
 *  worst case is the share of the picture crossed per frame. Every value up to that, in both directions, counts as equally likely. */
export function speedErrorUnknownReadout(pxPerFrame: number, width: number) {
  const s = Math.min(0.5, Math.abs(pxPerFrame) / width); return s / (1 - s) / Math.sqrt(3);
}
/** Home test: film a light flickering at a known rate, and measure how far apart its bars are along the sweep. */
export const readoutFromBars = (i: { flickerHz: number; barSpacingPx: number; sweepPx: number }) => i.sweepPx / i.barSpacingPx / i.flickerHz;
