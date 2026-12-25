import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const file = (f) => readFileSync(new URL('../' + f, import.meta.url));

// Runs the worker as the page does, and returns the bytes of the MP3.
async function mp3(rate, samples, bitrate) {
  const parts = [], self = {}, box = { self, WebAssembly, Uint8Array, Float32Array, Math, Error, String, Promise,
    fetch: async (u) => ({ arrayBuffer: async () => new Uint8Array(file(u.replace('../', ''))).buffer }) };
  self.postMessage = (m) => { assert.notEqual(m.type, 'error', m.message); if (m.parts) parts.push(...m.parts); };
  vm.runInNewContext(file('js/encode-worker.js').toString(), box);
  await self.onmessage({ data: { type: 'start', rate, bitrate } });
  await self.onmessage({ data: { type: 'pcm', samples } });
  await self.onmessage({ data: { type: 'end' } });
  return Buffer.concat(parts.map((p) => Buffer.from(p)));
}

test('an MP3 has the right length, bitrate and sampling rate, at every rate', async () => {
  const RATES = [44100, 48000, 32000], KBPS = { 1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
  for (const [rate, out, kbps] of [[48000, 48000, 192], [44100, 44100, 192], [96000, 48000, 192], [22050, 22050, 160], [16000, 16000, 160], [8000, 8000, 64]]) {
    const n = rate * 3, x = new Float32Array(n);
    for (let i = 0; i < n; i++) x[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / rate);
    const b = await mp3(rate, x, 192);
    let at = 0, frames = 0, samples = 0;
    while (at + 4 <= b.length) {
      assert.equal(b.readUInt16BE(at) & 0xffe6, 0xffe2, 'frame ' + frames + ' at ' + rate);
      const v = b[at + 1] >> 3 & 3, r = RATES[b[at + 2] >> 2 & 3] / (v === 3 ? 1 : v === 2 ? 2 : 4), k = KBPS[v === 3 ? 1 : 2][b[at + 2] >> 4], pad = b[at + 2] >> 1 & 1;
      assert.equal(r, out);
      assert.equal(k, kbps);
      at += Math.floor((v === 3 ? 144000 : 72000) * k / r) + pad;
      samples += v === 3 ? 1152 : 576;
      frames++;
    }
    assert.ok(Math.abs(samples / out - 3) < 0.2, rate + ': ' + samples / out + ' s');
  }
});
