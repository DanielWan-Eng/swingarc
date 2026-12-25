# Accuracy target: what "better than commercial" can mean

Written 25 December 2026. Commercial figures come from the linked sources. **All of "our" limits below are calculated, not measured.** They say what the video could allow, not what the app does today.

## The short answer

| Number | Can phone video beat commercial units? | What it takes |
|---|---|---|
| Ball speed | Level with good portable units (about ±0.5%). Not without a length reference: ball width alone gives about ±2.6%. | Landscape 240 fps, and a stick of known length on the ball line |
| Launch angle | Yes against portable units, probably level with premium ones: ±0.6 degrees, or ±0.2 with the phone's tilt known to 0.1 degree | A true level or upright in view |
| Start direction | Likely, relative to the camera (±0.1 to 0.2 degrees). Relative to the target it is only as good as the aim line. | Phone behind the ball |
| Carry | Yes against portable units, in still air: about ±3 yd on a 252 yd drive, ±2 yd on a 170 yd 7-iron | Two phones, one behind at 4K60 following the ball for 2 seconds |
| Club speed | No. About ±5% normally, ±2.5% at best. Good units agree within about ±2%. | Two phones or a stick, plus a small bright mark on the head |
| Spin | No, with an ordinary ball. | A marked ball and a very short exposure, or the long view from behind for a rough figure |

"Uncomparable to commercial on every number" is not physically reachable from one phone. A fair goal is: **match portable launch monitors on ball speed, beat them on launch and carry in the best setup, and always show an honest range.** That last part would be a real advantage: we did not see a unit in the sources below that gives an error range with each shot.

## 1. What commercial units achieve

"Agree within" means 95% of shots, after removing any steady offset. Two units disagreeing includes the errors of both, so it is not the error of either one alone.

### Strongest evidence

| Test | Club speed | Ball speed | Launch | Spin | Carry |
|---|---|---|---|---|---|
| FlightScope Mevo+ against TrackMan 4, indoors, driver [1] | ±2.0 mph, offset 0.4 | ±1.6 mph, offset 1.5 | ±1.6 deg, offset 0.75 | ±1,000 rpm | ±13 yd |
| Same, 7-iron [1] | ±3.2 mph, offset 4.4 | ±1.1 mph, offset 3.0 | ±0.9 deg, offset 0.8 | ±3,000 rpm | ±10 yd |
| TrackMan against a 10,000 fps lab camera, ten drives (our own test file `tests/clips/quintic/truth.json`, read off the video) | not given | ±2.0%, offset +1.5% | ±1.8 deg, offset -0.6 | not given | not given |

The ± values for [1] are 1.96 times its published spread of differences. Its youth-golfer companion study also found speed, carry and smash good, but spin, launch and attack angle much less steady [2].

### Weaker evidence: reviews, shops, makers and second-hand tables

| Unit | Club speed | Ball speed | Launch | Spin | Carry |
|---|---|---|---|---|---|
| TrackMan 4 | shot-to-shot spread 0.8 mph on a robot [4] | see the lab row above | see the lab row above | maker claims 20 rpm [3]. Robot spread 175 rpm [5] | follows real flight outdoors. No independent figure found |
| TrackMan iO | no published tolerance found | same | same | same | same |
| Foresight GCQuad | robot spread 0.2 mph [4] | used as the reference | used as the reference | robot spread 82 rpm [5] | calculated from launch, not followed |
| SkyTrak+ | within 1 mph of GCQuad [6] | within 1 mph [6] | usually within 1 deg [6] | within a couple of hundred rpm [6] | average miss 3.5% of real carry, driver 9.9 yd [7] |
| Rapsodo MLM2PRO | up to 2 mph high [8] | 0.3% average indoors [9], within 1 mph [8] | almost always within 1 deg [8] | within 200 rpm with its marked ball [8] | 1.4% average against GCQuad indoors, 3.8% against real carry outdoors [9] |
| Garmin R10 | maker claims ±3 mph [10] | ±1 mph claimed [10] | ±1 deg claimed [10] | weak. No good figure found | average miss 4.6% of real carry, driver 6.5 yd [11] |
| Mevo Gen2 | not found | not found | not found | not found | average miss 1.3% of real carry [9] |

Caution: the robot test [5] is promoted by Foresight, and its spread includes real changes between hits. The club speed spreads [4] are repeated by a shop blog with no full report. An average miss is smaller than a 95% range: multiply by about 2.5 to compare it with our ± values.

### Phone-only apps

