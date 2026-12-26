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

test('the line follows one voice, also when it slides, and leaves chords and noise alone', () => {
  const read = (x) => (from, n) => { const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = x[from + i] || 0; return out; };
  let phase = 0;
  const sung = Float32Array.from({ length: RATE }, (_, i) => { phase += 2 * Math.PI * pitch(57 + 3 * i / RATE) / RATE; let v = 0; for (let n = 1; n < 9; n++) v += 0.05 / n * Math.sin(n * phase); return v; });
  const c = new Chroma(RATE);
  c.hear(read(sung), 0.8 * RATE);
  // It reads a little before the end, in the middle of a short look of the picture.
  const m = 69 + 12 * Math.log2(c.voice(0) / 440), due = 57 + 3 * (0.8 - 1024 / c.low);
  assert.ok(Math.abs(m - due) < 0.06, m.toFixed(2) + ' for ' + due.toFixed(2));
  for (const x of [strings([[48, 0], [52, 14], [55, -9]]), Float32Array.from({ length: RATE }, () => 0.05 * noise()), new Float32Array(RATE)]) { const d = new Chroma(RATE); d.hear(read(x), 0.8 * RATE); assert.equal(d.voice(0), 0); }
});

test('the picture of all sound puts a tone where it is, as a thin line, and leaves the noise in', () => {
  for (const [midi, cents] of [[45, 0], [57, 23], [69, -31], [88, 8]]) {
    const f = pitch(midi, cents), c = new Chroma(RATE);
    c.hear((from, n) => Float32Array.from({ length: n }, (_, i) => 0.1 * Math.sin(2 * Math.PI * f * (from + i) / RATE) + 0.0005 * noise()), RATE * 2);
    const all = c.fold(440), top = all.indexOf(Math.max(...all)), want = (midi % 12 + 0.5 + cents / 100) * 50 - 0.5;
    assert.ok(Math.abs(top - want) <= 1.5, midi + ': ' + top + ' for ' + want);
    assert.ok(Math.abs(all[top] + 20) < 4, 'its own level: ' + all[top]);
    assert.ok(all[top - 6] < all[top] - 20 && all[top + 6] < all[top] - 20, 'thin');
    assert.ok(all.filter((v) => v > -120).length > 300, 'the rest is still there');
  }
});

const { Scope } = await import('../js/scope.js');
function watch(midi, cents, seconds) {
  const f = pitch(midi, cents), s = new Scope(300), sound = { rate: RATE, read: (from, n) => Float32Array.from({ length: n }, (_, i) => { const p = 2 * Math.PI * f * (from + i) / RATE; return 0.2 * Math.sin(p) + 0.1 * Math.sin(2 * p + 1) + 0.002 * noise(); }) };
  for (let k = 0; k < seconds * 60; k++) s.update(1 / 60, sound, Math.round(RATE * (1 + k / 60)), { f: f, cents: cents, midi: midi });
  return s;
}

test('the scope holds on to one wave, and each row keeps how far the note was off', () => {
  for (const [midi, cents] of [[40, 0], [57, 12], [69, -20], [88, 5]]) {
    const s = watch(midi, cents, 2), rows = s.rows.slice(-60);
    rows.forEach((r) => { const top = r.y.indexOf(Math.max(...r.y)); assert.ok(Math.abs(top - 149.5) < 9, midi + ': ' + top); });
    // One wave only: nothing at the sides.
    assert.ok(Math.abs(rows[59].y[3]) < 0.03 && Math.abs(rows[59].y[296]) < 0.03);
    rows.forEach((r) => assert.equal(r.cents, cents));
  }
});

test('without a note the scope shows a mist as strong as the sound, and silence stays empty', () => {
  const run = (read, note) => { const s = new Scope(300); for (let k = 0; k < 60; k++) s.update(1 / 60, { rate: RATE, read: read }, RATE + k * 800, note || null); return s; };
  const hiss = (loud) => (a, n) => Float32Array.from({ length: n }, () => loud * noise());
  const soft = run(hiss(0.01)), hard = run(hiss(0.2)), none = run((a, n) => new Float32Array(n));
  for (const s of [soft, hard, none]) assert.ok(s.rows.every((r) => r.y.every((v) => v === 0)));
  assert.ok(none.mist === 0 && soft.mist > 0.05 && hard.mist > soft.mist + 0.2, soft.mist + ' ' + hard.mist);
  // From one row to the next it hardly changes.
  hard.rows.slice(1).forEach((r, i) => assert.ok(Math.abs(r.mist - hard.rows[i].mist) < 0.25));
  // Noise that is taken for a note does not repeat, so it gets no wave.
  assert.ok(run(hiss(0.2), { f: 220, cents: 0, midi: 57 }).show < 0.2);
});
