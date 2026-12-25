/* Turns samples into MP3 with LAME (WebAssembly). Loaded only when saving an MP3. */
'use strict';
importScripts('../vendor/WasmMediaEncoder.min.js');

const RATES = [48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000];
let encoder = null;

self.onmessage = async function (e) {
  const m = e.data;
  try {
    if (m.type === 'start') {
      const wasm = await (await fetch('../vendor/mp3.wasm')).arrayBuffer();
      encoder = await WasmMediaEncoder.createEncoder('audio/mpeg', wasm);
      const out = RATES.indexOf(m.rate) >= 0 ? m.rate : 48000;
      // The lower MPEG rates stop at 160 kbit/s, and 8 to 12 kHz at 64.
      encoder.configure({ channels: 1, sampleRate: m.rate, outputSampleRate: out, bitrate: Math.min(m.bitrate, out >= 32000 ? 320 : out >= 16000 ? 160 : 64) });
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'pcm') {
      const x = m.samples, parts = [];
      for (let i = 0; i < x.length; i += 16384) parts.push(encoder.encode([x.subarray(i, i + 16384)]).slice());
      self.postMessage({ type: 'data', parts: parts });
    } else if (m.type === 'end') {
      self.postMessage({ type: 'done', parts: [encoder.finalize().slice()] });
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
