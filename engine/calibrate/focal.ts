/** Focal length in pixels. A phone's quoted view angle is across the long side of the picture, whichever way it is held. */
export const focalFor = (width: number, height: number, longSideDeg = 69) => Math.max(width, height) / 2 / Math.tan(longSideDeg * Math.PI / 360);
