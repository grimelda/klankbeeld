import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/dsp.js';

const KB = globalThis.KB;
const RATE = 48000;

function config(extra) {
  return Object.assign({ rate: RATE, fftSize: 2048, decimations: 4, window: 'blackman-harris', hop: 960,
    peaks: { minDb: -90, clarity: 16, max: 8, holdMs: 400 } }, extra);
}

function run(seconds, wave, extra) {
  const cfg = config(extra), a = new KB.Analyzer(cfg);
  const x = new Float32Array(Math.round(seconds * cfg.rate));
  for (let i = 0; i < x.length; i++) x[i] = wave(i / cfg.rate, i);
  const out = { rows: [], peaks: [], marks: [], layout: a.layout };
  for (let i = 0; i < x.length; i += 1024) {
    a.process(x.subarray(i, i + 1024), (b, p, m) => {
      out.rows.push(b.slice());
      out.peaks.push(p);
      for (let j = 0; j < m.length; j += 8) out.marks.push(m.slice(j, j + 8));
    });
  }
  return out;
}
const tones = (list) => (t) => list.reduce((s, [f, a]) => s + a * Math.sin(2 * Math.PI * f * t + f), 0);
// Peaks as found in one row, before any of them counts as held.
const rowPeaks = (seconds, wave, extra) => {
  const a = new KB.Analyzer(config(extra)), x = Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => wave(i / RATE, i));
  a.process(x, () => {});
  return a.findPeaks();
};
const last = (r) => {
  const p = r.peaks[r.peaks.length - 1], out = [];
  for (let i = 0; i < p.length; i += KB.PEAK_FIELDS) out.push({ id: p[i], f: p[i + 1], db: p[i + 2], held: p[i + 3], root: p[i + 4], n: p[i + 5] });
  return out;
};
let seed = 1;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };

test('the FFT matches a plain Fourier sum', () => {
  const n = 64, x = Float32Array.from({ length: n }, noise), w = new Float64Array(n).fill(1);
  const out = new Float64Array(n / 2 + 1);
  new KB.RealFFT(n).power(x, 0, w, out);
  for (let k = 0; k <= n / 2; k++) {
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { re += x[i] * Math.cos(2 * Math.PI * k * i / n); im -= x[i] * Math.sin(2 * Math.PI * k * i / n); }
    assert.ok(Math.abs(out[k] - (re * re + im * im)) < 1e-6, 'bin ' + k);
  }
});

test('the layout covers every frequency once, in order', () => {
  for (const d of [0, 1, 4, 6]) {
    const L = KB.makeLayout(RATE, 2048, d);
    assert.equal(L.freqs[0], 0);
    assert.equal(L.freqs[L.bins - 1], RATE / 2);
    for (let i = 1; i < L.bins; i++) assert.ok(L.freqs[i] > L.freqs[i - 1]);
  }
});

test('pitch is within half a cent from low A to the treble', () => {
  for (const f of [27.5, 41.2, 82.41, 110, 246.94, 440, 749, 751, 1501, 2999, 5990, 6010, 12345]) {
    const p = last(run(2, tones([[f, 0.1]])));
    assert.equal(p.length, 1, f + ' Hz gives one peak, got ' + p.map((q) => q.f));
    assert.ok(Math.abs(KB.cents(p[0].f, f)) < 0.5, `${f} read as ${p[0].f}`);
  }
});

test('level is right with every window', () => {
  for (const w of Object.keys(KB.WINDOWS)) for (const f of [1000, 1007.3, 440.7]) {
    const p = rowPeaks(1.5, tones([[f, 0.1]]), { window: w });
    assert.ok(p.length >= 1, w);
    assert.ok(Math.abs(p[0].db + 20) < 0.3, `${w} at ${f}: ${p[0].db}`);
    assert.ok(Math.abs(KB.cents(p[0].f, f)) < 4, `${w} at ${f}: ${p[0].f}`);
  }
});

