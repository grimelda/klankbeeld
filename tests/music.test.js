import test from 'node:test';
import assert from 'node:assert/strict';
import '../js/dsp.js';
import '../js/music.js';

const KB = globalThis.KB, RATE = 48000;
let seed = 7;
const random = () => { seed = seed + 0x6D2B79F5 | 0; let v = Math.imul(seed ^ seed >>> 15, 1 | seed); v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v; return ((v ^ v >>> 14) >>> 0) / 4294967296; };
const sound = (seconds) => new Float32Array(RATE * seconds);
const pitch = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

function tone(x, midi, from, to, level) {
  for (let h = 1; h <= 6; h++) {
    const w = 2 * Math.PI * pitch(midi) * h / RATE;
    for (let i = Math.round(from * RATE); i < to * RATE; i++) x[i] += level / Math.pow(h, 1.4) * Math.sin(w * i + h) * Math.min(1, (i / RATE - from) / 0.01, (to - i / RATE) / 0.02);
  }
}
function drum(x, bpm) {
  for (let t = 0.1; t < x.length / RATE - 0.3; t += 60 / bpm) {
    let phase = 0;
    for (let i = 0; i < RATE * 0.25; i++) { phase += 2 * Math.PI * (45 + 110 * Math.exp(-i / RATE * 30)) / RATE; x[Math.round(t * RATE) + i] += 0.5 * Math.sin(phase) * Math.exp(-i / RATE * 14); }
  }
}
function hear(x, a) {
  const music = new KB.Music({ rate: RATE }), out = { notes: new Map(), chords: [], tempo: 0 };
  for (let i = 0; i < x.length; i++) x[i] += 0.002 * (random() - 0.5);
  if (a !== undefined) music.alone = a;
  music.push(x, (kind, v) => {
    if (kind === 'note') out.notes.set(v[0], v); else if (kind === 'chord') out.chords.push(v); else out.tempo = v[1];
  });
  out.at = (t) => out.chords.filter((c) => c[0] <= t).pop()[1];
  return out;
}

test('a drone under a drum is one note from beginning to end', () => {
  const x = sound(8);
  tone(x, 38, 0, 8, 0.12); // D2
  drum(x, 120);
  const notes = [...hear(x).notes.values()], d = notes.filter((n) => Math.abs(n[1] / pitch(38) - 1) < 0.006);
  assert.equal(d.length, 1);
  assert.ok(d[0][3] < 1 && d[0][4] > 7, 'from ' + d[0][3] + ' to ' + d[0][4]);
});

test('chords are named after their notes and bass, through a drum', () => {
  const x = sound(12), song = [['Am', [45, 57, 60, 64]], ['Fmaj7', [41, 57, 60, 64]], ['C', [36, 55, 60, 64]], ['G7', [43, 59, 62, 65]]];
  song.forEach((c, i) => c[1].forEach((m, k) => tone(x, m, i * 3, i * 3 + 3, k ? 0.06 : 0.12)));
  drum(x, 100);
  const heard = hear(x);
  assert.deepEqual([1.5, 4.5, 7.5, 10].map(heard.at), song.map((c) => c[0]));
});

test('the tempo of a drum, at different speeds', () => {
  [84, 121, 150].forEach((bpm) => {
    const x = sound(8);
    drum(x, bpm);
    assert.ok(Math.abs(hear(x).tempo - bpm) <= 1, bpm + ' read as ' + hear(x).tempo);
  });
});

test('noise has no notes, no chords and no tempo', () => {
  const x = sound(10);
  for (let i = 0; i < x.length; i++) x[i] = 0.2 * (random() - 0.5);
  const heard = hear(x);
  assert.equal(heard.notes.size, 0);
  assert.equal(heard.tempo, 0);
  assert.ok(heard.chords.every((c) => !c[1]), JSON.stringify(heard.chords));
});

test('one instrument by itself is no chord, and is left to the tracker', () => {
  const x = sound(6);
  tone(x, 57, 0, 6, 0.2);
  const heard = hear(x, 99);
  assert.equal(heard.notes.size, 0);
  assert.ok(heard.chords.every((c) => !c[1]), JSON.stringify(heard.chords));
});
