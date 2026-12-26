/* Every setting, its explanation, and where it is kept between visits. */
import { t, PLAY } from './i18n.js';

export const VERSION = '2.0'; // the same as in package.json and sw.js; a test checks it

const hz = (v) => (v < 10 ? v.toFixed(1) : Math.round(v)) + ' Hz';
const ms = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms');

export const AVERAGING = [[0, 'Raw'], [100, '0.1 s'], [300, '0.3 s'], [1000, '1 s'], [3000, '3 s'], [10000, '10 s']];
export const SCALES = [['log', 'Logarithmic'], ['linear', 'Linear'], ['notes', 'Note names']];

/*
 * note: the one line that is always visible; a function gets the settings and the
 * real sampling rate. more: shown when you tap the name. analysis: the sound that
 * is still in view is analysed again after a change.
 */
// Seconds of each held level that can be switched on.
export const HOLDS = [['1', '1 s'], ['3', '3 s'], ['10', '10 s'], ['30', '30 s'], ['60', '1 m'], ['180', '3 m'], ['600', '10 m'], ['ever', 'Ever']];

export const DEFS = [
  { group: 'Input' },
  { group: 'Picture' },
  { id: 'brightness', label: 'Brightness', def: 21, range: [-40, 40, 1], show: (v) => (v > 0 ? '+' : '') + v + ' dB', note: 'Lifts quiet sound',
    more: 'Moves the middle of the colour curve. The curve works like a compressor: nothing is cut off at either end.' },
  { id: 'contrast', label: 'Contrast', def: 0.65, range: [0.5, 2, 0.05], show: (v) => v.toFixed(2), note: 'Of the colour curve',
    more: 'Lower evens out loud and quiet, higher separates levels that are close together. Quiet sound keeps its colour at any contrast.' },
  { id: 'sharpness', label: 'Sharpness', def: 0, range: [0, 3, 0.1], show: (v) => v.toFixed(1), release: true, note: 'Thins the lines',
    more: 'Every tone spreads over a few neighbouring frequencies. This darkens that spread, never below the sound around it, and leaves the tone itself as it is. 0 shows the bare analysis.' },
  { id: 'scale', label: 'Frequency axis', def: 'log', options: SCALES, note: 'Drag the axis to zoom' },

  { id: 'low', label: 'Lowest', def: 10, notches: true, options: [1, 2, 5, 10, 20, 50, 100].map((f) => [f, f + ' Hz']), note: 'Or drag the low end of the axis',
    more: 'Where the axis starts. Very low sound needs more decimations to show detail, and many microphones hear little below 20 Hz.' },
  { id: 'high', label: 'Highest', def: 24000, notches: true, options: [5000, 10000, 16000, 20000, 24000, 30000, 48000].map((f) => [f, f / 1000 + ' kHz']),
    note: (s, r) => t('This sound reaches {0} kHz', +(r / 2000).toFixed(1)),
    more: 'Where the axis ends. The sound itself stops at half the sampling rate: 24 kHz for the usual 48 kHz. To see more, choose 96 kHz under Sound in and out, with a microphone that can do it.' },
  { id: 'pro', label: 'Pro look', def: false, toggle: true, own: true, hidden: PLAY, note: 'A finer finish for the menus' },

  { group: 'Labels' },
  { id: 'hums', label: 'Peaks and troughs on the waterfall', def: true, toggle: true, note: 'Steady tones, peaks and troughs, at its end',
    more: 'A line marks a tone that never stops, such as mains hum, a fan or a transformer. A ∧ marks a broad peak, a ∨ a trough. Tones are looked for in the quiet moments of the sound on screen, at least the last 20 seconds. Hold the button in the corner for a list with the Q and gain of each.' },
  { id: 'steady', label: 'Peaks and troughs on the graph', def: true, toggle: true, note: 'The same finds, at their place on the line',
    more: 'Splits the average of the last 20 seconds into the bands of a parametric equalizer. The small number is the Q to dial in: higher is narrower. Three to eight are shown, the clearest first; a fainter label is less certain. Point at one for its gain.' },
  { id: 'notes', label: 'Notes on the waterfall', def: true, toggle: true, note: 'Named for the pitch it settles on' },
  { id: 'graphNotes', label: 'Notes on the graph', def: true, toggle: true, note: 'Beside the frequency' },
  { id: 'tuner', label: 'Offer the tuner', def: true, toggle: true, note: 'A small button when you hold one clear note' },
  { id: 'strength', label: 'Label strength', def: 0.5, range: [0.2, 1, 0.05], show: (v) => Math.round(v * 100) + '%', note: 'How visible they are' },
  { id: 'a4', label: 'A4', def: 440, range: [415, 466, 1], show: (v) => v + ' Hz', note: 'Reference pitch' },

  { group: 'Graph' },
  { id: 'graphMs', label: 'Averaging', def: 100, notches: true, options: AVERAGING, note: 'Press and hold the graph to get here',
    more: 'Lays a calm line over the graph: the average of the last moments. The raw sound stays visible underneath.' },
  { id: 'holds', label: 'Held levels', def: '10,30,180,600', many: HOLDS, note: 'Longer is fainter',
    more: 'Lines at the loudest level of the last seconds or minutes, from the raw sound. Switch on as many as you like. Ever keeps the highest until you reset it. Looking back is limited by Look back, below.' },
  { id: 'holdCalm', label: 'Longer is calmer', def: true, toggle: true, note: 'Averages longer held levels more',
    more: 'Off, a held level shows every short peak. On, the sound is averaged before its loudest is kept: 0.1 s for the line of 3 seconds, up to 10 s for the line of 10 minutes.' },

  { group: 'Recording' },
  { id: 'format', label: 'Save as', def: 'mp3', options: [['mp3', 'MP3'], ['wav-png', 'WAV + PNG'], ['wav-jpg', 'WAV + JPG']], note: 'MP3 is small, with the picture as album art' },
  { id: 'history', label: 'Look back', def: 10, notches: true, options: [[2, '2 min'], [5, '5 min'], [10, '10 min'], [20, '20 min']],
    note: (s, r, bins) => t('Up to about {0} MB of memory', Math.round(s.history * 60 * (2 * r + bins * 1000 / s.interval) / 1e6)) },

  { group: 'Language' },
  { id: 'language', label: 'Language', def: 'auto', own: true, options: [['auto', 'Automatic'], ['en', 'English'], ['nl', 'Nederlands']], note: 'As your browser, or your own choice' },

  { group: 'Analysis' },
  { id: 'fftSize', label: 'FFT size', def: 2048, notches: true, options: [[256, '256'], [512, '512'], [1024, '1024'], [2048, '2048'], [4096, '4096'], [8192, '8192']], analysis: true,
    note: (s, r) => t('Treble: {0} steps, {1}', hz(r / s.fftSize), ms(s.fftSize / r * 1000)),
    more: 'Samples in each look at the sound. Larger gives finer frequency detail and blurrier timing. Each step slightly more than doubles the work.' },
  { id: 'decimations', label: 'Decimations', def: 4, notches: true, options: [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], analysis: true,
    note: (s, r) => { const b = r / Math.pow(2, s.decimations) / s.fftSize; return t('Bass: {0} steps, {1}', hz(b), ms(1000 / b)); },
    more: 'Extra looks at half the sampling rate, a quarter, and so on. More gives finer bass that reacts more slowly. Each adds one FFT per update.' },
  { id: 'window', label: 'Window', def: 'flat-top', options: [['blackman-harris', 'Blackman-Harris'], ['hann', 'Hann'], ['hamming', 'Hamming'], ['blackman', 'Blackman'], ['flat-top', 'Flat top'], ['rectangular', 'Rectangular']], analysis: true,
    note: 'How a slice fades', more: 'Blackman-Harris separates loud from quiet, Hann draws thinner lines, flat top reads levels most steadily. All cost the same.' },
  { id: 'interval', label: 'Interval', def: 20, notches: true, options: [[10, '10 ms'], [15, '15 ms'], [20, '20 ms'], [30, '30 ms'], [50, '50 ms'], [100, '100 ms']], analysis: true,
    note: (s) => t('{0} looks per second', Math.round(1000 / s.interval)), more: 'Time between two looks. Longer is coarser and saves battery. No sound is skipped, whatever you choose.' },

  // Set by touching the picture, or elsewhere.
  { id: 'span', def: 20.2, hidden: true, limits: [3, 120] },
  { id: 'middle', def: -80, hidden: true, limits: [-130, -20] }, // level in the middle of the colours, live
  { id: 'top', def: -28, hidden: true, limits: [-100, 12] },
  { id: 'floor', def: -128, hidden: true, limits: [-128, -20] },
  { id: 'graph', def: true, hidden: true },
  { id: 'graphSize', def: 0.27, hidden: true, limits: [0.1, 0.7] },
  { id: 'palette', def: 'plasma', hidden: true },
  { id: 'rate', def: 0, hidden: true, restart: true, options: [[0, 'Automatic'], [96000, '96 kHz'], [48000, '48 kHz'], [44100, '44.1 kHz'], [22050, '22 kHz'], [16000, '16 kHz']] },
  { id: 'clean', def: false, hidden: true, own: true },
  { id: 'tunerOn', def: false, hidden: true, own: true },
  { id: 'tunerView', def: 'dial', hidden: true, own: true, options: [['dial', 'Dial'], ['notes', 'Twelve notes']] },
  // Where the tuner was put, as parts of the picture: left, top, width, height. Empty: at the end of the waterfall.
  { id: 'tunerWide', def: '', hidden: true, own: true },
  { id: 'tunerTall', def: '', hidden: true, own: true },
  { id: 'device', def: '', hidden: true, own: true },
  { id: 'sink', def: '', hidden: true, own: true },
  { id: 'seenHints', def: 0, hidden: true, own: true }
];