test('halving the rate adds no false tones', () => {
  const r = run(1.5, tones([[17000, 0.9]]));
  const row = r.rows[r.rows.length - 1];
  for (let i = 0; i < row.length; i++) {
    if (Math.abs(r.layout.freqs[i] - 17000) > 200) assert.ok(KB.toDb(row[i]) < -95, r.layout.freqs[i] + ' Hz: ' + KB.toDb(row[i]));
  }
});

test('B2 with its harmonics becomes one note', () => {
  const f = 123.47;
  const r = last(run(2, tones([[f, 0.05], [2 * f, 0.1], [3 * f, 0.06], [4 * f, 0.04], [5 * f, 0.02]])));
  assert.equal(r.length, 5);
  const root = r.find((p) => p.n === 1);
  assert.equal(KB.note(root.f).name, 'B2');
  assert.deepEqual(r.map((p) => p.n).sort(), [1, 2, 3, 4, 5]);
  assert.ok(r.every((p) => p.root === root.id && p.held));
});

test('two notes a sixth apart stay two notes', () => {
  const r = last(run(2, tones([[220, 0.1], [440, 0.05], [369.99, 0.1], [739.99, 0.05]])));
  assert.deepEqual(r.filter((p) => p.n === 1).map((p) => KB.note(p.f).name).sort(), ['A3', 'F♯4']);
});

test('a short tone or a siren is not a held note', () => {
  assert.ok(last(run(0.1, tones([[880, 0.1]]))).every((p) => !p.held));
  let phase = 0;
  const wide = run(3, (t) => { phase += 2 * Math.PI * 1500 * Math.pow(2, 4 * Math.sin(2 * Math.PI * 1.5 * t) / 12) / RATE; return 0.1 * Math.sin(phase); });
  const held = wide.peaks.filter((p) => p.some((v, i) => i % 6 === 3 && v)).length;
  assert.ok(held < wide.peaks.length * 0.1, held + ' of ' + wide.peaks.length);
});

test('silence and plain noise are not covered in marks', () => {
  assert.equal(run(2, () => 0).marks.length, 0);
  const n = run(10, () => 0.05 * noise());
  assert.ok(new Set(n.marks.map((m) => m[0])).size <= 1, 'marks in 10 s of noise: ' + new Set(n.marks.map((m) => m[0])).size);
});

test('no click falls between two rows, even with a small FFT', () => {
  for (let at = 0.5; at < 0.52; at += 0.0013) {
    const click = Math.round(at * RATE);
    const r = run(0.7, (t, i) => (i === click ? 1 : 0), { fftSize: 256, decimations: 0 });
    const best = Math.max(...r.rows.map((row) => row[80]));
    assert.ok(KB.toDb(best) > -50, 'click at ' + at + ' read ' + KB.toDb(best));
  }
});

test('a wavering whistle is named once', () => {
  let phase = 0;
  const r = run(6, (t) => { phase += 2 * Math.PI * 1832 * Math.pow(2, (0.35 * Math.sin(2 * Math.PI * 0.7 * t) + 0.1 * Math.sin(2 * Math.PI * 5 * t)) / 12) / RATE; return 0.05 * Math.sin(phase) + 0.0005 * noise(); });
  const marks = new Set(r.marks.map((m) => m[0]));
  assert.ok(marks.size >= 1 && marks.size <= 2, 'named ' + marks.size + ' times');
});

// The marks as they stand in the end: one of [id, f, db, held, root, n, stamp, t] per note.
const notesOf = (r) => Array.from(r.marks.reduce((m, x) => m.set(x[0], x), new Map()).values()).filter((m) => m[5] === 1);
// A voice that follows a pitch in semitones above 440 Hz; null is silence.
const sing = (seconds, pitch, extra) => { let phase = 0, a = 0; return run(seconds, (t) => { const p = pitch(t); if (p !== null) phase += 2 * Math.PI * 440 * Math.pow(2, p / 12) / RATE; a += ((p === null ? 0 : 0.05) - a) * 0.002; return a * Math.sin(phase) + 0.0003 * noise(); }, extra); };
const quick = { peaks: { minDb: -105, clarity: 16, max: 4, holdMs: 280 } };

