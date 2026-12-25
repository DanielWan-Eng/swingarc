// MediaPipe pose landmarks: the 33 points, renamed lead and trail so left and right-handed golfers share all the code after this.
export interface PosePoint { x: number; y: number; z?: number; visibility?: number }
/** One picture. image = pixels (x right, y down). world = metres from the middle of the hips (x right, y down, z away from the camera). null = no person found. */
export interface PoseFrame { t: number; image: PosePoint[] | null; world?: PosePoint[] | null }
export type Hand = 'right' | 'left';
export type View = 'face_on' | 'down_the_line';
export const PAIRS = { eye: [2, 5], ear: [7, 8], shoulder: [11, 12], elbow: [13, 14], wrist: [15, 16], pinky: [17, 18], index: [19, 20], thumb: [21, 22], hip: [23, 24], knee: [25, 26], ankle: [27, 28], heel: [29, 30], toe: [31, 32] } as const; // [left, right]
export type Part = keyof typeof PAIRS;
export type Joint = 'nose' | `lead${Capitalize<Part>}` | `trail${Capitalize<Part>}`;
export const PARTS = Object.keys(PAIRS) as Part[];
export const named = (side: 'lead' | 'trail', p: Part) => `${side}${p[0].toUpperCase()}${p.slice(1)}` as Joint;
export const JOINTS: Joint[] = ['nose', ...PARTS.flatMap(p => [named('lead', p), named('trail', p)])];
/** Landmark number of a joint. The lead side is the golfer's left for a right-hander. */
export const INDEX = (hand: Hand) => Object.fromEntries([['nose', 0], ...PARTS.flatMap(p => { const [l, r] = PAIRS[p]; return hand === 'right' ? [[named('lead', p), l], [named('trail', p), r]] : [[named('lead', p), r], [named('trail', p), l]]; })]) as Record<Joint, number>;
/** +1 or -1: turns picture x into "toward the target" (face on) or "toward the ball" (behind the golfer), for either hand. */
export const facing = (hand: Hand) => hand === 'right' ? 1 : -1;
/** Typical error of one landmark along one axis, metres, one sd. Not measured on golf: set from published checks of about 20 mm mean joint error
 *  (range 10 to 40), hips worst because clothes hide them. Jitter is measured from the clip itself and added to this. */
export const LANDMARK_SD_M: Record<Part | 'nose', number> = { nose: 0.012, eye: 0.012, ear: 0.014, shoulder: 0.02, elbow: 0.02, wrist: 0.016, pinky: 0.02, index: 0.02, thumb: 0.02, hip: 0.025, knee: 0.02, ankle: 0.018, heel: 0.02, toe: 0.02 };
export const UNSURE = 1.25; // extra width on every landmark error, because its size has not been measured on golfers
/** Fastest change of speed a joint can really make, m/s2. Hands on a 0.6 m circle at 9 m/s already need 135. */
export const MAX_ACC: Record<Part | 'nose', number> = { nose: 40, eye: 40, ear: 40, shoulder: 80, elbow: 150, wrist: 250, pinky: 300, index: 300, thumb: 300, hip: 60, knee: 80, ankle: 60, heel: 80, toe: 80 };
export const partOf = (j: Joint) => (j === 'nose' ? 'nose' : j.replace(/^(lead|trail)/, '').toLowerCase()) as Part | 'nose';
type MpPoint = { x: number; y: number; z: number; visibility?: number };
/** From PoseLandmarker's answer (0 to 1 across the picture) to pixels. */
export const fromMediaPipe = (t: number, r: { landmarks: MpPoint[][]; worldLandmarks?: MpPoint[][] }, width: number, height: number): PoseFrame =>
  ({ t, image: r.landmarks[0]?.map(p => ({ x: p.x * width, y: p.y * height, visibility: p.visibility })) ?? null, world: r.worldLandmarks?.[0] ?? null });
