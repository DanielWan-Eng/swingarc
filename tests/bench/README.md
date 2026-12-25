# The bench: made-up shots with exactly known truth

Test code only. A small 3D scene (golfer, club, ball, ground, sky) is filmed by a pretend phone. You get frames as typed
arrays, and the true answer for everything in them. All randomness comes from `seed`, so a shot is always the same.

```ts
import { makeShot, randomShot, scoreShots } from './bench';           // from a file in tests/

const s = makeShot({ seed: 3, club: 'driver', clubMph: 110, camera: { view: 'face_on', distanceM: 4 }, fps: 240, shutterS: 1 / 1000 });
const crop = s.crop({ ball: true, from: s.impactFrame - 4, to: s.impactFrame + 10, pad: 40 });
const g = s.grey(s.impactFrame + 3, { crop });                         // Float32Array, 0 to 255, crop.w * crop.h
const px = s.rgba(0, { scale: 1 / 3 });                                // whole picture, a third of the size, like getImageData
s.times[5];                                                           // frame time as a video file would state it, seconds
s.truth.ballMph; s.truth.clubMph; s.truth.impactS; s.truth.frames[5].ball; // answers
```

`randomShot(seed, fixed)` picks a sensible random golfer, club, shot, camera, light and phone. Anything in `fixed` is kept.
Use one range of seeds to fit and another to report, for example fit on 1 to 99, report on 1000 up.

`scoreShots(rows, title)` prints typical, 95th percentile and worst error, missing answers, and how often the stated range
held the truth. A row is `{ metric, truth, got: { value, low, high } | { value, sd } | null, relative? }`.

## Axes and conventions
- Metres. x toward the target, y up, z to the right of the target line. The origin is the centre of the resting ball.
- `startDeg`, `pathDeg` and `faceDeg` are positive to the right of the target for both hands. `offDeg` moves the camera round the ball:
  toward the target for face-on, to the right for behind the golfer (`down_the_line`). A left-hander is filmed from the other side.
- Pixel (0, 0) is the centre of the top left pixel. The optical centre is `truth.cx`, `truth.cy`, focal length `truth.focalPx` (full-size pixels).
- `times[i]` is the middle of the exposure of the first line read. Other lines are later by exactly `readoutDelay()` from
  `engine/metrics/readout.ts`, using the same `readout` object. `rollDeg` has the same sign as in `fitBallLaunch`.
- `truth.frames[i].ball` is where the ball is at the middle of the exposure of the line it sits on, so it is the middle of the streak you see.
  `at` is that moment. `ends` holds the streak's two ends (ball centre when its line opens and closes). `inFrame` says the centre is in the picture
  and the net has not swallowed the ball yet. `cut` marks the one streak that the net stops part way, whose middle is therefore not at `ball`.
- A window is exactly that part of the whole picture. With `scale`, small pixel u of a window is full-size pixel `crop.x + (u + 0.5) / scale - 0.5`, for any whole or part `crop.x`.
- `truth.impactS` is the moment the flight path, run backwards, meets the resting place. The face first touches the ball at `truth.contactS`,
  about 0.2 ms earlier, because the ball takes 0.45 ms to leave.
- A long streak seen from behind the golfer shrinks as it goes, so its brightness centre can sit up to 0.7 px from `ball` (typical 0.02 px, within 0.2 px for 95%). That is real, not a fault.
- `truth.rest.d` and `ball.d` are the average width of the drawn outline (square root of long times short). Away from the middle of the picture a ball
  looks a little long, so `d` is `focalPx * 0.04267 / depth * (1 + x*x + y*y) ** 0.25`, with x and y the offset from the optical centre over `focalPx`.
  That is 3% for a ball low in an upright picture. `truth.metresPerPixel` is `depth / focalPx`, free of that stretch.
- `truth.rest` is where the resting ball sits at the moment of contact. With a handheld camera it is elsewhere in earlier frames (typically 1.6 px, up to 7 px
  in a 50 ms lead-in), so score a resting-ball finder against `truth.frames[i].ball` for the frame it looked at.
- `truth.topS` is when the club starts down. It stands still at the top from `topFromS` until then, and that pause counts as backswing, so
  `downswingS` is `contactS - topS` and `tempo` is `(topS - takeawayS) / downswingS`. Any answer from `topFromS` to `topS` is a fair one.
