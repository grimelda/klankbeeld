# Klankbeeld

Watch sound fall like water. Klankbeeld (Dutch for "sound image") is a light
spectrogram, tuner and recorder that runs in the browser of a laptop or phone.
Everything stays on your device.

## What it does

- **Waterfall** with eleven colour palettes, and a response graph you can fold away.
- **Notes**: peaks are circled and flow along; held tones become notes with cents and
  harmonics, and a tuner shows the strongest one.
- **Look back** through the last 10 minutes, select a stretch, bookmark it, or pin it as
  a strip to compare its tone with other sounds.
- **Record** to MP3 with the waterfall as album art, or to WAV with a PNG or JPG. Open
  such a file in Klankbeeld and it is a living waterfall again, bookmarks included.
- **Sound route**: which microphone, at what rate, and whether something filters it.

## Touch and keys

| Do this | To |
| --- | --- |
| Tap an axis or the legend | Step through its options |
| Hold an axis or the legend | Read what the setting means |
| Pinch, or drag sideways | Zoom and move along frequency (double-tap resets) |
| Drag the waterfall up or down | Move through time |
| Hold, then drag on the waterfall | Select a section |
| Tap a peak or an empty spot | Read its note, cents, frequency and level |
| Drag the graph up or down | Shift the level range |
| Space, R, G, H, C, L, M | Freeze, record, graph, only the waterfall, colours, library, settings |

## Run it

It is a plain web page without a build step. Serve the folder over `https` or
`localhost`, because browsers only give the microphone to secure pages:

```
npm start      # http://localhost:8080
npm test       # checks pitch, levels and note detection on known sounds (Node 22)
```

On GitHub: Settings, Pages, "Deploy from a branch", `main`, `/ (root)`.

Meant for current Chrome, Edge, Firefox and Safari, and for Safari from iOS 13.

## How it is put together

| File | Job |
| --- | --- |
| `js/dsp.js` | All analysis. Knows nothing of the browser, so apps can reuse it |
| `js/analysis-worker.js` | Runs the analysis away from the screen |
| `js/audio.js` | Microphone, playback, filter check. The part a phone app replaces |
| `js/take.js` | A stretch of sound with its analysed rows and marks |
| `js/render.js`, `js/palettes.js` | Rows to pixels and curves; colours |
| `js/stage.js` | The main picture and its gestures |
| `js/files.js`, `js/encode-worker.js` | WAV, MP3, album art and file names |
| `js/settings.js` | Every setting with its explanation |
| `js/main.js`, `js/ui.js` | Buttons, sheets and everything in between |

The analysis runs several small FFTs, each at half the sampling rate of the one before,
so the bass is sharp and the treble is quick. Levels are relative to full scale, not
calibrated sound pressure.

MP3 encoding uses LAME; see `vendor/README.md`.

## Credits

Created by [grimelda](https://github.com/grimelda), who came up with Klankbeeld and
directs its design. The code is written with [Claude Code](https://claude.com/claude-code).
