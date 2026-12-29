import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.self = globalThis;
await import('../js/dsp.js');
const { Take } = await import('../js/take.js');
const { longAverage, LineFinder, findShape, Steady } = await import('../js/features.js');
const { tone, colourAt, PALETTES, hueOf, makeLut, getPalette, LUT_SIZE, HUES } = await import('../js/palettes.js');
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

function takeOf(seconds, wave) {
  const config = { rate: RATE, fftSize: 2048, decimations: 4, window: 'blackman-harris', hop: 960, peaks: { minDb: -105, clarity: 16, max: 4, holdMs: 400 } };
  const a = new KB.Analyzer(config), take = new Take(RATE), x = Float32Array.from({ length: seconds * RATE }, (_, i) => wave(i / RATE, i));
  const rows = [], peaks = [];
  a.process(x, (b, p) => { rows.push(b.slice()); peaks.push(p); });
  const flat = new Uint8Array(rows.length * a.layout.bins);
  rows.forEach((r, i) => flat.set(r, i * a.layout.bins));
  take.begin(1, 0, config);
  take.addRows({ seg: 1, count: rows.length, rows: flat, peaks: peaks, marks: [] });
  return take;
}
const listen = (seconds, wave) => { const take = takeOf(seconds, wave); return longAverage(take, take.end, 20); };
const findHums = (take) => new LineFinder().find(take, take.end, 60, Infinity);

// A quiet room: rumble falling with frequency, now and then a knock.
function room() {
  let low = 0, lower = 0, knock = 0;
  return () => { const n = noise(); low += (n - low) * 0.05; lower += (n - lower) * 0.006; if (noise() > 0.99996) knock = 0.03; knock *= 0.998; return 0.002 * low + 0.006 * lower + 0.0002 * n + knock * noise(); };
}

test('faint steady hums are found, at the right frequency', () => {
  const r = room();
  const hums = findHums(takeOf(12, (t) => r() + 0.00012 * Math.sin(2 * Math.PI * 100 * t) + 0.0001 * Math.sin(2 * Math.PI * 200 * t) + 0.0001 * Math.sin(2 * Math.PI * 565 * t) + 0.0001 * Math.sin(2 * Math.PI * 877 * t)));
  for (const f of [100, 200, 565, 877]) assert.ok(hums.some((h) => Math.abs(h.f - f) < (f > 500 ? 1 : 0.3)), f + ' Hz missing in ' + hums.map((h) => h.f.toFixed(1) + '/' + h.gain.toFixed(1)));
  assert.ok(hums.length <= 5, 'also found ' + hums.map((h) => h.f.toFixed(1)));
});

test('a room with knocks and no hum gives no hums', () => {
  let wrong = 0;
  for (let i = 0; i < 4; i++) wrong += findHums(takeOf(11, room())).length;
  assert.ok(wrong <= 2, wrong + ' in four rooms');
});

test('a note of three seconds is not a hum', () => {
  const r = room();
  assert.ok(!findHums(takeOf(12, (t) => r() + (t > 6 && t < 9 ? 0.01 * Math.sin(2 * Math.PI * 1830 * t) : 0))).some((h) => Math.abs(h.f - 1830) < 20));
});