const KEY = 'klankbeeld-settings-2';
// Every setting used to be stored, chosen or not. What still has the default of version
// 1.4 or 1.5 was not chosen, and takes the new one, once.
const BEFORE = [
  [1.5, { brightness: 0, contrast: 1, sharpness: 1, strength: 0.6, span: 20, top: -20, floor: -120, graphSize: 0.3 }],
  [1.6, { brightness: 15, contrast: 0.75, sharpness: 2.4, low: 20, high: 20000, graphMs: 0, holds: '3,30,180', holdCalm: false, graphNotes: false, window: 'blackman-harris', span: 63.5, palette: 'viridis' }],
  [2, { graphNotes: false }] // the button that switched it off is gone
];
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
    if (d.many && !v.split(',').every((x) => !x || d.many.some((o) => o[0] === x))) return;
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
  if (kept) BEFORE.forEach(([version, was]) => { if (!(parseFloat(kept.since) >= version)) Object.keys(was).forEach((k) => { if (kept[k] === was[k]) delete kept[k]; }); });
  if (kept && kept.held === 'off' && kept.holds === undefined) kept.holds = '';
  // From version 1.0 only take over what still means the same.
  Object.assign(settings, kept ? accept(kept) : accept({ palette: old.palette === 'deep-water' ? undefined : old.palette, device: old.device, sink: old.sink, format: old.format, a4: old.a4, graphSize: old.graphSize }));
  settings.a4 = Math.round(settings.a4); // it had halves before 2.0
} catch (e) { /* private browsing: start with the defaults */ }

export function change(values) {
  const changed = Object.keys(values).filter((k) => settings[k] !== values[k]);
  if (!changed.length) return;
  changed.forEach((k) => { settings[k] = values[k]; });
  try { localStorage.setItem(KEY, JSON.stringify(Object.assign({ since: VERSION }, settings))); } catch (e) { /* not kept, still applied */ }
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

export const needsAnalysis = (ids) => ids.some((id) => (find(id) || {}).analysis);
export const needsRestart = (ids) => ids.some((id) => (find(id) || {}).restart);

export function analysisConfig(rate) {
  const s = settings;
  return {
    rate: rate, fftSize: s.fftSize, decimations: s.decimations, window: s.window,
    hop: Math.max(32, Math.round(rate * s.interval / 1000)), smoothMs: 0,
    peaks: { minDb: -105, clarity: 16, max: 4, holdMs: 280 }
  };
}
