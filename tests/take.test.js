import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.self = globalThis;
await import('../js/dsp.js');
const { Take } = await import('../js/take.js');

test('sound of an earlier microphone stays, also at another rate, with a silent break between', () => {
  const take = new Take(48000), tone = (rate, f, n) => Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(2 * Math.PI * f * i / rate));
  take.addSamples(tone(48000, 1000, 96000));
  assert.equal(take.goOn(44100, 'Boya'), Math.round(2.3 * 44100) / 44100);
  take.addSamples(tone(44100, 500, 44100));
  const x = take.copyInt16(0, take.length);
  assert.equal(x.length, take.length);
  for (let i = 400; i < 80000; i += 97) assert.ok(Math.abs(x[i] / 32767 - 0.5 * Math.sin(2 * Math.PI * 1000 * i / 44100)) < 0.004, 'sample ' + i);
  for (let i = Math.ceil(2 * 44100); i < 2.3 * 44100 - 1; i += 50) assert.equal(x[i], 0);
  assert.ok(Math.abs(x[take.eraStart + 1000] / 32767 - 0.5 * Math.sin(2 * Math.PI * 500 * 1000 / 44100)) < 0.001);
  take.addSamples(new Float32Array(44100 * 20));
  take.begin(1, 0, { rate: 48000, hop: 960, fftSize: 2048, decimations: 2, window: 'hann' });
  take.forgetBefore(10);
  assert.equal(take.eras.length, 0);
  assert.equal(take.breaks.length, 0);
});
