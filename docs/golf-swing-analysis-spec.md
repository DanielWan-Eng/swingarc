# Golf Swing and Ball Flight Analysis: Product and Engineering Spec

**Status:** v1 outputs confirmed by owner on 24 December 2026. Revised the same day after checking the plan against existing repos (summary in section 17). Repos and UI tools chosen. Waiting on the test clip, then phase 0.
**Use:** personal, not for sale
**Test phones:** iPhone 16e and iPhone 16, iOS 27.2.1 (confirm the exact version)
**Platform:** website first (iPhone Safari and desktop), native iPhone app later
**Mode:** analyze after the swing, not live
**Input:** slow-motion video filmed in the iPhone Camera app, then uploaded (see 5.3)

---

## 1. What this app does

A golfer uploads a slow-motion video of a shot. The app finds the golfer, the club and the ball in every frame, measures the swing and the launch, and gives back the same video with broadcast-style graphics on it, plus the data behind them.

### The three jobs

1. **Interpret the video.** Find body, clubhead and ball, frame by frame. The clubface edge comes later (see stage 5).
2. **Measure.** Turn pixels into speeds, angles, timing and distance.
3. **Give it back.** Play the slow-motion video with the graphics locked to the picture, next to the numbers.

### The rule that makes it professional

Every number and every line on screen carries one of these labels. The app never presents a calculated value as a measured one.

| Label | Meaning | How it is drawn |
|---|---|---|
| **Measured** | Seen directly in the video | Solid line, plain number |
| **Calculated** | Worked out from measured values using physics or geometry | Dashed line, number with a ± range |
| **Experimental** | Possible, but accuracy is not yet proven | Hidden by default, marked "experimental" |

If the input can't support a number, the app shows why ("filmed at 30 fps, ball speed needs 120 or more") instead of a guess.

---

## 2. Confirmed outputs

Everything marked v1 gets built.

### 2.1 Files

| # | Deliverable | Release |
|---|---|---|
| F1 | Slow-motion video in an on-site viewer with graphics that can be switched on and off | v1 |
| F2 | Exported MP4 with the graphics burned in | v1 |
| F3 | `analysis.json`: every metric, with units, label and confidence | v1 |
| F4 | `frames.csv`: body, club and ball position for every frame | v1 |
| F5 | Swing history, saved on the device, with side-by-side comparison | v1.1 |

### 2.2 Swing data

| # | Output | Unit | Camera view | Label | Release |
|---|---|---|---|---|---|
| S1 | Eight swing checkpoints with timestamps | s | Either | Measured | v1 |
| S2 | Tempo: backswing time, downswing time, ratio | s, ratio | Either | Measured | v1 |
| S3 | Clubhead path through the whole swing | px, m | Either | Measured | v1 |
| S4 | Clubhead speed at impact, and speed through the swing | mph | Face on | Measured | v1 |
| S5 | Swing plane: club path compared with the address shaft line | deg | Down the line | Measured (2D) | v1 |
| S6 | Head movement, sway and spine lean | cm, deg | Face on | Measured (2D) | v1 |
| S7 | Knee flex and hip bend | deg | Down the line | Measured (2D) | v1 |
| S8 | Shoulder turn, hip turn and the difference (X-factor) | deg | Either | Calculated (3D estimate) | v1 |
| S9 | Hand speed and wrist path | mph | Face on | Measured | v1 |
| S10 | Likely faults, each with the frame that shows it | list | Depends on fault | Calculated | v1 |
| S11 | Club path at impact, in-to-out or out-to-in | deg | Down the line | Experimental | v2 |
| S12 | Clubface edge path | px, m | Either | Experimental | v2 |

### 2.3 Ball data

| # | Output | Unit | Camera view | Label | Release |
|---|---|---|---|---|---|
| B1 | Ball path while visible | px, m | Either | Measured | v1 |
| B2 | Ball speed | mph | Face on | Measured | v1 |
| B3 | Launch angle | deg | Face on | Measured | v1 |
| B4 | Smash factor (ball speed ÷ club speed) | ratio | Face on | Calculated | v1 |
| B5 | Carry: where the ball lands | yd | Face on | Calculated | v1 |
| B6 | Peak height, flight time, landing angle | yd, s, deg | Face on | Calculated | v1 |
| B7 | Full flight path after the ball leaves view | m | Either | Calculated | v1 |
| B8 | Start direction and curve | deg, yd | Down the line | Measured while visible | v2 |
| B9 | Total distance including roll | yd | Any | Calculated (assumes ground firmness) | v2 |

**Ball speed and launch** stay "measured" because the ball is seen directly in several frames. The fit also assumes the shot starts roughly square to the camera (see 7.2), so `analysis.json` lists that under `assumptions` for both.

### 2.4 Not offered, and why

| Not offered | Reason |
|---|---|
| Measured spin rate | A ball is about 15 pixels wide at 4 m in 1080p. Its markings can't be read. Spin is assumed from the club and labelled. |
| Measured clubface angle | Needs a close, high-speed or multi-camera view. Phase 4 may infer it from start direction and path. |
| Strike location on the face | Same reason |

---

## 3. What "optimal" means

There is no single perfect swing. The app compares each number with a reference band, and later with the golfer's own best shots. **Green** is inside the band, **amber** is near it, **red** is well outside.

### 3.1 Tour and amateur driver averages

As republished in [S1]. Tour rows are TrackMan 2023 season averages. Amateur rows are TrackMan Combine averages from 2024.

| Golfer | Club speed | Ball speed | Smash | Launch | Spin | Attack angle |
|---|---|---|---|---|---|---|
| PGA Tour | 115 mph | 171 mph | 1.49 | 10.4° | 2,545 rpm | -0.9° |
| LPGA Tour | 96 | 143 | 1.49 | 12.6° | 2,506 | +2.8° |
| Men, scratch | 110 | 161 | 1.49 | 11.2° | 2,896 | -0.9° |
| Men, 5 handicap | 101 | 147 | 1.45 | 11.2° | 2,987 | -1.1° |
| Men, 10 handicap | 95 | 138 | 1.45 | 11.9° | 3,192 | -1.2° |
| Men, 14.5 handicap | 94 | 133 | 1.44 | 12.6° | 3,275 | -1.8° |
| Women, scratch | 90 | 131 | 1.46 | 12.7° | 2,831 | -0.9° |
| Women, 15 handicap | 79 | 111 | 1.41 | 13.6° | 3,287 | -2.3° |

### 3.2 PGA Tour averages by club

These also supply the default spin when a golfer picks a club (see 7.4).

| Club | Club mph | Ball mph | Launch | Spin rpm | Carry yd |
|---|---|---|---|---|---|
| Driver | 115 | 171 | 10.4° | 2,545 | 282 |
| 3-wood | 110 | 162 | 9.3° | 3,663 | 249 |
| 5-wood | 106 | 156 | 9.7° | 4,322 | 236 |
| Hybrid | 102 | 149 | 10.2° | 4,587 | 231 |
| 4-iron | 98 | 140 | 10.8° | 4,782 | 209 |
| 5-iron | 96 | 135 | 11.9° | 5,280 | 199 |
| 6-iron | 94 | 130 | 14.0° | 6,204 | 188 |
| 7-iron | 92 | 123 | 16.1° | 7,124 | 176 |
| 8-iron | 89 | 118 | 17.8° | 8,078 | 164 |
| 9-iron | 87 | 112 | 20.0° | 8,793 | 152 |
| Pitching wedge | 84 | 104 | 23.7° | 9,316 | 142 |