- `truth.netS` and `truth.landS` are when the ball meets the net or first touches the ground, or null. After `landS` it bounces and rolls by simple made-up rules, not the flight model.
- `truth.spinMark` says how the painted stripes sit and turn, or null. The camera also sees a crossing ball from a changing angle, about 4 degrees a frame at 70 m/s, 4 m and 240 fps.
- `truth.flicker` is null, or how the lamps swing: `1 + amp * sin(2 * PI * hz * t + phase)`, with t on the `trueT` clock.
- `head` is the middle of the clubhead (that is what club speed means here, just before contact). `hosel`, `hands`, `grip` lie on the shaft.
- `s.at(t)` gives the exact 3D pose at any time, and `s.project(p, t)` puts any 3D point in the picture.

## Speed
Ask for small crops and few frames. `preset: 'light'` keeps 50 ms either side of impact. `look: { golfer: false }` skips the body.
Full 1080p frames work but are slow: on a busy machine a grey one took 0.6 to 2.2 s of processor time, a colour one 1.6 to 3.2 s.
Twelve ball crops usually take under 0.5 s. A very wide crop with a handheld camera can take 2 s, because the ground is drawn afresh each frame.

## Turn things off to find a cause
`look: { scene: 'plain', flat: true, tone: 'linear', noise: 0, sharpen: 0, compress: 0, blurPx: 0, shadows: false, flicker: 0 }` leaves pure geometry.
See `ShotOptions` in `shot.ts` for every setting.

## Lamp flicker
In an indoor net (not a sunlit one, and never on grass), `randomShot` often adds mains flicker (`look.flicker`, `look.mainsHz`), because a real indoor clip has it: at 240 fps every other
frame was brighter, by 2 to 17% depending on the spot. Subtracting the frame before from this one then lights up the whole picture, so compare
with the frame two back, or even out the brightness first. A long streak also has a bright and a dim part, which pulls its light centre
along it. At 60 or 120 fps, 120 Hz lamps do not change from frame to frame, but 100 Hz lamps do.

## Frame times
`jitterMs` moves the real moment of a frame, and its stated time with it. `stampNoiseMs` makes the file's times wrong, `stampTickS` rounds them, and `drop: [3]`
leaves out the third frame after the last one before contact. `randomShot` loses one frame near the hit in about 1 clip in 10 (a guess, made high enough to be met in tests)
and never uses `stampNoiseMs`, so good timing on random shots says nothing about files with wrong times.

## Noise
`grey` and `rgba` of a frame carry the same brightness noise. Colour noise comes on top. On still patches of the one real indoor clip it was roughly twice as strong as here.

## What it does not do
All lamps flicker together, and by the same share everywhere: a room lit partly by daylight flickers unevenly.
Only a few dozen real blades of grass round a ball on turf, no focus blur by depth, no depth in the clubhead beyond a few rounded shapes, no
video frame-to-frame prediction (each frame is squeezed on its own). Hands, clothes and faces are rounded blocks, so body-pose finders will not recognise the golfer. Passing here is needed, not enough: check on real footage too.

## How far the bench itself can be trusted (random shots it was not checked on before)
Resting ball, 150 shots: centre within 0.03 px and width within 0.11% for 95% of shots.
Blurred ball in flight, 60 shots with a still camera, against a second picture made by brute-force rays that shares no drawing code: centre within
0.009 px for 95% and at worst, and total light within 0.12% for 95%, worst 0.42%.
Painted stripes on a spinning ball crossing 60% of the picture, against rays: 9 of 78,263 pixels well inside or outside a stripe were wrong.
With perfect pixels, a square and level camera, and the true ball distance, `fitBallLaunch` gives back the speed to 0.02% and impact to under a microsecond.
Grass was set to look like the one real patch we have, so this is a fit and not an independent check (`tests/data/teeball-100.bin`): average 122 against 126, spread 30 against 30.
The club's shape and path are only checked against sums, not against a filmed club, so trust the bench less for clubhead finding than for the ball.
`noise` is set before sharpening, which makes it stronger: 3 in a dim scene came out as 5 grey levels, where the real indoor clip had 2.
