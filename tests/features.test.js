import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.self = globalThis;
await import('../js/dsp.js');
const { Take } = await import('../js/take.js');
const { longAverage, findHums, findShape } = await import('../js/features.js');
const { tone } = await import('../js/palettes.js');
const KB = globalThis.KB, RATE = 48000;

let seed = 5;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };

// A peaking filter, for giving noise a known shape.
function peaking(f, gain, q) {
  const A = Math.pow(10, gain / 40), w = 2 * Math.PI * f / RATE, al = Math.sin(w) / (2 * q), a0 = 1 + al / A;
  const b0 = (1 + al * A) / a0, b1 = -2 * Math.cos(w) / a0, b2 = (1 - al * A) / a0, a2 = (1 - al / A) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - b1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
}

function listen(seconds, wave) {
  const config = { rate: RATE, fftSize: 2048, decimations: 4, window: 'blackman-harris', hop: 960, smoothMs: 0, peaks: { minDb: -105, clarity: 16, max: 4, holdMs: 400 } };
  const a = new KB.Analyzer(config), take = new Take(RATE), x = Float32Array.from({ length: seconds * RATE }, (_, i) => wave(i / RATE, i));
  const rows = [], peaks = [];
  a.process(x, (b, p) => { rows.push(b.slice()); peaks.push(p); });
  const flat = new Uint8Array(rows.length * a.layout.bins);
  rows.forEach((r, i) => flat.set(r, i * a.layout.bins));
  take.begin(1, 0, config);
  take.addRows({ seg: 1, count: rows.length, rows: flat, peaks: peaks, marks: [] });
  return longAverage(take, take.end, 20);
}

// A quiet room: rumble falling with frequency, now and then a knock.
function room() {
  let low = 0, lower = 0, knock = 0;
  return () => { const n = noise(); low += (n - low) * 0.05; lower += (n - lower) * 0.006; if (noise() > 0.99996) knock = 0.03; knock *= 0.998; return 0.002 * low + 0.006 * lower + 0.0002 * n + knock * noise(); };
}

test('faint steady hums are found, at the right frequency', () => {
  const r = room();
  const hums = findHums(listen(12, (t) => r() + 0.00006 * Math.sin(2 * Math.PI * 100 * t) + 0.00005 * Math.sin(2 * Math.PI * 200 * t) + 0.00005 * Math.sin(2 * Math.PI * 565 * t) + 0.00005 * Math.sin(2 * Math.PI * 877 * t)));
  for (const f of [100, 200, 565, 877]) assert.ok(hums.some((h) => Math.abs(h.f - f) < (f > 500 ? 1 : 0.3)), f + ' Hz missing in ' + hums.map((h) => h.f.toFixed(1) + '/' + h.gain.toFixed(1)));
  assert.ok(hums.length <= 5, 'also found ' + hums.map((h) => h.f.toFixed(1)));
});

test('a room with knocks and no hum gives no hums', () => {
  let wrong = 0;
  for (let i = 0; i < 4; i++) wrong += findHums(listen(11, room())).length;
  assert.ok(wrong <= 2, wrong + ' in four rooms');
});

test('a note of three seconds is not a hum', () => {
  const r = room();
  assert.ok(!findHums(listen(12, (t) => r() + (t > 6 && t < 9 ? 0.01 * Math.sin(2 * Math.PI * 1830 * t) : 0))).some((h) => Math.abs(h.f - 1830) < 20));
});

test('dips and peaks of a known shape are found with their frequency and gain', () => {
  const filters = [peaking(190, -10, 5), peaking(440, -9, 4), peaking(1200, 8, 3)];
  let low = 0;
  const shape = findShape(listen(12, () => { low += (noise() - low) * 0.1; return filters.reduce((x, f) => f(x), 0.01 * low); }), []);
  const near = (kind, f) => shape.find((s) => s.kind === kind && Math.abs(Math.log2(s.f / f)) < 0.08);
  const text = JSON.stringify(shape.map((s) => [s.kind, Math.round(s.f), +s.gain.toFixed(1), +s.q.toFixed(1)]));
  assert.ok(near('dip', 190), text); assert.ok(near('dip', 440), text); assert.ok(near('peak', 1200), text);
  assert.ok(Math.abs(near('dip', 190).gain + 9) < 3.5, text);
});

test('the colour curve never flattens out: every level keeps its own shade', () => {
  for (const look of [{ mid: -80, width: 16 }, { mid: -120, width: 8 }, { mid: -40, width: 8 }]) {
    let before = -1;
    for (let db = -127; db <= 0; db++) { const v = tone(db, look); assert.ok(v > before && v <= 1, JSON.stringify(look) + ' at ' + db); before = v; }
  }
  assert.equal(tone(0, { mid: -80, width: 16 }), 1);
});
