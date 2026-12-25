/* Turns samples into MP3 with LAME (WebAssembly, see vendor/lame). Loaded only when saving an MP3. */
'use strict';

const RATES = [48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
let lame = null;

async function load() {
  const module = await WebAssembly.compile(await (await fetch('../vendor/mp3.wasm')).arrayBuffer()), imports = {};
  // The compiler leaves a few system calls open, for messages that LAME never prints here.
  WebAssembly.Module.imports(module).forEach((i) => { (imports[i.module] = imports[i.module] || {})[i.name] = () => 0; });
  const e = (await WebAssembly.instantiate(module, imports)).exports;
  e._initialize();
  return e;
}

// A copy of the bytes that LAME has just made. Its memory can move, so look it up every time.
function made(n) {
  if (n < 0) throw new Error('LAME ' + n);
  return new Uint8Array(lame.memory.buffer, lame.output_at(), n).slice();
}

function encode(x) {
  const parts = [], step = lame.input_size();
  for (let i = 0; i < x.length; i += step) {
    const piece = x.subarray(i, i + step);
    new Float32Array(lame.memory.buffer, lame.input_at(), step).set(piece);
    parts.push(made(lame.encode(piece.length)));
  }
  return parts;
}

self.onmessage = async function (e) {
  const m = e.data;
  try {
    if (m.type === 'start') {
      lame = await load();
      const out = RATES.indexOf(m.rate) >= 0 ? m.rate : 48000;
      // The lower MPEG rates stop at 160 kbit/s, and 8 to 12 kHz at 64.
      made(lame.start(m.rate, out, Math.min(m.bitrate, out >= 32000 ? 320 : out >= 16000 ? 160 : 64)));
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'pcm') {
      self.postMessage({ type: 'data', parts: encode(m.samples) });
    } else if (m.type === 'end') {
      self.postMessage({ type: 'done', parts: [made(lame.finish())] });
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
