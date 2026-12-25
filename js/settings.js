/* Every setting, its explanation, and where it is kept between visits. */

const hz = (v) => (v < 10 ? v.toFixed(1) : Math.round(v)) + ' Hz';
const ms = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms');

export const SMOOTHING = [[0, 'Off'], [24, '1/24 oct'], [12, '1/12 oct'], [6, '1/6 oct'], [3, '1/3 oct'], [1, '1 oct']];
export const SCALES = [['log', 'Logarithmic'], ['linear', 'Linear'], ['notes', 'Note names']];

/*
 * note: the one line that is always visible; a function gets the settings and the
 * real sampling rate. more: shown when you tap the name. analysis: the sound that
 * is still in view is analysed again after a change.
 */
export const HELD = [['off', 'Off'], ['three', '3, 20 and 120 s'], ['ever', 'And highest ever']];

export const DEFS = [
  { group: 'Picture' },
  { id: 'brightness', label: 'Brightness', def: 0, range: [-40, 40, 1], show: (v) => (v > 0 ? '+' : '') + v + ' dB', note: 'Lifts quiet sound',
    more: 'Moves the middle of the colour curve. The curve has a soft toe and shoulder, so nothing is cut off at either end.' },
  { id: 'contrast', label: 'Contrast', def: 1, range: [0.5, 2, 0.05], show: (v) => v.toFixed(2), note: 'Of the colour curve',
    more: 'Lower shows more dynamic range at once, higher separates levels that are close together.' },
  { id: 'sharpness', label: 'Sharpness', def: 1, range: [0, 3, 0.1], show: (v) => v.toFixed(1), note: 'Thins the lines',
    more: 'Every tone spreads over a few neighbouring frequencies. This darkens that spread and leaves the tone itself as it is. 0 shows the bare analysis.' },
  { id: 'scale', label: 'Frequency axis', def: 'log', options: SCALES, note: 'Drag the axis to zoom' },

  { id: 'low', label: 'Lowest', def: 20, options: [1, 2, 5, 10, 20, 50, 100].map((f) => [f, f + ' Hz']), note: 'Or drag the low end of the axis',
    more: 'Where the axis starts. Very low sound needs more decimations to show detail, and many microphones hear little below 20 Hz.' },
  { id: 'high', label: 'Highest', def: 20000, options: [5000, 10000, 16000, 20000, 24000, 30000, 48000].map((f) => [f, f / 1000 + ' kHz']),
    note: (s, r) => 'This sound reaches ' + +(r / 2000).toFixed(1) + ' kHz',
    more: 'Where the axis ends. The sound itself stops at half the sampling rate: 24 kHz for the usual 48 kHz. To see more, choose 96 kHz under Sound in and out, with a microphone that can do it.' },

  { group: 'Graph' },
  { id: 'octaves', label: 'Smoothing', def: 0, options: SMOOTHING, note: 'Or tap the chip on the graph',
    more: 'Lays a calm line over the graph: the average within a band of a musical width. The raw sound stays visible underneath, and the held levels never change with it.' },
  { id: 'graphMs', label: 'Calmness', def: 0, range: [0, 2000, 10], show: (v) => (v ? ms(v) : 'Off'), note: 'Averages over time' },
  { id: 'held', label: 'Held levels', def: 'three', options: HELD, note: 'Longer is fainter',
    more: 'Lines at the loudest level of the last 3, 20 and 120 seconds, always from the raw sound. The longer ago, the fainter. The last choice also keeps the highest level until you reset it.' },

  { group: 'Labels' },
  { id: 'steady', label: 'Hums, peaks and dips', def: true, toggle: true, note: 'What stays, marked on the graph',
    more: 'Finds steady lines and the broad shape in the average of the last 20 seconds. Point at one for its gain and Q.' },
  { id: 'notes', label: 'Notes on the waterfall', def: true, toggle: true, note: 'A small name where one begins' },
  { id: 'graphNotes', label: 'Notes on the graph', def: false, toggle: true, note: 'Beside the frequency' },
  { id: 'tuner', label: 'Tuner', def: true, toggle: true, note: 'Strongest held note, with cents' },
  { id: 'strength', label: 'Label strength', def: 0.6, range: [0.2, 1, 0.05], show: (v) => Math.round(v * 100) + '%', note: 'How visible they are' },
  { id: 'a4', label: 'A4', def: 440, range: [415, 466, 0.5], show: (v) => v + ' Hz', note: 'Reference pitch' },

  { group: 'Analysis' },
  { id: 'fftSize', label: 'FFT size', def: 2048, options: [[256, '256'], [512, '512'], [1024, '1024'], [2048, '2048'], [4096, '4096'], [8192, '8192']], analysis: true,
    note: (s, r) => 'Treble: ' + hz(r / s.fftSize) + ' steps, ' + ms(s.fftSize / r * 1000),
    more: 'Samples in each look at the sound. Larger gives finer frequency detail and blurrier timing. Each step slightly more than doubles the work.' },
  { id: 'decimations', label: 'Decimations', def: 4, options: [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], analysis: true,
    note: (s, r) => { const b = r / Math.pow(2, s.decimations) / s.fftSize; return 'Bass: ' + hz(b) + ' steps, ' + ms(1000 / b); },
    more: 'Extra looks at half the sampling rate, a quarter, and so on. More gives finer bass that reacts more slowly. Each adds one FFT per update.' },
  { id: 'window', label: 'Window', def: 'blackman-harris', options: [['blackman-harris', 'Blackman-Harris'], ['hann', 'Hann'], ['hamming', 'Hamming'], ['blackman', 'Blackman'], ['flat-top', 'Flat top'], ['rectangular', 'Rectangular']], analysis: true,
    note: 'How a slice fades', more: 'Blackman-Harris separates loud from quiet, Hann draws thinner lines, flat top reads levels most steadily. All cost the same.' },
  { id: 'interval', label: 'Interval', def: 20, options: [[10, '10 ms'], [15, '15 ms'], [20, '20 ms'], [30, '30 ms'], [50, '50 ms'], [100, '100 ms']], analysis: true,
    note: (s) => Math.round(1000 / s.interval) + ' looks per second', more: 'Time between two looks. Longer is coarser and saves battery. No sound is skipped, whatever you choose.' },

  { group: 'Recording' },
  { id: 'format', label: 'Save as', def: 'mp3', options: [['mp3', 'MP3 with album art'], ['wav-png', 'WAV and PNG'], ['wav-jpg', 'WAV and JPG']], note: 'MP3 is small' },
  { id: 'history', label: 'Look back', def: 10, options: [[2, '2 min'], [5, '5 min'], [10, '10 min'], [20, '20 min']],
    note: (s, r, bins) => 'Up to about ' + Math.round(s.history * 60 * (2 * r + bins * 1000 / s.interval) / 1e6) + ' MB of memory' },

  // Set by touching the picture, or elsewhere.
  { id: 'span', def: 20, hidden: true, limits: [3, 120] },
  { id: 'middle', def: -80, hidden: true, limits: [-130, -20] }, // level in the middle of the colours, live
  { id: 'top', def: -20, hidden: true, limits: [-100, 12] },
  { id: 'floor', def: -120, hidden: true, limits: [-128, -20] },
  { id: 'graph', def: true, hidden: true },
  { id: 'graphSize', def: 0.3, hidden: true, limits: [0.1, 0.7] },
  { id: 'palette', def: 'viridis', hidden: true },
  { id: 'rate', def: 0, hidden: true, restart: true, options: [[0, 'Automatic'], [96000, '96 kHz'], [48000, '48 kHz'], [44100, '44.1 kHz'], [22050, '22 kHz'], [16000, '16 kHz']] },
  { id: 'clean', def: false, hidden: true, own: true },
  { id: 'device', def: '', hidden: true, own: true },
  { id: 'sink', def: '', hidden: true, own: true },
  { id: 'seenHints', def: 0, hidden: true, own: true }
];