| App | Reported accuracy |
|---|---|
| ShotVision, 20 shots with a 7-iron against a Bushnell Launch Pro [12] | Ball speed within 3 to 6%, some shots 8 to 10 mph off. Club speed within 2 to 3 mph. Launch within 1 to 3 degrees. Carry within 8 to 12 yd. Spin is estimated. |
| GolfMonitor, open source [13] | Developer's own estimate: ball speed ±2 to 3 mph, carry ±10 to 15%. States that one camera cannot see spin. |
| Research method using ball blur and sound [14] | Launch 0.74 degrees average error over 41 swings, but judged against a Garmin R10, itself claimed only to ±1 degree |

No trustworthy independent test was found for GolfTrak, Golf Boy or LaunchLens. **Phone apps are the bar we should be able to beat first, once side-by-side tests confirm it.**

## 2. How our limits were calculated

The calculation (the Cramer-Rao bound) asks how small the error can be for any method that is right on average. It uses a blurred ball drawn into pixels, real perspective, line-by-line readout, gravity, drag and lift, and averages over different moments of impact within a frame. A separate fit on made-up noisy pictures matched the single-picture limit within sampling scatter.

Shot: driver, 160 mph, 11 degrees, 2,700 rpm, exposure 1/2000 s, 69 degree lens, phone 4 m from the ball face-on or 3.5 m behind it.

| Assumption | Hard floor | Reachable |
|---|---|---|
| Picture noise, out of 255 grey levels | 3 | 6 |
| Extra ball position error per frame | none | 0.25 px, the limit our own tracker test uses |
| Steady error in measured ball width | none | 0.2 px (assumed) |
| Phone tilt | known perfectly | known to 0.3 degrees |
| Lens | known perfectly | zoom to 1%, bending to 0.2% at the edge |
| Readout time | known | known to 0.2 ms |
| Drag, lift | 2% and 3% uncertain | the same |
| Spin before looking at the video | club average ±25% | the same |

The steady errors above are one standard deviation. Everything in the tables below is a 95% range.

**The hard floor is not a goal.** It assumes a perfect lens, a perfectly level phone and a plain background. The grass around the ball in our real test patch varies by about 30 grey levels, ten times the assumed noise, so clean background removal is essential.

## 3. Calculated limits for each setup

Each cell shows **reachable** first, then the hard floor in brackets. Frames means usable ball pictures.

| Setup | Frames | Ball speed | Launch, deg | Start direction, deg | Spin, rpm | Carry, yd |
|---|---|---|---|---|---|---|
| Landscape 1080p240, 4 m | 9 | ±2.7% (0.07) | ±0.6 (0.02) | ±0.5 (0.08) | ±1,200 (450) | ±15 (8) |
| Same, ball near the back edge | 13 | ±2.6% (0.06) | ±0.6 (0.01) | ±0.2 (0.04) | ±850 (330) | ±12 (8) |
| Same, plus a 0.2% length reference | 13 | **±0.5%** (0.06) | ±0.6 (0.01) | ±0.2 (0.04) | ±850 (330) | ±10 (8) |
| Upright 1080p240, readout known | 4 | ±2.9% (0.08) | ±0.7 (0.03) | ±1.3 (0.11) | ±1,300 (630) | ±17 (9) |
| 4K60, 4 m | 2 | ±2.9% (0.20) | ±0.8 (0.04) | ±2.1 (0.17) | ±1,200 (520) | ±14 (8) |
| Landscape 1080p120, 4 m | 4 | ±2.7% (0.08) | ±0.6 (0.02) | ±0.6 (0.10) | ±1,200 (500) | ±16 (8) |
| Behind, 1080p240, first 0.15 s | 36 | ±2.6% (0.08) | ±0.65 (0.01) | ±0.1 (0.00) | ±620 (320) | ±11 (8) |
| Behind, 1080p240, followed 2 s | about 200 | ±2.0% (0.05) | ±0.6 (0.00) | ±0.1 (0.00) | ±360 (250) | ±9 (2.5) |
| Behind, 4K60, followed 2 s | 127 | ±1.9% (0.03) | ±0.6 (0.00) | ±0.1 (0.00) | ±300 (240) | **±5** (2.2) |
| Two phones, both 1080p240, first 0.15 s | 9 + 36 | ±1.8% (0.04) | ±0.4 (0.01) | ±0.4 (0.03) | ±600 (320) | ±9 (7) |
| **Two phones: landscape 240 with length reference, plus 4K60 behind for 2 s** | 13 + 127 | **±0.5%** (0.02) | **±0.4** (0.00) | ±0.2 (0.01) | ±270 (150) | **±3** (1.5) |

