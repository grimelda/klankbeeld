import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.self = globalThis;
const { Chroma, findNotes, NoteKeeper } = await import('../js/chroma.js');

const RATE = 48000;
const pitch = (midi, cents) => 440 * Math.pow(2, (midi - 69 + (cents || 0) / 100) / 12);
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };

// Plucked strings: overtones that fall off and stretch a little.
function strings(notes, seconds) {
  const x = new Float32Array(Math.round(RATE * (seconds || 1.2)));
  notes.forEach(([midi, cents, loud], s) => {
    const f = pitch(midi, cents);
    for (let n = 1; n <= 10; n++) {
      const g = f * n * Math.sqrt(1 + 0.00006 * n * n), a = 0.06 * (loud || 1) * Math.pow(n, -1.1) * (n === 1 && midi < 45 ? 0.4 : 1);
      if (g < 9000) for (let i = 0; i < x.length; i++) x[i] += a * Math.exp(-i / RATE * (0.6 + 0.25 * n)) * Math.sin(2 * Math.PI * g * i / RATE + n * 1.7 + s);
    }
  });
  for (let i = 0; i < x.length; i++) x[i] += 0.0004 * noise();
  return x;
}
function hear(x, rate) {
  const c = new Chroma(rate || RATE), k = new NoteKeeper(), read = (from, n) => { const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = x[from + i] || 0; return out; };
  for (let t = 0.1; t < x.length / (rate || RATE); t += 0.04) { c.hear(read, Math.round(t * (rate || RATE))); k.update(t, findNotes(c.partials()), 440); }
  return k.lanes(x.length / (rate || RATE)).filter((o) => o && o.now).sort((a, b) => a.midi - b.midi);
}

test('each string of a guitar reads within two cents', () => {
  for (const [midi, cents] of [[40, -12], [45, 7], [50, 0], [55, 23], [59, -31], [64, 4], [28, 9], [76, -8]]) {
    const got = hear(strings([[midi, cents]]));
    assert.equal(got.length, 1, 'one note for ' + midi + ', not ' + got.map((o) => o.midi));
    assert.equal(got[0].midi, midi);
    assert.ok(Math.abs(got[0].cents - cents) < 2, midi + ': ' + got[0].cents.toFixed(1) + ' for ' + cents);
  }
});

test('the notes of a chord are found together, each with its own cents', () => {
  for (const chord of [[[48, 0], [52, 14], [55, -9]], [[45, -18], [52, 6], [57, 0], [60, 11], [64, -5]], [[50, 8], [57, -8], [62, 0], [66, 20]], [[60, 0], [61, 0]], [[69, 12], [73, -12], [76, 0]]]) {
    const got = hear(strings(chord)), lanes = new Set(chord.map((n) => n[0] % 12));
    for (const [midi, cents] of chord) {
      const o = got.find((g) => g.midi % 12 === midi % 12);
      assert.ok(o, midi + ' is missing from ' + got.map((g) => g.midi));
      if (o.midi === midi) assert.ok(Math.abs(o.cents - cents) < 4, midi + ': ' + o.cents.toFixed(1) + ' for ' + cents);
    }
    assert.deepEqual(got.filter((g) => !lanes.has(g.midi % 12)).map((g) => g.midi), [], 'notes that are not there');
  }
});

test('noise and silence have no notes, and other sampling rates work', () => {
  assert.equal(hear(Float32Array.from({ length: RATE * 2 }, () => 0.05 * noise())).length, 0);
  assert.equal(hear(new Float32Array(RATE)).length, 0);
  for (const rate of [16000, 22050, 44100, 96000]) {
    const got = hear(Float32Array.from({ length: rate * 1.2 }, (_, i) => 0.1 * Math.sin(2 * Math.PI * pitch(57, 15) * i / rate)), rate);
    assert.equal(got.length, 1);
    assert.ok(Math.abs(got[0].cents - 15) < 1, rate + ': ' + got[0].cents);
  }
});

test('a note that stops stays readable for a while, then goes', () => {
  const k = new NoteKeeper();
  for (let t = 0; t < 0.4; t += 0.04) k.update(t, [{ f: 442, db: -20 }], 440);
  assert.ok(k.lanes(0.4)[9].now);
  k.update(1.4, [], 440);
  assert.equal(k.lanes(1.4)[9].now, false);
  k.update(4.5, [], 440);
  assert.equal(k.lanes(4.5)[9], null);
});
