# Klankbeeld

**See the sound around you. Open it here: https://grimelda.github.io/klankbeeld/**

Klankbeeld (Dutch for "sound image") is a spectrogram, tuner and recorder for your laptop or
phone. It runs in the browser: nothing to install, no account.

![Music in Klankbeeld: the response graph on the left, the waterfall with notes, chords and tempo on the right](.github/klankbeeld.jpg)

## What you can do

- **Watch sound** roll by as a waterfall of colour, with a sharp graph of this very moment beside it.
- **Read** the exact frequency, note and level of anything you point at.
- **Follow music**: notes, chords and tempo are named as they sound.
- **Tune** one string on the dial, or several at once.
- **Find hums and resonances**, with the gain and Q to dial in on an equalizer.
- **Look back** through the last 10 minutes, bookmark a moment and compare it with another.
- **Record** to MP3, with the waterfall as its cover, or to WAV with a picture.
- **Make it yours** with fourteen colour palettes, in English or Dutch.

## No AI listening along

Notes, chords and tempo are recognised by small, lightweight algorithms that run in your browser.
There is no AI model behind it, and your sound is never uploaded: it stays on your device.
[How the recognition works](https://github.com/grimelda/klankbeeld/wiki/How-it-recognises-sound)

It will not always be right. Chords and tempo are new, and dense music can still confuse them.

## Get it

- **Laptop or phone**: open [the page](https://grimelda.github.io/klankbeeld/) in a current Chrome,
  Edge, Firefox or Safari, and allow the microphone. After the first visit it also works offline.
- **iPhone and iPad**: in Safari, choose Share, then Add to Home Screen.
- **Android 10 and later**: open the `.apk` file of the
  [latest release](https://github.com/grimelda/klankbeeld/releases/latest) on your phone.

## More

- [The wiki](https://github.com/grimelda/klankbeeld/wiki) explains every feature, and all
  [touches and keys](https://github.com/grimelda/klankbeeld/wiki/Touch-and-keys).
- Ideas and problems are welcome under [Issues](https://github.com/grimelda/klankbeeld/issues).
- Enjoying it? [Buy us a coffee](https://ko-fi.com/sillysystems).
- Developers: `npm start` runs it, `npm test` tests it. The file map and the rest are in
  [For developers](https://github.com/grimelda/klankbeeld/wiki/For-developers).

## Licence and credits

Free software under the [GNU General Public License, version 3](LICENSE), without warranty.
The MP3 encoder, LAME, has [its own licence](vendor/README.md), the LGPL.

Created by [grimelda](https://github.com/grimelda), who came up with Klankbeeld and directs its
design. The code is written with [Claude Code](https://claude.com/claude-code).