With tilt known to 0.1 degree in the last setup, launch falls to about ±0.15 degrees.

How to read this:

- A prior guess of ±25% on spin is already ±1,320 rpm. A single face-on view therefore adds almost nothing to spin. **Show it as assumed, never measured.** The bracketed figures need lens knowledge we do not have.
- Spin from the flight path is the spin that explains the curve. A ball with unusual lift shifts it, and real balls may differ by more than the 3% assumed here.
- For the 7-iron (120 mph, 6,800 rpm), the best setup gives ±0.5%, ±0.4 degrees, ±850 rpm and ±2 yd carry. One face-on phone gives ±2.6%, ±0.6 degrees, ±3,100 rpm and ±12 yd.
- Carry is for still, normal air. A steady 1 m/s tailwind adds about 3.4 yd to this drive.
- The view from behind assumes the ball stays visible against clear sky. Cloud, trees or a net end it early.
- Start direction is measured from the camera's own axis. An aim stick error is added on top.

### Club speed, 113 mph driver

| Setup | Head found to 1.5 px | Head found to 0.5 px (marked head, sharp picture) |
|---|---|---|
| Landscape or upright 1080p240 | ±5.6% | ±3.7% |
| Landscape 1080p240 with length reference | ±4.9% | ±2.6% |
| Landscape 1080p120 | ±8.7% | not calculated |
| 4K60 | not usable: 2 or 3 frames, ±34% | not usable |
| Behind, 1080p240 | ±9.7% | ±4.6% |
| Two phones, with length reference | ±4.0% | **±2.4%** |

The noise-only floor is about ±0.1 to 0.2% at 120 fps or faster, but it cannot be reached: the head has no single agreed centre point. We allow 1% (one standard deviation) for that. Our clubhead points on the one real clip checked read 7 to 9% low, so today's gap is a steady error to find, not a limit of the video.

## 4. What costs the most

Driver, landscape 1080p240, 4 m, with the length reference, reachable case. One thing changed at a time.

| Change | Ball speed | Launch, deg |
|---|---|---|
| Starting case | ±0.6% | ±0.6 |
| No length reference, ball width wrong by 0.2 px (1 sd) | ±2.7% | ±0.6 |
| No length reference, ball width wrong by 0.5 px (1 sd) | ±6.5% | ±0.6 |
| Upright, readout time and direction both unknown | **±10.7%** | ±0.7 |
| Upright, direction known, time unknown | ±5.4% | ±0.7 |
| Landscape, readout time unknown | ±1.2% | ±0.6 |
| Phone tilt known only to 1 degree (1 sd) | ±1.0% | **±2.0** |
| Phone tilt known to 0.1 degree | ±0.6% | ±0.2 |
| Ball position error 1 px instead of 0.25 | ±1.3% | ±0.6 |
| Ball position error 2 px | ±2.4% | ±0.8 |
| Four times the picture noise | ±0.6% | ±0.6 |
| Phone at 6 m | ±0.5% | ±0.6 |
| 120 fps | ±0.7% | ±0.6 |

So the order of work is: **scale, readout, tilt, then tracking.** Picture noise is not the problem.

**Blur.** At 160 mph the ball moves 3.4 ball widths during 1/500 s, 0.8 during 1/2000 s and 0.2 during 1/8000 s. The real clip's streak of 4 to 5 ball widths implies about 1/480 to 1/640 s. In theory blur barely hurts speed, because the streak's middle is still well defined. In practice it makes the ball faint and hides any mark on it.

**Timestamps.** If a file rounds times to 1 ms, that alone adds about ±1.8% to ball speed over 9 frames. Check the file's time steps before trusting a speed.

**Readout time is not published for 1080p240.** One lab measured 5.3 ms for the iPhone 15 Pro main camera at 4K 25 fps [15]. At 240 fps it must be under 4.2 ms. We used 4 ms. Measure it once for each phone model.

## 5. Best target for each number

