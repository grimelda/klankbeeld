# Klankbeeld

**Open it here: https://grimelda.github.io/klankbeeld/**

Watch sound fall like water. Klankbeeld (Dutch for "sound image") is a light
spectrogram, tuner and recorder that runs in the browser of a laptop or phone.
Everything stays on your device.

## What it does

- **Waterfall** in fourteen colour palettes, from Plasma, Viridis and Synesthesia, where the
  colour follows the pitch and loudness runs from black to white, to Ink on paper. Drawn sharp, on a log-like colour curve that clips nothing and never jumps.
- **On a wide screen** new sound comes in at the left and rolls away to the right, with the
  high notes on top. Held upright, it falls down. Saved pictures read left to right.
- **Response graph** that shows the bare, instant sound, where a note is a needle. Fainter
  lines hold the loudest level of the last seconds up to 10 minutes, each with its own switch.
  Averaging lays a calm line on top; the raw sound stays visible.
- **Frequency first**: each tone on the graph shows its hertz, and its note too if you switch
  that on. Point anywhere for the exact frequency, note, cents and level. The axis goes from
  1 Hz to 30 kHz, as far as the microphone reaches.
- **Steady tones**: hums, fans and transformers, however faint, are found in the quiet moments
  and named along the far edge of the waterfall, with the three to eight clearest broad
  peaks (∧) and troughs (∨), each at its place on the curve. Hold the button in the corner for a list with the Q and gain of each:
  they are the bands of a parametric equalizer, so you can dial them in.
- **Notes** are named for the pitch they settle on, beside the later part of the note, so a
  bend into a note counts as the note it became. The cents are raised beside it, in amber
  with a + for sharp and in blue with a − for flat. Whistling is followed too. Hold one
  clear note and a small button offers the tuner.
- **Drones and bass** in busy music are heard as well. A note that goes on keeps its name at the
  front of the waterfall for as long as it sounds.
- **Chords** are named along the time axis where they begin, and the **tempo** stands at the
  front once there is a steady beat. When it is not sure, it shows nothing. Both are a first try:
  dense music still goes wrong at times. Each has a switch in the settings.
- **Tuner** in a popup over the end of the waterfall; drag it anywhere, and resize it at its
  edges. A double click on the small grip puts it back. The dial shows one
  note, with a scope of the sound itself behind it. The scope zooms in on one wave of the note
  and draws it where the needle points: in the middle when it is in tune. It runs the way the
  waterfall does, and so the dial lies on its side on a wide screen. *Twelve notes* is a
  waterfall of all sound with the octaves on top of each other, on a strip for each note, drawn
  as it was measured but a little darker, so that every note it hears stands out, thin and in the same
  colours. Each note gets its cents, so several strings can be tuned at once. Point at a strip, or tap it, for more contrast. The tuner button goes from the dial to the twelve
  notes to off; A4 is set at the bottom left. It opens again the way you left it.
- **Only the waterfall**: the eye hides the rest. A tuner that is on stays, and a few
  buttons show for a moment when you move the mouse or tap.
- **The screen stays on** while it listens or plays; a switch in the settings turns that off.
- **Input gain**: fixed, per microphone and browser, because one browser hands over the same
  microphone much softer than another. The line at the top shows it.
- **English and Dutch**, under Settings.
- **Look back** through the last 10 minutes while it keeps rolling; only Freeze stops it, and a
  button brings you back to live. Press and hold the waterfall to start a
  bookmark, and again to end it. It gets a number and a name, which you can type over, and
  rolls along with the picture, with buttons to play, pin, save or remove it. All of them are
  in the library, with their picture. Pinned pieces stack on the far side, up to five. Each
  can show its line on the graph, or make the graph show the difference with it.
- **Test sounds**: pink, brown and white noise and rain, behind the speaker button.
- **Record** and watch it fill in, name it meanwhile, hear it back with a cursor over its picture, and save it to MP3 with the waterfall as album art, or to WAV with a PNG or JPG. Open
  such a file in Klankbeeld and it is a living waterfall again, bookmarks included.
- **Settings** of one line each, which you can copy or save as a file, and load again.
- **Switch microphone** and what you heard stays, with a line where the new one starts.
- **Coming back** from another app, the microphone is checked, and opened again when it went silent.
- **Sound route**: which microphone, at what rate, and whether something filters it.

## On Android

- **Klankbeeld**: the APK is under [Releases](https://github.com/grimelda/klankbeeld/releases/latest).
- **Soundfall** is the same app for Google Play, under its international name.

Both are built from this repository: see [android](android/README.md).

## On iPhone and iPad

Open the page in Safari, then Share, Add to Home Screen. An app is being prepared: see [ios](ios/README.md).

## Touch and keys

| Do this | To |
| --- | --- |
| Point, or touch with one finger | Read the exact frequency, note and level |
| Drag the picture (mouse) or use two fingers | Move and zoom (double-tap resets) |
| Drag the frequency axis | Along to move, its ends to stretch, across to zoom (double-tap resets) |
| Drag the level axis | Middle to move, ends to stretch (double-tap resets) |
| Drag the time axis | Stretch time |
| Scroll, or drag the waterfall with one finger | Look back in time while it keeps rolling |
| Press and hold the waterfall | Start a bookmark, or end the one that runs |
| Press and hold, then drag along time | Bookmark that stretch; drag its edges to change it |
| Press and hold the graph | Set the averaging |
| Point at the name of a setting, or tap it | Read what it does |
| Tap the name of a bookmark | Rename it |
| Space, R, G, H, C, L, M, T | Freeze, record, graph, only the waterfall, colours, library, settings, test sounds |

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
| `js/sounds.js` | Makes the test sounds |
| `js/take.js` | A stretch of sound with its analysed rows and marks |
| `js/render.js`, `js/palettes.js` | Rows to pixels and curves; colours |
| `js/features.js` | Finds steady tones, broad peaks and troughs |
| `js/i18n.js` | The Dutch texts |
| `js/edition.js` | Klankbeeld or Soundfall, and the Pro look |
| `js/stage.js` | The main picture and its gestures |
| `js/music.js` | Lasting notes, chords and tempo in busy music. Knows nothing of the browser either |
| `js/tuner.js`, `js/chroma.js`, `js/scope.js` | The tuner, how it hears several notes at once, and its scope |
| `js/files.js`, `js/encode-worker.js` | WAV, MP3, album art and file names |
| `js/settings.js` | Every setting with its explanation |
| `js/main.js`, `js/ui.js` | Buttons, sheets and everything in between |

The analysis runs several small FFTs, each at half the sampling rate of the one before,
so the bass is sharp and the treble is quick. Levels are relative to full scale, not
calibrated sound pressure.

MP3 encoding uses LAME, built from source; see `vendor/README.md`.

## Licence

Copyright (C) 2026 grimelda. Klankbeeld and Soundfall are free software under the
[GNU General Public License, version 3](LICENSE): use, study, change and share them, and
keep what you make from them open under the same licence. There is no warranty. LAME, in
`vendor/`, has its own licence, the LGPL.

## Credits

Created by [grimelda](https://github.com/grimelda), who came up with Klankbeeld and
directs its design. The code is written with [Claude Code](https://claude.com/claude-code).