export const PRESETS = [
  { name: 'Waterfall', set: { fftSize: 2048, decimations: 4, window: 'blackman-harris', interval: 20, octaves: 0, graphMs: 0, held: 'three' } },
  { name: 'Tuner', set: { fftSize: 4096, decimations: 4, window: 'blackman-harris', interval: 30, octaves: 0, graphMs: 50, tuner: true, notes: true } },
  { name: 'Room', set: { fftSize: 4096, decimations: 5, window: 'hann', interval: 50, octaves: 12, graphMs: 2000, steady: true } },
  { name: 'Rhythm', set: { fftSize: 1024, decimations: 2, window: 'hann', interval: 10, octaves: 0, graphMs: 0 } }
];

const KEY = 'klankbeeld-settings-2';
const listeners = [];
const find = (id) => DEFS.find((d) => d.id === id);

export const settings = {};
DEFS.forEach((d) => { if (d.id) settings[d.id] = d.def; });

// Keeps only what is known and within its limits, so any file is safe to load.
export function accept(values) {
  const out = {};
  DEFS.forEach((d) => {
    const v = values && values[d.id], r = d.range || d.limits;
    if (!d.id || v === undefined || typeof v !== typeof d.def) return;
    if (d.options && !d.options.some((o) => o[0] === v)) return;
    if (r && !(v >= r[0] && v <= r[1])) return;
    out[d.id] = v;
  });
  if (out.top !== undefined && out.floor !== undefined && out.top - out.floor < 20) { delete out.top; delete out.floor; }
  return out;
}