test('faint hums are found between loud sounds, in the quiet moments', () => {
  const r = room(), tones = [92, 100, 200, 3000];
  // Loud noise two thirds of the time, and a voice gliding through it all.
  const hums = findHums(takeOf(36, (t) => r() + (t % 3 < 2 ? 0.01 * noise() : 0) + (t % 7 < 2 ? 0.02 * Math.sin(2 * Math.PI * (150 * t + 20 * Math.sin(3 * t))) : 0) + tones.reduce((s, f) => s + 0.0001 * Math.sin(2 * Math.PI * f * t), 0)));
  const text = hums.map((h) => h.f.toFixed(1) + '/' + h.gain.toFixed(1));
  for (const f of tones) assert.ok(hums.some((h) => Math.abs(h.f - f) < Math.max(0.6, f / 1000)), f + ' Hz missing in ' + text);
  assert.ok(hums.length <= 7, 'also found ' + text);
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
  // Quiet levels keep clearly different shades, even at the highest contrast.
  for (let db = -115; db < -5; db += 10) assert.ok(tone(db + 10, { mid: -80, width: 8 }) - tone(db, { mid: -80, width: 8 }) > 0.02, 'too flat at ' + db);
  for (const look of [{ mid: -80, width: 16 }, { mid: -120, width: 8 }, { mid: -40, width: 8 }]) {
    let before = -1;
    for (let db = -127; db <= 0; db++) { const v = tone(db, look); assert.ok(v > before && v <= 1, JSON.stringify(look) + ' at ' + db); before = v; }
  }
  assert.equal(tone(0, { mid: -80, width: 16 }), 1);
});

test('held lines keep the loudest of their own time span, also when looking back', async () => {
  const { Held, Response, curve } = await import('../js/render.js');
  const config = { rate: RATE, fftSize: 2048, decimations: 4, window: 'blackman-harris', hop: 960, peaks: { minDb: -105, clarity: 16, max: 4, holdMs: 400 } };
  const a = new KB.Analyzer(config), take = new Take(RATE), rows = [], peaks = [];
  // A tone of one second, then silence.
  a.process(Float32Array.from({ length: 9 * RATE }, (_, i) => (i > RATE && i < 2 * RATE ? 0.1 * Math.sin(2 * Math.PI * 1000 * i / RATE) : 0)), (b, p) => { rows.push(b.slice()); peaks.push(p); });
  const flat = new Uint8Array(rows.length * a.layout.bins);
  rows.forEach((r, i) => flat.set(r, i * a.layout.bins));
  take.begin(1, 0, config);
  take.addRows({ seg: 1, count: rows.length, rows: flat, peaks: peaks, marks: [] });
  const view = { f0: 900, f1: 1100, linear: true }, held = new Held(), top = (t) => held.at(take, t, [1, 5, 20], 0.016, false, Infinity).map((h) => Math.max(...curve(h, view, 400, 0)) > -30);
  assert.deepEqual(top(1.8), [true, true, true]);
  assert.deepEqual(top(4), [false, true, true]);
  assert.deepEqual(top(8.5), [false, false, true]);
  assert.deepEqual(top(4), [false, true, true]);
  // The live line is a needle with its tip at 1000 Hz.
  const c = curve(new Response().at(take, 1.8, 20), view, 400, 0), tip = c.indexOf(Math.max(...c));
  assert.ok(Math.abs(900 + (tip + 0.5) / 2 - 1000) < 1.5, 'tip at ' + (900 + tip / 2));
  assert.ok(c[tip] - c[tip - 100] > 50 && c[tip] - c[tip + 100] > 50, 'not steep enough');
});

for (const id of ['viridis', 'plasma', 'spectrum']) test(id + ' by pitch: black to white for every pitch, always lighter when louder, no jumps between pitches', () => {
  const lut = makeLut(getPalette(id), { mid: -80, width: 16 });
  const light = (v) => 0.2126 * Math.pow((v & 255) / 255, 2.2) + 0.7152 * Math.pow((v >> 8 & 255) / 255, 2.2) + 0.0722 * Math.pow((v >> 16 & 255) / 255, 2.2);
  for (let h = 0; h < HUES; h++) {
    const row = lut.subarray(h * LUT_SIZE, (h + 1) * LUT_SIZE);
    assert.ok(light(row[0]) < 0.001 && light(row[LUT_SIZE - 1]) > 0.98, 'ends of hue ' + h);
    for (let i = 32; i < LUT_SIZE; i += 32) assert.ok(light(row[i]) >= light(row[i - 32]) - 0.0005, 'hue ' + h + ' gets darker at ' + i);
    if (h) for (let i = 0; i < LUT_SIZE; i += 64) for (const k of [0, 8, 16]) assert.ok(Math.abs((row[i] >> k & 255) - (lut[(h - 1) * LUT_SIZE + i] >> k & 255)) < 30, 'jump at hue ' + h);
  }
  assert.ok(hueOf(60) < hueOf(500) && hueOf(500) < hueOf(5000));
});

