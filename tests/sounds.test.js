import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUNDS, SWEEPS, makeSound } from '../js/sounds.js';

// A fixed row of chance, so that the test hears the same sound each time.
const chance = () => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; };

// Level around f, from a number of windowed looks at the sound.
function level(x, rate, f) {
  const n = 4096;
  let sum = 0, count = 0;
  for (let k = -4; k <= 4; k++) for (let at = 0; at + n <= x.length; at += n) {
    const w = 2 * Math.PI * (f * (1 + k * 0.02)) / rate;
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) { const v = x[at + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)); re += v * Math.cos(w * i); im += v * Math.sin(w * i); }
    sum += re * re + im * im; count++;
  }
  return 10 * Math.log10(sum / count);
}

test('pink, brown and white noise fall 3, 6 and 0 dB in each octave', () => {
  [['pink', 3.01], ['brown', 6.02], ['white', 0]].forEach(([kind, slope]) => [44100, 48000, 96000].forEach((rate) => {
    const x = makeSound(kind, rate, chance())[0], drop = (level(x, rate, 250) - level(x, rate, 8000)) / 5;
    assert.ok(Math.abs(drop - slope) < 0.25, `${kind} at ${rate}: ${drop.toFixed(2)} dB per octave`);
  }));
});

test('every test sound stays inside full scale and runs on without a seam', () => {
  SOUNDS.forEach((kind) => makeSound(kind, 48000, chance()).forEach((x) => {
    let peak = 0, step = 0, sum = 0;
    for (let i = 0; i < x.length; i++) { peak = Math.max(peak, Math.abs(x[i])); sum += x[i] * x[i]; if (i) step = Math.max(step, Math.abs(x[i] - x[i - 1])); }
    assert.ok(peak <= 0.951, `${kind} reaches ${peak}`);
    assert.ok(Math.sqrt(sum / x.length) > 0.03, `${kind} is there`);
    assert.ok(Math.abs(x[0] - x[x.length - 1]) <= step, `${kind} has a seam`);
  }));
});

test('sweeps glide from one end to the other, equally strong, and begin and end in silence', () => {
  Object.keys(SWEEPS).forEach((kind) => [16000, 48000].forEach((rate) => {
    const [from, to, seconds] = SWEEPS[kind], x = makeSound(kind, rate)[0], top = Math.min(to, rate * 0.45);
    assert.ok(Math.abs(x.length / rate - seconds) < 0.001);
    assert.ok(Math.abs(x[0]) < 1e-3 && Math.abs(x[x.length - 1]) < 1e-3, `${kind} clicks`);
    // Frequency from the zero crossings, between a fifth and four fifths of the way.
    const a = Math.round(x.length * 0.2), b = Math.round(x.length * 0.8), k = Math.log(top / from);
    let turns = 0, peak = 0;
    for (let i = a; i < b; i++) { if (x[i - 1] < 0 && x[i] >= 0) turns++; peak = Math.max(peak, Math.abs(x[i])); }
    const expected = from * seconds / k * (Math.exp(0.8 * k) - Math.exp(0.2 * k));
    assert.ok(Math.abs(turns - expected) <= 1.5, `${kind} at ${rate}: ${turns} turns, not ${expected.toFixed(1)}`);
    assert.ok(peak > 0.12 && peak < 0.14, `${kind} reaches ${peak}`);
  }));
});
