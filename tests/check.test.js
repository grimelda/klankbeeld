import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = globalThis;
const { CHECK, judgeCheck } = await import('../js/audio.js');

// What a microphone makes of the two tones, in dB at time t: 0.2 s late, as over a real speaker.
const judge = (change) => judgeCheck((a, b) => {
  let sum = 0, n = 0;
  for (let t = a; t < b; t += 0.02) { const s = t - 0.2; sum += Math.pow(10, (s < 0 ? -110 : -34 - (s < CHECK.loud ? 0 : 18) + change(s)) / 10); n++; }
  return 10 * Math.log10(sum / n);
}).result;

test('the check tells a bare microphone from noise reduction and automatic gain', () => {
  assert.equal(judge(() => 0), 'clean');
  assert.equal(judge(() => -80), 'unheard');
  // As measured in Chrome: nothing for 2.2 s, then about 6 dB each second.
  assert.equal(judge((s) => -6 * Math.max(0, s - 2.2)), 'filtered');
  // Chrome's automatic gain turns a loud tone down, by 6 dB each second.
  assert.equal(judge((s) => 15 - 6 * Math.min(2.5, s)), 'filtered');
  // Gain that brings the soft tone back up.
  assert.equal(judge((s) => Math.min(18, 12 * Math.max(0, s - CHECK.loud))), 'filtered');
});