test('a note that is bent into is named for where it arrives, beside its later part', () => {
  // From a fourth below, up in 0.4 s, then 0.8 s on the note with vibrato.
  const n = notesOf(sing(2.4, (t) => (t < 0.5 || t > 1.7 ? null : t < 0.9 ? -5 * Math.pow(1 - (t - 0.5) / 0.4, 1.5) : 0.4 * Math.sin(2 * Math.PI * 5.5 * t)), quick));
  assert.equal(n.length, 1, n.map((m) => m[1].toFixed(0)).join());
  assert.ok(Math.abs(KB.cents(n[0][1], 440)) < 15, n[0][1] + ' Hz');
  assert.ok(n[0][7] > 1.1 && n[0][7] < 1.75, 'shown at ' + n[0][7]);
});

test('a singer with vibrato is one note, in the middle of the swing', () => {
  for (const at of [-17, -12, 0, 3]) {
    const n = notesOf(sing(2, (t) => (t < 0.2 ? null : at + 0.6 * Math.sin(2 * Math.PI * 5.5 * t)), quick));
    assert.equal(n.length, 1, n.map((m) => m[1].toFixed(1)).join());
    assert.ok(Math.abs(KB.cents(n[0][1], 440) - at * 100) < 12, n[0][1] + ' Hz');
  }
});

test('three notes in a row are three notes, also when one comes back', () => {
  for (const list of [[12, 5, 9], [0, 0, 7], [24, 17, 21]]) {
    // Whistled: each wavers a little by itself, with short rests between.
    const n = notesOf(sing(3.6, (t) => { const i = Math.floor((t - 0.3) / 1); return i < 0 || i > 2 || (t - 0.3) % 1 > 0.6 ? null : list[i] + 0.35 * Math.sin(9 * t + i) + 0.15 * Math.sin(41 * t); }, quick));
    assert.deepEqual(n.map((m) => Math.round(12 * Math.log2(m[1] / 440)) + 0), list);
  }
});

test('an overtone that rings on after its note gets no name of its own', () => {
  const env = (t, end) => Math.max(0, Math.min(1, (t - 0.2) * 50, (end - t) * 20));
  const n = notesOf(run(2.5, (t) => 0.1 * env(t, 1.2) * Math.sin(2 * Math.PI * 523 * t) + 0.08 * env(t, 1.4) * Math.sin(2 * Math.PI * 1046 * t), quick));
  assert.deepEqual(n.map((m) => KB.note(m[1]).name), ['C5']);
});

test('notes and cents', () => {
  assert.equal(KB.note(440).name, 'A4');
  assert.equal(KB.note(261.63).name, 'C4');
  assert.equal(KB.note(466.16, 440, true).name, 'B♭4');
  assert.ok(Math.abs(KB.note(440, 442).cents + 7.85) < 0.05);
});

test('the border between levels shows no seam in noise', () => {
  const r = run(12, () => 0.05 * noise()), F = r.layout.freqs, sum = new Float64Array(F.length);
  r.rows.slice(100).forEach((row) => row.forEach((v, i) => { sum[i] += Math.pow(10, KB.toDb(v) / 10); }));
  const near = (f, side) => { let s = 0, n = 0; F.forEach((x, i) => { if (side < 0 ? x > f * 0.97 && x <= f : x > f && x < f * 1.06) { s += sum[i]; n++; } }); return 10 * Math.log10(s / n); };
  for (const f of [750, 1500, 3000, 6000]) assert.ok(Math.abs(near(f, -1) - near(f, 1)) < 0.8, f + ': ' + near(f, -1) + ' ' + near(f, 1));
});