try {
  const saved = localStorage.getItem(KEY), old = JSON.parse(localStorage.getItem('klankbeeld-settings') || '{}');
  // Version 1.1 stored its defaults as if they were chosen; let the new ones through once.
  const kept = saved ? JSON.parse(saved) : null;
  if (kept && !kept.since) { if (kept.palette === 'spectrum') delete kept.palette; if (kept.graphMs === 20) delete kept.graphMs; }
  // From version 1.0 only take over what still means the same.
  Object.assign(settings, kept ? accept(kept) : accept({ palette: old.palette === 'deep-water' ? undefined : old.palette, device: old.device, sink: old.sink, format: old.format, a4: old.a4, graphSize: old.graphSize }));
  settings.clean = false;
} catch (e) { /* private browsing: start with the defaults */ }

export function change(values) {
  const changed = Object.keys(values).filter((k) => settings[k] !== values[k]);
  if (!changed.length) return;
  changed.forEach((k) => { settings[k] = values[k]; });
  try { localStorage.setItem(KEY, JSON.stringify(Object.assign({ since: '1.2' }, settings))); } catch (e) { /* not kept, still applied */ }
  listeners.forEach((f) => f(changed));
}

export function onChange(f) { listeners.push(f); }

export const defaultOf = (id) => find(id).def;

export function resetAll() {
  const v = {};
  DEFS.forEach((d) => { if (d.id && !d.own && d.id !== 'palette') v[d.id] = d.def; });
  change(v);
}

// Everything about the look and the analysis, nothing about the person's devices.
export function exportSettings() {
  const v = {};
  DEFS.forEach((d) => { if (d.id && !d.own) v[d.id] = settings[d.id]; });
  return v;
}

export function cycle(id) {
  const o = find(id).options, i = o.findIndex((x) => x[0] === settings[id]), next = o[(i + 1) % o.length];
  change({ [id]: next[0] });
  return next[1];
}

export const needsAnalysis = (ids) => ids.some((id) => (find(id) || {}).analysis);
export const needsRestart = (ids) => ids.some((id) => (find(id) || {}).restart);

export function analysisConfig(rate) {
  const s = settings;
  return {
    rate: rate, fftSize: s.fftSize, decimations: s.decimations, window: s.window,
    hop: Math.max(32, Math.round(rate * s.interval / 1000)), smoothMs: 0,
    peaks: { minDb: -105, clarity: 16, max: 4, holdMs: 400 }
  };
}
