# Third-party code

`mp3.wasm` is the MP3 encoder: [LAME](https://lame.sourceforge.io/) 3.100, unchanged, with
the few lines of `lame/encoder.c` that `js/encode-worker.js` calls. LAME is licensed under
the GNU Library General Public License (LGPL), see `lame/COPYING`.

Build it from source with `lame/build.sh`, which downloads LAME and checks it. With the
Emscripten of Ubuntu 24.04 the result is the same file, byte for byte; the action
`mp3.yml` checks that whenever something here changes. You may replace `mp3.wasm` with your
own build; it is loaded as a separate file.