test('every palette runs evenly from its silence to its peak', () => {
  const light = (c) => 0.2126 * Math.pow(c[0] / 255, 2.2) + 0.7152 * Math.pow(c[1] / 255, 2.2) + 0.0722 * Math.pow(c[2] / 255, 2.2);
  PALETTES.forEach((p) => {
    for (let x = 0.05; x <= 1; x += 0.05) {
      const step = light(colourAt(p, x)) - light(colourAt(p, x - 0.05));
      assert.ok((p.light ? -step : step) > -0.002, p.name + ' turns back at ' + x.toFixed(2));
    }
  });
});

test('smoothing never reaches the raw line or the highest level', async () => {
  const { Response } = await import('../js/render.js');
  const loud = 200, bins = 4, rows = [0, loud, 0, 0].map((v) => new Uint8Array(bins).fill(v));
  const seg = { id: 1, t0: 0, dt: 0.02, first: 0, count: 4, noise: 1, layout: { bins: bins } };
  const { Take } = await import('../js/take.js'), row = Take.row, index = Take.rowIndex;
  Take.row = (s, i) => [rows[i], 0]; Take.rowIndex = (s, t) => Math.round(t / 0.02);
  try {
    const take = { key: 'a', version: 1, segAt: () => seg }, r = new Response();
    let now;
    for (let i = 0; i < 4; i++) now = r.at(take, i * 0.02, 1000);
    assert.ok(now.max.power[0] > 1000 * now.bare[0] && now.power[0] > now.bare[0] && now.power[0] < now.max.power[0] / 5);
  } finally { Take.row = row; Take.rowIndex = index; }
});

test('sharpening never makes a sound darker than its quietest neighbour', async () => {
  const { Painter } = await import('../js/render.js');
  const a = Uint8Array.from({ length: 200 }, (_, i) => (i === 100 ? 220 : Math.abs(i - 100) < 4 ? 200 - 20 * Math.abs(i - 100) : 60 + i * 7 % 23)), out = new Painter(3).sharpen(a, 0, 200);
  assert.equal(out[100], 220);
  assert.ok(out[98] < 100, 'the flank is thinned');
  for (let b = 0; b < 200; b++) assert.ok(out[b] >= Math.min(...a.subarray(Math.max(0, b - 6), b + 7)), 'bin ' + b);
});

test('calmer held levels follow what lasts, not a short peak', async () => {
  const { Held } = await import('../js/render.js');
  const { Take } = await import('../js/take.js'), row = Take.row, index = Take.rowIndex;
  // Soft all the time, with one loud row, and with one bin that is loud for 4 seconds.
  const seg = { id: 1, t0: 0, dt: 0.05, first: 0, count: 2400, noise: 1, layout: { bins: 2 } };
  Take.row = (s, i) => [Uint8Array.of(i === 1200 ? 220 : 80, i >= 1000 && i < 1080 ? 220 : 80), 0];
  Take.rowIndex = (s, t) => Math.min(2399, Math.round(t / 0.05));
  try {
    const take = { key: 'x', version: 1, segAt: () => seg }, level = (calm) => new Held().at(take, 110, [180], 0.016, calm, Infinity)[0].power;
    const bare = level(false), calm = level(true);
    assert.equal(bare[0], bare[1]);
    assert.ok(calm[0] < bare[0] / 20 && calm[1] > bare[1] * 0.8);
  } finally { Take.row = row; Take.rowIndex = index; }
});