Compare a golfer with the closest row for their club speed, not always with the tour.

### 3.3 Swing references

| Metric | Reference | Notes |
|---|---|---|
| Tempo ratio | 3:1 to 4:1 | 3:1 is the popular figure. Another source gives about 1 s back and 0.25 s down, nearer 4:1 [S2]. |
| Peak X-factor | About 56° | Mean of 10 professionals in a Stanford study [S3]. A 3D estimate from one camera is not precise enough to grade to the degree. |
| Smash factor | 1.44 to 1.49 with driver, lower for shorter clubs | Also used as a quality check, with a limit for each club (see stage 9). |
| Swing path, down the line | Downswing stays in the corridor between the address shaft line and a line from the ball through the lead elbow | Coaching convention. Tune it with a coach before grading golfers on it. |
| Head | Stays between the ankles from address to top | Rule from the source repo |

---

## 4. What the GitHub repo gives us

Source: [`mamoonik/golf-swing`](https://github.com/mamoonik/golf-swing), commit `6b72efd`. It contains Python code and a copy of the GolfPose paper (IEEE ICMEW 2022).

### 4.1 What is really in it

| Part | In the repo? | Use here |
|---|---|---|
| Joint angle math | Yes, code | Reuse the method |
| Swing stage rules from hand position | Yes, code | Starting point for checkpoints |
| Head-between-ankles rule, core lean, knee and hip checks | Yes, code | Reuse for S6, S7 and S10 |
| Club tracking | **No code.** Described in the paper only | Rebuild from the paper's method |
| Trained GolfPose model and its 120,000-image dataset | **No** | Train our own |
| Ball tracking | **No** | New work |
| Speed, distance or trajectory | **No** | New work |

`pose_analyzer.py`, which the README tells you to run, is not in the repo. The real code is `GolfSwingAnalysis_v2_Integration.py`.

### 4.2 What to take from the paper

- **Use neighbouring frames.** GolfPose feeds three frames at once, so a blurred or hidden club can be found from the frames around it.
- **Track body and club together.** It uses 38 points across both.
- **Correct the club with line detection.** This step cut average error at the hosel (where the shaft meets the head) from 11.93 to 10.76 pixels, and the spread of errors from 33.89 to 22.39.
- **Film above 120 fps.** Their data was recorded that way to limit blur.

The club correction, in short:

1. Take the predicted grip end and middle of the hands. Their direction is the expected shaft direction.
2. Crop around the club and detect line segments.
3. Drop segments more than 15° from the expected direction.
4. Join the remaining segments end to end, nearest first, and keep the longest line.
5. If that line is within 15° of the expected direction, move the predicted hosel onto it. Otherwise use the end of the line.

### 4.3 Repo faults to avoid

- It judges each frame alone, so hands coming down read as "take back". Track the order of the swing instead.
- Its posture check only runs when the head is out of position. Always run it.
- Its spine label prints the knee angle.
- Its "hands together" test depends on where the golfer stands in the picture.

**License:** the repo has no license. Use it as a reference and write new code from the ideas (see 4.5).

### 4.4 Repos for this project

Checked on 24 December 2026 by reading the code and license files. None of them has been run on real footage. GolfMisa's tracker has been run on synthetic face-on shots (see "Ball tracker test" below).

**Fork these three (confirmed by owner)**

| Repo | Job | License | What we change |
|---|---|---|---|
| `m0ntydad0n/swingtrack` | Clubhead, grip and shaft, down the line. Labels each point as seen or filled in, which matches our rule in section 1. | Apache 2.0 | Port the tracker to TypeScript. Retrain smaller for phones. |
| `nishsm/swingtrace` | Clubhead, shaft and hands, face on or from behind | AGPL 3.0 | Export to ONNX, retrain a smaller model, replace fixed-frame timing with timestamps |
| `weitaichen/GolfMisa` | Phone web app that finds the ball and draws a tracer, all on the device | No license file. Owner of this project reports permission was granted. | Use its ball detection and tracking as the base for stage 6. Replace its video reading and add our measurements. |

**How they fit together**

| Our part | Starts from |
|---|---|
| Ball tracking and tracer, both views (stage 6) | GolfMisa |
| Club path, face on (stage 5) | swingtrace |
| Club path, down the line (stage 5) | swingtrack |
| Decoding, calibration, speeds, launch, flight, data files | Written new from this spec |

**Ball tracker test.** Six computer-made face-on shots at 240 fps, 90 to 165 mph, with 1/1000 and 1/2000 s blur. The same 3D fit (7.2) was applied to each tracker's points.

| Tracker | Ball placed within 12 px | Wrong points | Ball speed error | Launch error |
|---|---|---|---|---|
| GolfMisa | 71 of 73 visible frames | 0 | 0.3% or less | 0.2° or less |
| `pure-motion` | 0 of 73 | All | About 50% low | About 10° or more |

`pure-motion` found the resting ball every time, then followed something else, probably the club. Allowing longer streaks did not fix it. This is why GolfMisa stays as the base, even though its author recommends filming from behind.

**Limits of this test:** the scene was simple, the golfer did not move, and the fit was given the exact scale. It shows the tracker can work face on. It does not show accuracy on real video. Phase 0A does that.

GolfMisa reads frames by playing the video and assumes one fixed frame rate. That is not accurate enough for speed at 240 fps, so its input must come from our decoder with real timestamps (stage 1).

**Reference only (read, don't copy)**

| Repo | Use | License |
|---|---|---|
| `mamoonik/golf-swing` | Body angles, stage rules, GolfPose paper | None |
| `wmcnally/golfdb` | Eight checkpoint definitions, test clips | CC BY-NC 4.0, fine for personal use |
| `tkashish/flightline` | Honest list of what goes wrong in browser ball tracking | None found |
| `m0ntydad0n/swingevents` | Swing position rules to compare with stage 4 | Apache 2.0 |
| `qaz812345/TrackNetV3` | Small fast ball tracking, for phase 4 | MIT |
| `cyrusnip426/pure-motion` | Finding swings quickly, strike sound, slow-motion timing, start direction and club path from behind (phase 4). Not for face-on ball tracking. | AGPL 3.0 |
| `Hokchris/swingpulse` | Compare its face-on ball speed method with ours | None. Ask before using any code. |

**Pretrained model to try**

| Repo | Use | License |
|---|---|---|
| `MingHanLee/GolfPose` (ICPR 2024) | Marks five club points: shaft, hosel, heel, toe down and toe up. Use it on a computer to pre-label frames for the clubface edge. | Custom. Training our own models is allowed. Sharing the dataset is not. |

Its models have download links in the repo, which we have not tested. The dataset must be requested from the authors by email. It covers six golfers filmed in a lab, with blurry club frames removed, so expect it to be weak near impact.

This is a different project from the 2022 GolfPose paper in 4.2.

**Install as packages (never fork)**

`mediabunny`, `@mediapipe/tasks-vision`, `onnxruntime-web`

**Training data:** the Roboflow "golf-club-tracking" set, 11,479 labelled images, CC BY 4.0. Credit the authors.

#### Gaps these repos do not fill

1. **No clubface edge.** Both club models find the clubhead, not the edge of the face. Version 1 draws the clubhead path and calls it that. The face edge is a v2 output that starts from GolfPose's hosel, heel and toe points, corrected by hand.
2. **Weak through impact.** `swingtrack` finds the clubhead in 63.8% of frames on its owner's held-out swings and 44.8% of hand-checked visible frames on a new golfer. Most misses are in the downswing. `swingtrace` found the head directly in 71.6% of frames on seven new videos.
3. **Model size.** The two models are about 89 MB and 40 MB. Both are over the 25 MiB per-file hosting limit and likely slow on a phone. Use them on a computer in phase 0A, then train a small model for the phone (see section 10).
4. **No measurements.** None of the forks gives ball speed, launch angle or carry. Sections 7.2 and 7.4 are ours.

### 4.5 License rules for a personal project

- Not selling the app removes the non-commercial limits (GolfDB) and makes AGPL easy to live with.
- It does not remove copyright. A repo with no license still belongs to its author, even for free projects. Ask first, or write our own version.
- If the site is public and uses AGPL code, offer visitors the source code.
- Keep every license file and credit in place.
- **GolfMisa permission:** save the owner's message in the repo as `docs/permissions/golfmisa.md`, with the date and what was allowed. It should cover changing the code, and publishing it if the site goes public. That matters because `swingtrace` is AGPL, so a public site using both would need to share the source.
- `mamoonik/golf-swing` and `tkashish/flightline` still have no license. Read them only.

---

## 5. Filming requirements

Accuracy is decided mostly at the camera. The app must check each clip and tell the golfer what to fix.

| Setting | Minimum | Best |
|---|---|---|
| Frame rate | 120 fps for ball speed, 60 for swing only | 240 fps |
| Resolution | 1080p | 1080p at 240 fps on the two test phones. Neither films 4K at 120 fps. |
| Orientation | Landscape | Landscape |
| Shutter | Bright daylight on auto | 1/2000 s or faster |
| Support | Tripod, phone level | Same |

### 5.1 Camera positions

**Face on (gives swing, club speed, ball speed, launch).** Camera facing the golfer's chest, 4 m from the ball, about 1 m high, square to the target line. At 4 m a 1080p landscape frame covers about 5.5 m by 3.1 m, enough for the full swing arc and about 2.7 m of ball flight. The phone is beside the shot, not in line with it.

**Down the line (gives swing plane, start direction, curve).** Camera behind the hands, looking at the target, 3 to 4 m back.

One clip gives one view. A golfer who wants every number films two shots, or uses two phones.

Measure the distance from camera to ball with a tape when you can. It is the best check on the scale.

### 5.2 Why frame rate and shutter matter

| Object | Travel per frame at 240 fps | Blur at 1/1000 s | Blur at 1/2000 s | Blur at 1/4000 s |
|---|---|---|---|---|
| Clubhead at 100 mph | 19 cm | 4.5 cm | 2.2 cm | 1.1 cm |
| Ball at 140 mph | 26 cm | 6.3 cm | 3.1 cm | 1.6 cm |

A website can't set the shutter speed, and it can't be changed after filming. The site gives lighting advice and measures blur. The native app should lock the shutter.

### 5.3 How to record and upload

1. Film in the iPhone **Camera app**, in Slo-mo mode at 1080p and 240 fps. Both test phones support this [S5].
2. Do not trim or edit the clip in Photos first. One developer report says trimming drops it to 30 fps.
3. Upload the original on the site. The site counts the real frames and rejects a flattened file with clear instructions.

The site does not record video itself. Safari's live camera is reported to stop at 60 fps [S6], which is too slow for ball speed. We have not confirmed that Safari passes on all 240 fps when a clip is uploaded. Phase 0B tests it.

---

## 6. Video processing pipeline

Everything runs on the golfer's device. Video is never uploaded to a server.

```
 Video file
    │
 1  Check and decode ──► real frame times, quality report
 2  Calibrate ─────────► level, scale, ball at rest
 3  Track body ────────► joints per frame
 4  Find checkpoints ──► address … impact … finish
 5  Track club ────────► grip, hosel, clubhead
 6  Track ball ────────► ball centre per frame
 7  Measure ───────────► speeds, angles, tempo
 8  Model flight ──────► carry, height, path
 9  Check quality ─────► confidence, warnings
10  Draw and export ───► viewer, MP4, JSON, CSV
```

### Stage 1: Check and decode

- Read the file with **Mediabunny** and decode with **WebCodecs**.
- **Use each frame's own timestamp.** iPhone slow-motion video can have a variable frame rate. Never assume `frame ÷ 240`.
- Count real frames. If a "slow-motion" file arrives at about 30 fps, the phone may have flattened it on upload. Warn the golfer and explain how to choose the original.
- If a file has already been slowed down, the timestamps are wrong by a fixed factor. Ask for the original capture rate and store it as `timeScale`.
- Never hold every frame in memory. One 1080p RGBA frame is about 8 MB, so a 5-second clip at 240 fps would need about 10 GB.

### Stage 2: Calibrate

1. **Level.** Correct camera tilt and roll from the phone's level data if present, or from a horizon or alignment stick. One degree of roll adds one degree of error to launch angle.
2. **Find the resting ball.** Average its measured diameter over at least 30 still frames.
3. **Set the scale.** A golf ball is 42.67 mm wide, so `metres per pixel = 0.04267 ÷ diameter in pixels`. At 4 m the ball is about 15 pixels wide, so the average must be good to about a quarter of a pixel.
4. **Cross-check** with a typed camera distance if the golfer gives one. If the two differ by more than 5%, warn. This check also depends on the focal length, so a warning can mean either one is off.
   - Use a default 69° horizontal view for the focal length. It does not need to be exact (see 7.2).
5. Correct lens distortion if a profile for that phone exists.

Do not use the golfer's height as the main scale. It is much less precise, and the scale error passes straight into ball speed.

### Stage 3: Track the body

- **MediaPipe Pose Landmarker**, 33 joints, with 3D estimates included. No separate 3D-lifting model in v1.
- Use the larger model, since this is not live.
- Run every fourth frame in the slow parts, and every frame from the top of the swing until just after impact. Interpolate between.
- Smooth with a filter that runs forward and backward through time, so the smoothing adds no delay.

### Stage 4: Find the checkpoints

Eight events, matching the GolfDB research set:

| # | Checkpoint | How it is found |
|---|---|---|
| 1 | Address | Last still moment before the club moves |
| 2 | Toe-up | Shaft level with the ground, going back |
| 3 | Mid-backswing | Lead arm level with the ground |
| 4 | Top | Lead wrist's last change from up to down before impact |
| 5 | Mid-downswing | Lead arm level with the ground, coming down |
| 6 | Impact | Three signals combined, below |
| 7 | Mid-follow-through | Shaft level with the ground, after impact |
| 8 | Finish | Hands high and body still |

**Impact** uses, in order of trust:

1. The first frame where the ball has left its resting place.
2. The clubhead reaching the ball.
3. The strike sound: a sharp high-frequency spike in the audio.

**Correct the sound for distance.** Sound takes about 12 ms to travel 4 m, nearly 3 frames at 240 fps. Use `impact time = sound time − distance ÷ 343`. Practice swings have no strike, so never require the sound.

Impact usually falls between two frames. Estimate it to a fraction of a frame from the ball's fitted path.

### Stage 5: Track the club

**What is tracked in v1.** Three points on the club: grip end, hosel, and the **centre of the clubhead**. The clubhead centre draws the swing path and gives club speed.

**What is added in v2.** The **face edge**: the middle of the leading edge, the bottom front edge of the clubface. Estimate it as the midpoint between the heel and lower toe points. Never switch between clubhead centre and face edge within one path, because the jump would look like speed.

**How the face edge gets built**

1. Run GolfPose on a computer over our own clips to pre-label hosel, heel and toe.
2. Correct the labels by hand, mainly from mid-downswing to just after impact, where it is weakest.
3. Train the small phone model on the corrected frames.
4. Keep the output experimental until it passes the targets in section 10.

**Method**

1. **Detect.** A small neural network looks at three frames at a time and outputs a heatmap for grip end, hosel, clubhead centre and ball. Heel and toe are added in v2.
2. **Look where it should be.** Search a zoomed crop around the predicted position. In a 2026 study, a second zoomed pass raised frames with a found clubhead from about 62% to about 86% [S4].
3. **Correct.** Apply the paper's line method (4.2).
4. **Reject bad points.** Drop any too far from the local path, or farther from the hands than the club is long.
5. **Smooth and fill.** A Kalman filter with a backward pass bridges short gaps.
6. **Handle blur.** A blurred clubhead is a streak. Its centre is the position at mid-exposure, so time it there.
7. **Draw.** Fit a smooth curve through the points so the trail doesn't show corners.

**Before the network is trained**, ship an assisted mode: the golfer taps the clubhead in four or five frames, and steps 3 to 7 fill in the rest. It works from day one, and with permission the corrected clips become training data.

### Stage 6: Track the ball

Start from GolfMisa's detector and tracker for both views. It works on a copy 640 pixels wide, so measure the ball's resting size (stage 2) on the full-size frame instead. If real clips give noisy positions, refine each one on the full-size frame too.

**At rest and at launch (face on)**

1. Start from the resting ball found in stage 2.
2. After impact, search only a small zone ahead of the ball, along its predicted path.
3. Subtract the previous frame. The background is still, so the ball stands out.
4. Keep round or streak-shaped bright spots of the right size.
5. Reject anything that doesn't fit a straight, steady-speed path over these few frames. This removes divots, tees and grass.
6. Reject any path that matches the clubhead's. After impact the ball is faster than the club and pulls away from it. `pure-motion` failed this way in our test.

**In the air (down the line)**

1. Predict the next position with a Kalman filter that includes gravity and drag.
2. Search a small zone there, using three frames at a time.
3. Stop when the ball is under about 1.5 pixels or lost for 10 frames. In 1080p that is about 40 m away, and in 4K about 80 m.
4. Hand over to the flight model. The line changes from solid to dashed at that exact point.

### Stage 7: Measure

See section 7.

### Stage 8: Model the flight

See section 7.4.

### Stage 9: Check quality

Each metric gets a confidence from 0 to 1 and any warnings. Examples:

| Check | Action |
|---|---|
| Smash factor above the limit for that club | Flag club and ball speed |
| Fewer than 4 ball frames | No ball speed |
| Camera moved during the swing | Stabilize, or refuse if too much |
| Clubhead found in under 70% of downswing frames | Show the path, hide club speed |
| Fitted start direction more than 10° from square | Warn: camera is not square to the shot |

**Smash factor limit.** One fixed limit of 1.52 is wrong at both ends. It flags good drives and misses bad wedge readings. Use:

```
highest real smash = the club's tour smash from 3.2 + 0.04, never more than 1.50
limit              = highest real smash × (1 + 2 × smash error)
smash error        = √(ball speed error² + club speed error²), each as one standard deviation
```

At the target accuracy in section 10 the smash error is about 3.9%.

| Club | Tour smash | Limit | Good shots flagged, old → new | Readings 15% too high caught, old → new |
|---|---|---|---|---|
| Driver | 1.49 | 1.62 | 30% → 2% | 100% → 93% |
| 7-iron | 1.34 | 1.49 | 0% → 0% | 64% → 82% |
| Pitching wedge | 1.24 | 1.38 | 0% → 0% | 5% → 80% |

These rates are simulated. The 0.04 margin is our own choice, so check it on real shots.

### Stage 10: Draw and export

See section 8.

### Time budget

The target is 30 seconds for a 5-second clip, which has 1,200 frames. That leaves 25 ms per frame, too little to run every model on every frame. So work in two passes:

1. **Quick scan.** Run body tracking about 12 times a second on small frames to find the swing. The strike sound can help.
2. **Full pass.** Run the models only from just before the club moves to just after the finish. Use every frame from the top of the swing until just after impact, and every fourth frame elsewhere.
3. Ball tracking runs only from just before impact until the ball is lost.
4. Decode once and share frames between stages.

The idea comes from `pure-motion`, whose author reports a 35 to 40% saving. Phase 0B measures decode and model speed, which decides whether 30 seconds is realistic.

---

## 7. The math

### 7.1 Clubhead speed

Fit a smooth curve to the last 5 or so clubhead-centre positions **before** impact and take its speed at impact. Do not include frames after impact, because the ball slows the club. The toe moves faster than the middle of the face, so always measure the same point.

### 7.2 Ball speed and launch angle

**The main trap:** the ball rarely flies exactly square to the camera. If it starts 3° toward or away from the camera, simple pixel measurement gets the speed wrong. Fit the real 3D line instead.

Put the origin at the resting ball, with the camera at distance `D` and focal length `f` in pixels. For each frame at time `t` after impact:

```
x = s · t · cos(launch) · cos(start)
y = s · t · sin(launch)
z = D + s · t · cos(launch) · sin(start)

predicted pixel:  u = f · x / z ,  v = f · y / z
```

Solve for speed `s`, `launch`, `start` and the exact impact time by least squares, with a weak assumption that `start` is near zero. `f ÷ D` comes from the ball's resting size. `f` alone only needs to be roughly right.

**Focal length barely matters.** Simulated over 250 shots per row, with 1 pixel of tracking noise:

| Focal length error | Ball size error | Ball speed error, 95% of shots | Launch error, 95% of shots |
|---|---|---|---|
| None | None | 0.9% | 0.2° |
| 10% either way | None | 0.9% | 0.2° |
| None | 1.7% | 3.1% | 0.2° |
| 10% either way | 1.7% | 3.6% | 0.2° |

Put the effort into measuring the resting ball's size.

`start` is measured from the camera's view, not from the target. It fixes the speed. It is only a true start direction if the camera was square.

**Simulated effect** (140 mph drive, 240 fps, scale good to 1.5%, start direction varying by about 3°):

| Method | Ball speed error, 95% of shots |
|---|---|
| Simple pixel distance | Up to about 8% |
| 3D line fit | Up to about 3.5% |
| 3D line fit, scale only good to 3% | Up to about 6% |

**Rolling shutter.** Phone sensors read from top to bottom, so a rising ball is captured slightly early as it climbs the frame. With a 4 ms readout this makes speed read about 2% low. Give each point its own time: `t = frame time + (row ÷ height) × readout time`. Measure the readout time per phone model.

### 7.3 Swing plane and body angles

- **2D joint angle:** the angle at joint B between A and C, using `atan2`, folded into 0 to 180°.
- **Swing plane (down the line):** angle between the club's path and the address shaft line, with the largest departure above and below the corridor.
- **Tilt correction:** rotate the image to correct camera pitch and roll. A ground-plane correction (homography) is valid only for points **on the ground**, such as feet and ball. Do not apply it to hands or club.
- **Shoulder and hip turn:** from MediaPipe's 3D points, always labelled as an estimate.

### 7.4 Ball flight model

Steps through the flight 100 times a second with gravity, air drag and lift from spin. It takes under 1 ms per shot in Node.js, so no lookup table is needed.

```js
// Ball flight model. Units in: mph, degrees, rpm, m/s wind. Units out: yards, seconds, metres for path.
const M = 0.04593, R = 0.021335, G = 9.81, MPH = 0.44704, YD = 0.9144;
const C = { a: 0.2243, b: 0.1628, c: 0.2467, v0: 26.1018, w: 1.5, l1: 0.3214, l2: 0.0809, tau: 24.6 };

export function fly({ ballMph, launchDeg, spinRpm, startDeg = 0, axisDeg = 0,
                      windTail = 0, windRight = 0, rho = 1.225, dt = 0.01 }) {
  const rad = Math.PI / 180, area = Math.PI * R * R;
  const v = ballMph * MPH, la = launchDeg * rad, az = startDeg * rad, ax = axisDeg * rad;
  const w0 = spinRpm * 2 * Math.PI / 60;
  let p = [0, 0, 0]; // x downrange, y up, z right
  let u = [v * Math.cos(la) * Math.cos(az), v * Math.sin(la), v * Math.cos(la) * Math.sin(az)];
  const W = [-Math.sin(az) * Math.cos(ax), -Math.sin(ax), Math.cos(az) * Math.cos(ax)]; // spin axis
  const acc = (u, t) => {
    const r = [u[0] - windTail, u[1], u[2] - windRight], s = Math.hypot(...r);
    const S = R * w0 * Math.exp(-t / C.tau) / s;                       // spin ratio
    const cd = C.a + C.b * S + C.c / (1 + Math.exp((s - C.v0) / C.w)); // drag, rises at low speed
    const cl = C.l1 * S / (C.l2 + S);                                  // lift, saturates
    const q = 0.5 * rho * area * s * s / M, d = r.map(k => k / s);
    const L = [W[1] * d[2] - W[2] * d[1], W[2] * d[0] - W[0] * d[2], W[0] * d[1] - W[1] * d[0]];
    const n = Math.hypot(...L) || 1;
    return [0, 1, 2].map(i => -cd * q * d[i] + cl * q * L[i] / n - (i === 1 ? G : 0));
  };
  const add = (a, b, k) => a.map((x, i) => x + k * b[i]);
  const path = [{ t: 0, p }];
  let apex = 0;
  for (let t = 0; t < 12; t += dt) {
    const k1 = acc(u, t), k2 = acc(add(u, k1, dt / 2), t + dt / 2);
    const k3 = acc(add(u, k2, dt / 2), t + dt / 2), k4 = acc(add(u, k3, dt), t + dt);
    const un = u.map((x, i) => x + dt / 6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
    const pn = p.map((x, i) => x + dt * u[i] + dt * dt / 6 * (k1[i] + k2[i] + k3[i]));
    if (pn[1] < 0) {
      const f = p[1] / (p[1] - pn[1]), q = p.map((x, i) => x + f * (pn[i] - x));
      path.push({ t: t + f * dt, p: q });
      return { carryYd: q[0] / YD, sideYd: q[2] / YD, apexYd: apex / YD, timeS: t + f * dt,
               landDeg: Math.atan2(-un[1], Math.hypot(un[0], un[2])) / rad, path };
    }
    p = pn; u = un; apex = Math.max(apex, p[1]); path.push({ t: t + dt, p });
  }
  return null; // never landed: reject the inputs
}
```

**How good it is.** The constants were fitted to published TrackMan averages for 23 PGA and LPGA clubs, plus PGA height and landing data. On clubs left out of the fit, carry was off by 4.1 yards on average and 15 at worst. Checked against the table in 3.2, it is within 5 yards for nine of 11 clubs. It reads the tour driver about 12 yards short and the pitching wedge about 9 short. Refit it when we have real launch monitor data.

**Test values** (still air, sea level):

| Ball speed | Launch | Spin | Carry | Height | Landing angle | Time |
|---|---|---|---|---|---|---|
| 171 mph | 10.4° | 2,545 | 270.3 yd | 34.6 yd | 42.2° | 6.90 s |
| 123 | 16.1° | 7,124 | 174.5 | 29.8 | 49.3° | 5.99 |
| 140 | 12.0° | 2,900 | 215.9 | 25.4 | 37.8° | 5.89 |
| 110 | 17.0° | 6,700 | 151.4 | 23.4 | 44.9° | 5.28 |
| 90 | 25.0° | 8,800 | 108.6 | 22.1 | 49.4° | 4.71 |

**Spin.** Use the average for the chosen club (3.2) as the starting value and allow ±25% (one standard deviation) in the range shown. This was ±15%. In CaddieSet [S7], backspin for the same golfer and club mostly varies by 15 to 30%, and by more for some golfers with driver. Its 7-iron average is also about 4,560 rpm, well under the tour's 7,124, so tour spin may be too high for amateurs. Check this on real shots. If the golfer has launch monitor numbers, let them type their own.

**Conditions.** Let the golfer enter wind, temperature and altitude. In this model a 10 mph wind changes a 216-yard drive by about 13 yards against or 8 yards with.

### 7.5 Expected carry range

Simulated, still air, good calibration, spin assumed from the club at ±25%, about 95% of shots. The original ranges were widened for the larger spin spread:

| Shot | Carry shown |
|---|---|
| Driver, 140 mph ball speed | 216 ± 19 yd |
| 7-iron, 110 mph | 151 ± 14 yd |
| Pitching wedge, 90 mph | 109 ± 12 yd |

Always show the range with the number. These are predictions until tested on real shots.

### 7.6 Flight from behind (v2)

With the camera's position and angle known, fit the flight model to the ball's visible path and solve for speed, launch, start direction and curve together. Simulation suggests this could be very accurate under perfect conditions. Small errors in camera angle will reduce that, so it stays experimental until tested.

---

## 8. The returned video

### 8.1 Broadcast graphics

| Layer | What it shows | Default |
|---|---|---|
| Swing path | Trail from the clubhead, colored by speed. Backswing and downswing in different tones. | On |
| Ball tracer | Solid while tracked, dashed once modelled | On |
| Plane corridor | See-through band the downswing should stay inside (down the line) | On |
| Data cards | Club speed, ball speed, launch, carry. Each appears at the moment it happens. | On |
| Checkpoint markers | Eight ticks on the timeline | On |
| Head box | Turns red when the head leaves it | Off |
| Skeleton | Body joints and lines | Off |
| Ghost | See-through overlay of the golfer's best swing, matched by checkpoint | Off, v1.1 |

### 8.2 Drawing rules

- Graphics lock to the frame's timestamp, never to a clock. They must not drift when scrubbing.
- The trail grows with the swing. It is never shown ahead of the club.
- Lines have a dark outline so they stay readable over grass and sky.
- No text covers the ball, the clubhead or the golfer's hands.
- Tracked and modelled parts always look different.

### 8.3 Viewer

- Play at full, 1/2, 1/4 and 1/8 speed.
- Step one frame forward or back.
- Drag anywhere on the timeline without lag.
- Tap a checkpoint or a number to jump to its frame.
- Switch each layer on or off.
- Pinch to zoom, with graphics staying attached.
- Compare two swings side by side, lined up at impact (v1.1).

**Making scrubbing instant.** Normal video stores most frames as changes from earlier ones, so stepping back is slow. During analysis, make a second copy at 720p where every frame is complete. Use it while dragging, then show the original frame when the finger stops. Keep only about 48 decoded frames in memory.

### 8.4 Export

MP4 in the original resolution, at a chosen slow-motion speed. Encode with WebCodecs. If the phone can't, fall back to 1080p.

---

## 9. Raw data format

Rules: SI units in the file, converted only for display. Missing values are `null`, never zero. Every metric carries its label, range and confidence.

```json
{
  "schema": "1.0",
  "clip": {
    "id": "uuid", "view": "face_on", "width": 1920, "height": 1080,
    "frameCount": 1180, "medianFps": 239.8, "timeScale": 1,
    "handedness": "right", "club": "driver"
  },
  "calibration": {
    "metresPerPixel": 0.00285, "scaleSource": "ball_diameter",
    "ballDiameterPx": 14.97, "cameraDistanceM": 4.0, "rollDeg": 0.4, "confidence": 0.93
  },
  "events": [
    { "name": "impact", "timeS": 2.4168, "frame": 580, "confidence": 0.97, "sources": ["ball", "audio"] }
  ],
  "metrics": {
    "ballSpeed":  { "value": 62.6, "unit": "m/s", "label": "measured",   "low": 60.4, "high": 64.8, "confidence": 0.9,
                    "assumptions": ["shot starts roughly square to the camera"] },
    "carry":      { "value": 197.4, "unit": "m",  "label": "calculated", "low": 180.0, "high": 214.8, "confidence": 0.7,
                    "assumptions": ["spin from club average", "no wind"] },
    "clubPathDeg": { "value": null, "reason": "needs down-the-line view" }
  },
  "flight": {
    "tracked":  [ { "t": 0.004, "x": 0.25, "y": 0.05, "z": 0.0 } ],
    "modelled": [ { "t": 0.05, "x": 3.04, "y": 0.65, "z": 0.0 } ]
  },
  "faults": [
    { "id": "head_sway", "severity": "amber", "frame": 431, "evidence": "head 4 cm outside trail ankle" }
  ],
  "warnings": [ "low_light" ]
}
```

`frames.csv`: one row per frame with `frame, time_s`, then `x, y, confidence` for every joint, `grip`, `hosel`, `clubhead`, `face_edge` and `ball`, and a `source` column (`detected` or `filled`) for each club point and the ball. `face_edge` stays empty until v2.

---

## 10. Accuracy and speed targets

A phase is finished when these pass, not when the code runs.

| Measure | Target | Tested against |
|---|---|---|
| Impact frame | Within 1 frame on 95% of clips | Hand-labelled clips |
| Other checkpoints | Within 5 frames at 240 fps on 90% | Hand-labelled clips |
| Clubhead position | Median error under 10 px in 1080p | Hand-labelled frames |
| Clubhead found | 90% of downswing frames in good light | Hand-labelled frames |
| Clubface edge position (v2) | Median error under 10 px in 1080p | Hand-labelled frames |
| Clubhead speed | Within 5% on 90% of shots | Launch monitor |
| Ball speed | Within 4% on 90% of shots | Launch monitor |
| Launch angle | Within 1.5° on 90% of shots | Launch monitor |
| Carry | Inside the shown range on 90% of shots | Launch monitor |
| Analysis time | Under 30 s for a 5-second, 240 fps clip on a recent iPhone | Real phone |
| Frame step in viewer | Under 50 ms | Real phone |

### First check: the owner's test clip

The owner will upload a slow-motion clip along with real data for the same shot, recorded by a separate system. This is the first true test of the app. **Status: waiting for upload.**

**What to send**

| Item | Why it is needed |
|---|---|
| Original video file, not a copy sent through a chat app | Those apps often compress video and drop frames |
| Capture frame rate, such as 240 fps | Confirms the timestamps |
| Camera view and distance to the ball, if known | Checks the scale |
| Club, and right- or left-handed | Sets spin and direction |
| Which system recorded the real data | Each measures some numbers and calculates others |
| Every number it gave, with units | The answers to check against |
| Wind, and indoor or outdoor | Carry depends on it |

**Answer sheet** (`tests/clips/<clip>/truth.json`). Leave unknown values as `null`.

```json
{
  "clip": "clip01", "source": "name of the system", "club": "driver", "handedness": "right",
  "view": "face_on", "captureFps": 240, "cameraDistanceM": null, "indoor": null, "windMps": null,
  "truth": {
    "clubSpeedMph": null, "ballSpeedMph": null, "launchDeg": null, "startDirectionDeg": null,
    "spinRpm": null, "spinAxisDeg": null, "carryYd": null, "totalYd": null,
    "apexYd": null, "landingAngleDeg": null, "hangTimeS": null
  },
  "carryType": "measured, calculated or normalized"
}
```

**Run it blind.** The analysis must not read `truth.json`. The owner puts the real numbers in that file and does not paste them into the chat. Save the app's results first, then open the answers and compare. Otherwise it is easy to adjust the app until it matches one shot.

**Three separate tests**, so an error can be traced to its cause:

| Test | Input | Compare with | What it checks |
|---|---|---|---|
| A. Video | The clip | Real club speed, ball speed and launch | Tracking, scale and timing |
| B. Flight | Real ball speed, launch and spin | Real carry, height and time | The flight model alone |
| C. Full chain | The clip | Real carry | Everything together |

**Report for each number:** app value, shown range, real value, error in units and percent, and whether the real value falls inside the range.

**Then simulate.** Rerun the clip as if it had been filmed worse: 120 and 60 fps, lower resolution, extra blur, and scale off by 1%, 3% and 5%. This shows which filming conditions matter most and tests the limits in section 5.

**Limits of this test**

- One shot can reveal a fault. It cannot prove accuracy. Do not tune constants to match it.
- If the clip lacks something the method needs, such as a visible ball at rest, report that number as not possible instead of guessing.
- Launch monitors often calculate carry, or adjust it to standard weather. Compare like with like.

### Test material needed

1. **Labelled clips:** at least 30 swings, different golfers, clubs, light and both views.
2. **Launch monitor session:** at least 50 shots filmed while a launch monitor records. One rented bay session is enough to start.
3. **Synthetic shots:** computer-made ball paths with known answers, to test the math without video.

### Public datasets

| Dataset | Good for | Not good for | License |
|---|---|---|---|
| GolfDB | Checkpoint timing: 1,400 clips with the eight events marked | Ball or club speed. It has no ball data. | CC BY-NC 4.0 |
| CaddieSet | Typical spin, ball speed and carry for real golfers: 1,757 shots | Testing our video tracking. The repo has **one table and no videos**, and no launch angle or club speed. | MIT |
| YouTube launch monitor clips | A rough look only | Accuracy. Re-encoding usually changes frame timing and detail. | Belongs to each uploader |

None of these can check our ball speed. Only the owner's clip and a launch monitor session can.

### Training the club and ball network

- **Clubhead (v1):** start from the Roboflow set in 4.4, then add our own corrected frames from assisted mode.
- **Clubface edge (v2):** pre-label with GolfPose and correct by hand (see stage 5).
- **Size:** train a small model for the phone, under the 25 MiB file limit. The big models can label frames for it on a computer.
- Aim for 3,000 or more labelled frames from at least 40 golfers. The 2026 study used 700 and still missed many frames.
- Add artificial blur, brightness changes and noise.
- Split training and test sets **by golfer**, never by frame. Otherwise results look better than they are.

---

## 11. Technology

| Job | Choice | Why |
|---|---|---|
| Language | TypeScript | One codebase for site and engine |
| Read and write video | Mediabunny (MPL 2.0) + WebCodecs | Frame-exact, uses the phone's video hardware |
| Body tracking | MediaPipe Pose Landmarker | Runs in the browser, 33 joints with 3D estimates |
| Club network | Start from `swingtrace` and `swingtrack`, then retrain a small model. Run with ONNX Runtime Web on WebGPU. | Working starting point |
| Ball tracking | Start from GolfMisa's detector and tracker, fed by our decoder | Already works in a phone browser, no network needed |
| Off the main thread | Web Workers | Page stays responsive |
| Graphics | Canvas or WebGL over the video | Same drawing code for viewer and export |
| Screens | React, Vite, Tailwind and shadcn/ui | See section 13 |
| Storage | IndexedDB on the device | No account, private |
| Hosting | Static site on Cloudflare Pages | Free, secure `https` |

**Watch out for**

- Cloudflare Pages allows 25 MiB per file. Check the size of the larger MediaPipe model and any trained model. Split or host them elsewhere if needed.
- WebGPU and full WebCodecs need Safari 26 or later. On older phones, use the slower fallback and say so.
- `swingtrace` is built on an Ultralytics YOLO model under AGPL. That is fine for personal use. If the project is ever sold, replace it.
- GolfDB is non-commercial only. Same rule.
- Use 16-bit model weights. Go to 8-bit only if accuracy holds on the test clips.

### Suggested structure

```
/engine          no screen code, fully testable
  decode/  calibrate/  pose/  events/  club/  ball/  metrics/  flight/  quality/
/render          graphics shared by viewer and export
/web             pages and viewer
/training        Python: labelling, training, export to ONNX
/tests           synthetic shots, labelled clips, launch monitor data
```

---

## 12. Build order

| Phase | Builds | Done when |
|---|---|---|
| **0A. Test clip** | Run the owner's clip through tracking and math on a computer. Tests A, B and C, then the simulations. | Comparison report reviewed by owner |
| **0B. Phone check** | Open an iPhone slow-motion clip in Safari, picked from Photos and again from Files. Confirm true frame rate, decode speed, memory and body tracking speed. The page must be on `https`, since Safari's video decoding needs it. | Measured on the iPhone 16e and 16 and written down |
| **1. Swing** | Decode, body tracking, checkpoints, tempo, body metrics, viewer, JSON and CSV | Checkpoint targets pass |
| **2. Club** | Assisted mode first, then the trained network. Clubhead path, club speed, plane. The clubface edge follows in v2. | Club targets pass |
| **3. Ball, face on** | Calibration, ball speed, launch, flight model, carry, tracer, MP4 export | Ball targets pass |
| **4. Ball, from behind** | Long tracking, start direction, curve, club path | Tested against a launch monitor |
| **5. Interface design** | Full visual design, history, ghost, compare | Owner approval |
| **6. Native iPhone app** | Shutter lock, 240 fps capture, automatic clipping | Later decision |

Phase 0 comes first because three unknowns could change the plan: whether the method matches real data, whether Safari passes on the original 240 fps file, and whether a phone can decode it fast enough. 0A and 0B can run in either order.

---

## 13. Interface outline

Full design comes in phase 5. These points affect the engine, so they are set now.

1. **Add video:** upload, with short steps for filming in the Camera app. Choose view, club and handedness.
2. **Check:** pass or fail on frame rate, light, framing and level, with one clear fix for each.
3. **Analyze:** progress by stage. Show the skeleton video early while club and ball finish.
4. **Results:** video on top, four large numbers under it, then the full data.
5. **Details:** graphs of club speed and body angles, linked to the video position.

**For outdoor use**

- High contrast, very large numbers and a light theme by default. Dark screens wash out in sun.
- Show one or two graphics at first. Everything else is a switch.
- Say why a number is missing, right where it would be.

**For the native app later:** a hands-free loop of ready, swing detected, clip saved, result spoken, reset. Holding still at address for 1.5 seconds arms it. Only read out values labelled measured or calculated, never experimental.

### UI toolkit

| Repo | Job | License |
|---|---|---|
| `shadcn-ui/ui` | Buttons, sheets, sliders, tabs, dialogs and charts. Code is copied into our project, so we can restyle all of it. | MIT |
| `pbakaus/impeccable` | Skill for Claude Code that critiques, audits and polishes the screens | Apache 2.0 |

These two only (confirmed by owner). Do not add other UI libraries or design skills without asking.

- **Not installed yet.** Add both at the start of phase 1, when the first screens are built. Phase 0 needs only a plain page.
- Follow each repo's current install guide, since commands change.
- Use React, TypeScript, Vite and Tailwind, which shadcn/ui is built for.
- Use shadcn/ui charts for the graphs. If they lag with a full 240 fps swing, plot fewer points and keep the full data in the file.
- Build the video stage ourselves on a canvas. Neither tool provides one.
- Run Impeccable's review at the end of each phase that changes a screen, and again in phase 5.

---

## 14. Review of the outside developer notes

How each suggestion was handled.

| Suggestion | Decision |
|---|---|
| Lock a fast shutter, 1/1000 to 1/2000 s | **Adopt in the native app.** Prefer 1/2000 or faster. A website can't control it. |
| Correct for rolling shutter | **Adopt.** Worth about 2% of ball speed. |
| Complete frames for smooth scrubbing | **Adopt** |
| 2D-to-3D body tracking | **Adopt.** MediaPipe already supplies 3D. Label as an estimate. |
| Homography for camera angle | **Adopt with limits.** Valid only for points on the ground. |
| Trained network to find checkpoints | **Later.** Rules first. The main public dataset's code is non-commercial. |
| Eight checkpoints | **Adopt.** The notes named five. All eight are in stage 4. |
| Smaller models on the device, "zero latency" | **Adopt the smaller models.** Latency is never zero, so there is a 30-second budget. |
| Detect impact by sound | **Adopt as one of three signals,** corrected for the speed of sound. It is not exact by itself. |
| Small search zone and Kalman filter | **Adopt** |
| Speed from the first 3 to 5 frames plus physics | **Adopt,** using every visible frame and the 3D fit. |
| Realistic tracer from the physics model | **Adopt,** always dashed so it isn't mistaken for tracking. |
| Hands-free loop and spoken results | **Adopt in the native app** |
| Spoken club path ("2 degrees in-to-out") | **Not until proven.** One phone may not measure it that finely. |
| Hide the skeleton, show a ghost | **Adopt** |

---

## 15. Decisions

| # | Question | Answer |
|---|---|---|
| 1 | Outputs in section 2 | Confirmed |
| 2 | First camera view | Face on (default, not yet discussed) |
| 3 | Personal or paid | Personal |
| 4 | Test phones | iPhone 16e and iPhone 16 |
| 5 | Repos to fork | `swingtrack`, `swingtrace` and `GolfMisa` |
| 6 | Permission to use `GolfMisa` | Granted, as reported by the owner. Save a copy of the message. |
| 7 | UI tools | shadcn/ui and Impeccable only. Install in phase 1. |
| 8 | Test clip with real data | Owner to upload. Runs as phase 0A. |
| 9 | Clubface edge | Clubhead path in v1. Face edge is experimental in v2. |
| 10 | Ball tracker | GolfMisa for both views, after the synthetic test in 4.4 |
| 11 | Recording | In the iPhone Camera app, then upload. No recording on the site. |
| 12 | GolfPose dataset | Open. Owner to decide whether to email the authors. Needed only for v2. |
| 13 | More real shots after that | Open. Accuracy stays "not verified" until about 50 shots are checked. |

---

## 16. Prompt for Claude Code

> Read this whole spec before writing code. Do phase 0 only, then stop for my review.
>
> Phase 0A: fork `swingtrack`, `swingtrace` and `GolfMisa` as described in 4.4. Run my test clip through club tracking, ball tracking and the math in section 7. Follow the test plan in section 10. Save your results before opening `truth.json`, then report every number against the real value. Check GolfMisa on the real clip first, since it has only been tested on synthetic face-on shots.
>
> Phase 0B: build a minimal page that opens an iPhone slow-motion file in Safari, reads each frame's real timestamp, and reports the true frame rate, decode speed, peak memory and MediaPipe speed per frame. Test a clip picked from Photos and one picked from Files. I will run it on my phones.
>
> Do not install shadcn/ui or Impeccable until phase 1. Do not add other UI tools without asking. Do not copy code from the "reference only" repos, including `pure-motion` and `swingpulse`. Keep all license files and credits.
>
> Keep `/engine` free of screen code. Write tests first for all math, starting with the flight model values in 7.4 and synthetic ball paths for 7.2. Never show a calculated value as measured. If something in this spec proves wrong on real footage, stop and tell me instead of working around it.

---

## 17. Problems found in review, and how each was solved

| # | Problem | Solution | Where |
|---|---|---|---|
| 1 | The repos' authors recommend or test filming from behind, but our main view is face on | GolfMisa's tracker worked on synthetic face-on shots. Add our own 3D speed fit. | 4.4, stage 6, 7.2 |
| 2 | No repo to fork finds the clubface edge | Clubhead path in v1, face edge in v2 with help from GolfPose | 2.2, stage 5 |
| 3 | The smash factor check flagged good drives | A limit for each club, widened by the measurement error | Stage 9 |
| 4 | Smash factor was labelled measured | Now calculated. Ball speed and launch list their assumption. | 2.3 |
| 5 | Safari's live camera is probably too slow | Film in the Camera app and upload | 5.3 |
| 6 | Focal length was unknown | A rough value is enough | 7.2 |
| 7 | 30 seconds is tight | Quick scan, then a full pass on the swing only | Section 6, time budget |
| 8 | Spin varies more than assumed | ±25% instead of ±15%, and wider carry ranges | 7.4, 7.5 |

**Still unproven:** every tracker on real footage, whether uploads keep 240 fps, and speed on the phones. Phase 0 answers all three.

---

## Sources

- **[S1]** Tour and amateur averages: [Golf Swing Speed Chart](https://topshelfgolf.com/blogs/golf/golf-swing-speed-chart), citing TrackMan's May 2024 update. Height and landing data: [TrackMan PGA averages, 2019 sheet](https://teeituprva.com/wp-content/uploads/2019/03/PGA-AVERAGES-INTERACTIVE.pdf)
- **[S2]** Tempo: [MyGolfSpy, "The Ideal Tempo Is 3 to 1"](https://mygolfspy.com/news-opinion/the-ideal-tempo-is-3-to-1-myth-or-fact-heres-what-tour-players-do/)
- **[S3]** X-factor: [Stanford Medicine, 2011](https://med.stanford.edu/news/all-news/2011/07/study-of-golf-swings-pinpoints-biomechanical-differences-between-pros-and-amateurs.html)
- **[S4]** Clubhead tracking in normal video: [arXiv 2611.11515](https://arxiv.org/html/2611.11515)
- **[S5]** Slo-mo support: [iPhone 16e](https://support.apple.com/en-us/122208), [iPhone 16](https://www.apple.com/iphone-16/specs/)
- **[S6]** Safari camera frame rate, from bug reports and not an official limit: [WebKit bug 272393](https://bugs.webkit.org/show_bug.cgi?id=272393)
- **[S7]** Shot data: [CaddieSet](https://github.com/damilab/CaddieSet), CVPR Workshops 2025
- Club points: [GolfPose, ICPR 2024](https://github.com/MingHanLee/GolfPose)
- Also reviewed: [pure-motion](https://github.com/cyrusnip426/pure-motion), [swingpulse](https://github.com/Hokchris/swingpulse)
- GolfPose: Jiang et al., IEEE ICMEW 2022, DOI 10.1109/ICMEW56448.2022.9859415 (copy in the repo)
- Checkpoints: [GolfDB](https://github.com/wmcnally/golfdb)
- Video in the browser: [Mediabunny](https://mediabunny.dev/), [Safari 26 features](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)
- Club models: [swingtrack](https://github.com/m0ntydad0n/swingtrack), [swingtrace](https://github.com/nishsm/swingtrace)
- Ball tracer: [GolfMisa](https://github.com/weitaichen/GolfMisa)
- UI: [shadcn/ui](https://github.com/shadcn-ui/ui), [Impeccable](https://github.com/pbakaus/impeccable)
- Hosting limits: [Cloudflare Pages](https://developers.cloudflare.com/pages/platform/limits/)
- Blur, field of view, error and carry figures marked simulated were calculated for this spec, assuming a phone main camera with a 69° horizontal view. They have not been tested on real footage.
