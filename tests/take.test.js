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

test('chords and long notes go along with a bookmark, and with what is forgotten', () => {
  const take = new Take(1000), config = { rate: 1000, hop: 20, fftSize: 64, decimations: 0, window: 'hann' };
  take.addSamples(new Float32Array(20000));
  take.begin(1, 0, config);
  const count = 1000, bins = take.segs[0].layout.bins;
  take.addRows({ seg: 1, count: count, rows: new Uint8Array(count * bins), peaks: [], marks: [5, 73.4, -50, 2, 1, 1, 1, 19, 6, 220, -40, 1, 4, 1, 1, 4.5],
    song: [{ kind: 'chord', t: 2, value: 'Am' }, { kind: 'chord', t: 9, value: 'F' }, { kind: 'tempo', t: 5, value: 120 }] });
  assert.equal(take.songAt('chord', 1), 0);
  assert.equal(take.songAt('chord', 8), 'Am');
  assert.equal(take.songAt('tempo', 19), 120);
  const s = take.section(8, 12);
  assert.deepEqual(s.song.map((x) => [x.kind, x.t, x.value]), [['chord', 0, 'Am'], ['tempo', 0, 120], ['chord', 1, 'F']]);
  assert.deepEqual(s.marks.map((m) => [m.f, m.from, m.t, m.long]), [[73.4, -7, 4, true]]);
  take.forgetBefore(10);
  assert.equal(take.songAt('chord', 10), 'F');
  assert.equal(take.song.length, 2);
  assert.equal(take.marks.length, 1);
  // Listening again from here: nothing is known until it has been heard.
  take.begin(2, 20, config);
  assert.equal(take.songAt('chord', 20), 0);
  assert.equal(take.songAt('tempo', 20), 0);
});
