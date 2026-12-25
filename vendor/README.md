# Third-party code

`WasmMediaEncoder.min.js` and `mp3.wasm` come unchanged from
[wasm-media-encoders 0.7.0](https://www.npmjs.com/package/wasm-media-encoders)
by arseneyr, under the MIT licence (see `LICENSE-wasm-media-encoders.txt`).

`mp3.wasm` contains [LAME](https://lame.sourceforge.io/), which is licensed under
the GNU Library General Public License (LGPL). Its source is available from the LAME
site, and the build scripts from the
[wasm-media-encoders repository](https://github.com/arseneyr/wasm-media-encoders).
You may replace `mp3.wasm` with your own build; it is loaded as a separate file.
