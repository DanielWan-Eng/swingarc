# SwingArc

Open it: https://danielwan-eng.github.io/swingarc/

Film a golf swing on your phone. Get the same video back in slow motion, with the club path and the ball flight drawn on it, and the numbers read from the pictures.

Everything runs in the browser. Your video is never uploaded.

## What it measures

| Number | How it is found |
|---|---|
| Ball speed, launch angle | Measured: the ball's place in each picture after the hit, scaled by the width of the resting ball |
| Clubhead speed | Measured: the clubhead is followed by itself and placed at its own distance from the phone |
| Carry, height, flight time | Calculated from the measured launch with a flight model checked against real TrackMan shots |
| Spin | Estimated, unless you type in a known value |
| Tempo, body angles | Read from body tracking |

Every number comes with a range and is marked **Measured**, **Calculated** or **Estimated**. When the video cannot show something, the app says why and gives no number. In the video, a solid line was tracked and a dashed line was calculated.

## How to film

- Face the golfer from the side, phone sideways on a stand, about 3 to 5 metres away
- Slow motion, 240 frames a second
- Good light, with the ball and the whole swing in the picture

Speed is not given for shots filmed from behind the golfer: the ball flies away from the phone, so its speed cannot be read well enough.

## Run it on your computer

```
npm install
npm run dev
```

`npm run phone` also opens it to a phone on the same Wi-Fi. `npm test` runs every test, and `npm run build` makes the site in `dist`.

A few tests use pictures from private videos. Those files are not in this copy, so those tests skip themselves.

## Where things are

- `engine/`: all measuring, with no screen code
- `render/`: draws the path, the tracer and the numbers onto the video
- `web/`: the site
- `tests/`: made-up shots with known answers, and real launch monitor data

Other people's work used here is listed in [THIRD_PARTY.md](THIRD_PARTY.md).