| Number | Best commercial evidence | Our hard floor | Best reachable | Setup that gets closest |
|---|---|---|---|---|
| Ball speed | about ±1% between good units | ±0.02% | ±0.5% | Landscape 240 fps, 4 to 6 m, stick on the ball line, ball near the back edge |
| Launch | about ±1 to 1.6 deg between units | under ±0.01 deg | ±0.15 to 0.4 deg | Two phones, tilt read from a true level or upright |
| Start direction | ±1 deg claimed by the R10 | under ±0.01 deg | ±0.1 deg plus aim error | Behind, with an aim stick |
| Club speed, driver | about ±2% between units | ±0.1% | ±2.4% | Two phones, stick, marked head |
| Spin, driver | robot spread 82 rpm (GCQuad) | ±150 rpm | ±270 rpm (flight path) | Two phones, ball followed 2 s at 4K60 |
| Carry, driver | average miss 1.3 to 4.6% of real carry, roughly ±3 to 11% at 95% | ±1.5 yd (0.6%) | ±3 yd (1.2%) | The same |

Commercial and calculated figures are not the same kind of evidence. Our column becomes a claim only after a side-by-side test.

**Spin from a marked ball.** This is the only route to commercial-class spin. With 9 frames and a mark placed to 1 px, simple arithmetic gives about ±85 rpm. It needs roughly 1/8000 s or faster, or the mark smears away. Frame rate also sets a ceiling: without a starting guess, 240 fps cannot tell spins above 7,200 rpm from lower ones, 120 fps stops at 3,600 and 60 fps at 1,800. Whether a phone will choose 1/8000 s in sunlight is unconfirmed.

## 6. What to do next

1. **Add a length reference.** Ask for an alignment stick of known length on the target line through the ball. It cuts speed error about five times. When there is none, keep the wide range.
2. **Recommend landscape.** For upright clips, keep the wide range until the readout time and direction are known.
3. **Get tilt from the scene.** A level, a hanging cord or a building edge. Otherwise launch cannot honestly be tighter than about ±2 degrees.
4. **Ask for the ball near the back edge of the frame.** It gives 13 frames instead of 9.
5. **Offer a "flight" clip from behind at 4K60.** It is the best single view for carry.
6. **Test before claiming.** Use at least 50 shots beside a TrackMan or GCQuad, with clubs, golfers and phones we did not tune on. Report the steady offset, the 95% range, and how often the true value fell inside our range.

## Sources and gaps

1. Mevo+ against TrackMan 4, indoors: https://pmc.ncbi.nlm.nih.gov/articles/PMC13227226/
2. Mevo+ against TrackMan 4, youth golfers (summary only): https://experts.mcmaster.ca/display/publication3384589
3. TrackMan's 20 rpm claim: https://www.nationalclubgolfer.com/reviews/reviews/tech-talk-how-does-trackman-work/
4. Robot club speed spreads, second-hand, seen only in a search summary: https://www.cubicalgolfer.com/trackman-vs-foresight-gcquad/
5. Robot spin test: https://www.tgigolf.com/news/gene-parente-independent-robot-test-which-is-the-most-accurate-launch-monitor/
6. SkyTrak+ against GCQuad: https://pluggedingolf.com/skytrak-launch-monitor-review/
7. SkyTrak+ against real carry, 60 shots: https://www.carlofet.com/blog/skytrak-plus-accuracy-test
8. MLM2PRO against GCQuad: https://pluggedingolf.com/rapsodo-mlm2pro-launch-monitor-review/
9. Second-hand table of MyGolfSpy and Carl's Place results: https://smashfactorlab.com/most-accurate-launch-monitor/
10. Garmin's R10 claims: https://thegolfnewsnet.com/ryan_ballengee/2021/08/24/garmin-enters-the-launch-monitor-market-with-the-approach-r10-123873/
11. R10 against real carry, 60 shots: https://www.carlofet.com/blog/garmin-r10-accuracy-test
12. ShotVision test: https://homegolfhero.com/reviews/shotvision-phone-launch-monitor-review/
13. GolfMonitor: https://github.com/aramkoukia/golf-monitor
14. Launch from blur and sound: https://scitepress.org/publishedPapers/2023/121632/pdf/index.html
15. iPhone 15 Pro readout: https://www.cined.com/camera-database/?camera=iPhone-15-Pro

**Could not be checked.** The main lab study of launch monitors (Leach and others, 2017) refused our reader, so its error table is not quoted. It tested older units, the TrackMan Pro IIIe and Foresight GC2+HMT, and found ball numbers more reliable than club numbers: https://jonroberts.info/?page_id=110. MyGolfSpy's own pages also refused, so its figures come from source 9. Web pages were read through a summarising tool, so check a figure at its source before publishing it.

**Not covered by the limits.** Two phones are assumed to share one clock after fitting impact, with their directions known relative to each other to 0.5 degrees. Gusts, a hidden ball, false detections and heavy video compression would all make real errors larger.