const strong = (list) => list.filter((x) => x.strong);
const mark = (list) => list.map((x) => x.kind + ' ' + x.f.toFixed(0) + '/' + x.gain.toFixed(1) + '/Q' + x.q.toFixed(1)).join(' ');
test('broad and narrow bands that overlap are told apart, with the Q of an equalizer', () => {
  const truth = [[140, 10, 8], [158, -10, 6], [330, 8, 10], [1500, -9, 8], [4000, 6, 1.4]], filters = truth.map((x) => peaking(...x));
  const found = findShape(listen(20, () => filters.reduce((x, f) => f(x), 0.01 * noise())), []);
  truth.forEach(([f, g, q]) => {
    const x = found.find((y) => Math.abs(y.f / f - 1) < 0.06 && y.gain * g > 0);
    assert.ok(x, f + ' missing in ' + mark(found));
    assert.ok(Math.abs(x.gain - g) < 3.5 && x.q / q < 1.9 && q / x.q < 1.9, f + ' is off in ' + mark(found));
  });
  assert.ok(strong(found).length <= 8, mark(strong(found)));
});

test('plain noise and a melody have no broad peaks or troughs', () => {
  assert.deepEqual(strong(findShape(listen(20, () => 0.01 * noise()), [])).map((x) => x.kind), []);
  const notes = [262, 330, 392, 294, 349, 440, 523, 392, 330, 294];
  const found = findShape(listen(20, (t) => 0.001 * noise() + 0.05 * Math.sin(2 * Math.PI * notes[Math.floor(t * 1.3) % 10] * t)), []);
  assert.ok(strong(found).length <= 2, mark(found));
});

test('a narrow trough is found when the sound around it comes and goes', () => {
  // As in a quiet room with some rustling: most moments hold nothing that high.
  const notch = peaking(14870, -20, 12), loud = [0.02, 0.003, 0.03, 0.008];
  const found = findShape(listen(20, (t) => notch((t % 2.5 < 0.8 ? loud[Math.floor(t / 2.5) % 4] : 5e-7) * noise())), []);
  const x = strong(found).find((y) => y.kind === 'dip' && Math.abs(y.f / 14870 - 1) < 0.005);
  assert.ok(x, 'missing in ' + mark(found));
  assert.equal(strong(found)[0], x);
});

test('never more than eight peaks and troughs are shown, and three when none is clear', () => {
  const shown = (strong, weak) => {
    const s = Object.create(Steady.prototype);
    s.list = Array.from({ length: strong + weak }, (_, i) => ({ kind: i % 2 ? 'dip' : 'peak', times: 3, rank: 20 - i, strong: i < strong }));
    s.choose(3, 8);
    return s.list.filter((x) => x.shown).length;
  };
  assert.equal(shown(12, 2), 8);
  assert.equal(shown(5, 4), 5);
  assert.equal(shown(0, 6), 3);
  assert.equal(shown(0, 1), 1);
});

test('hums that only just show are found in the middle and the treble too', () => {
  const tones = [490, 1010, 2930, 5600], hums = findHums(takeOf(25, (t) => 0.001 * noise() + tones.reduce((s, f) => s + 0.00006 * Math.sin(2 * Math.PI * f * t), 0)));
  for (const f of tones) assert.ok(hums.some((h) => Math.abs(h.f / f - 1) < 0.005), f + ' Hz missing in ' + hums.map((h) => h.f.toFixed(1)));
  assert.ok(findHums(takeOf(25, () => 0.001 * noise())).length <= 1);
});

test('the mark of a peak glides to its new place, and stays the same mark', () => {
  const s = new Steady(), at = (f) => [{ kind: 'peak', f, db: -40, gain: 6, q: 2, sure: 1, rank: 9, strong: true }];
  for (let i = 0; i < 4; i++) s.update(at(1000));
  let before = s.list[0].f, step = 0;
  for (let i = 0; i < 600; i++) {
    if (i % 30 === 0) s.update(at(1100));
    s.fade(1 / 60);
    step = Math.max(step, s.list[0].f - before);
    before = s.list[0].f;
  }
  assert.equal(s.list.length, 1);
  assert.ok(step < 1, 'jumped by ' + step + ' Hz');
  assert.ok(Math.abs(before - 1100) < 5, 'ended at ' + before);
});