test('finished sound: bass and treble of one moment land on one row', () => {
  const cfg = config(), lead = KB.leadFor(cfg);
  const at = 1.5, r = run(3, (t) => {
    const g = Math.exp(-Math.pow((t - at) / 0.05, 2));
    return g * (0.2 * Math.sin(2 * Math.PI * 100 * t) + 0.2 * Math.sin(2 * Math.PI * 9000 * t));
  }, { lead: lead });
  for (const f of [100, 9000]) {
    const bin = r.layout.freqs.findIndex((x) => x >= f - 1);
    let m = 0, c = 0;
    r.rows.forEach((row, i) => { const p = Math.pow(10, KB.toDb(row[bin]) / 10); m += p; c += p * ((i + 1) * cfg.hop - lead) / RATE; });
    assert.ok(Math.abs(c / m - at) < 0.012, f + ' Hz sits at ' + c / m);
  }
});

test('the edge of an MP3 cut-off is not a peak', () => {
  const taps = Array.from({ length: 301 }, (_, i) => { const d = i - 150; return (d ? Math.sin(2 * Math.PI * d / 3) / (Math.PI * d) : 2 / 3) * (0.5 + 0.5 * Math.cos(Math.PI * d / 151)); });
  const x = Float32Array.from({ length: RATE * 4 + 301 }, () => 0.05 * noise());
  const r = run(4, (t, i) => taps.reduce((s, c, k) => s + c * x[i + k], 0)); // passes up to 16 kHz
  const ids = new Set(r.marks.filter((m) => m[1] > 15500).map((m) => m[0]));
  assert.ok(ids.size <= 1, ids.size + ' marks at the edge');
});

test('quick plucked notes a whole tone apart each get their name', () => {
  const list = [146.83, 164.81, 196, 164.81, 196, 220], long = 0.24;
  const pluck = (t) => {
    const i = Math.floor(t / long), f = list[i], at = t - i * long;
    if (!f) return 0;
    let v = 0;
    for (let n = 1; n < 7; n++) v += Math.sin(2 * Math.PI * f * n * at) / (n * n);
    return 0.15 * v * Math.min(1, at * 200) * Math.exp(-4 * at) * Math.min(1, (long - at) * 60);
  };
  const names = notesOf(run(list.length * long + 0.4, pluck, quick)).sort((a, b) => a[7] - b[7]).map((m) => KB.note(m[1]).name);
  assert.deepEqual(names, ['D3', 'E3', 'G3', 'E3', 'G3', 'A3']);
});

test('a whistled tune gets a name for each note, also with a waver or a drift', () => {
  const list = [1396.9, 1661.2, 1760, 1318.5, 2093], long = 0.3;
  let phase = 0;
  const n = notesOf(run(list.length * long + 0.4, (t) => {
    const i = Math.floor(t / long), at = t - i * long;
    if (!list[i]) return 0;
    const cents = 25 * Math.sin(2 * Math.PI * 5.5 * t) - 40 * at / long;
    phase += 2 * Math.PI * list[i] * Math.pow(2, cents / 1200) / RATE;
    return 0.05 * Math.sin(phase) * Math.min(1, at * 40, (long - at) * 25);
  }, quick)).filter((m) => m[5] === 1).sort((a, b) => a[7] - b[7]).map((m) => KB.note(m[1]).name);
  assert.deepEqual(n, ['F6', 'G♯6', 'A6', 'E6', 'C7']);
});

test('garbage from a microphone switch becomes silence, and leaves no trace in the picture', () => {
  for (const bad of [1e20, -1e6, Infinity, NaN]) {
    const x = Float32Array.from({ length: 1024 }, () => 0.01);
    x[700] = bad;
    assert.ok(KB.dropGarbage(x).every((v) => v === 0), 'kept ' + bad);
  }
  const loud = Float32Array.from({ length: 1024 }, (_, i) => 1.5 * Math.sin(i));
  assert.deepEqual(KB.dropGarbage(loud.slice()), loud);

  const a = new KB.Analyzer(config()), piece = () => Float32Array.from({ length: 1024 }, () => 0.001 * noise());
  let top = 0;
  for (let i = 0; i < 150; i++) {
    const x = piece();
    if (i === 50) x.fill(1e20, 300);
    a.process(KB.dropGarbage(x), (bytes) => { for (const b of bytes) if (b > top) top = b; });
  }
  assert.ok(KB.toDb(top) < -50, 'reaches ' + KB.toDb(top) + ' dB');
});
