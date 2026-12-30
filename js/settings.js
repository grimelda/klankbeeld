/* Every setting, its explanation, and where it is kept between visits. */
import { t, PLAY } from './i18n.js';

export const VERSION = '3.0'; // the same as in package.json and sw.js; a test checks it

const hz = (v) => (v < 10 ? v.toFixed(1) : Math.round(v)) + ' Hz';
const ms = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms');

export const AVERAGING = [[0, 'Raw'], [100, '0.1 s'], [300, '0.3 s'], [1000, '1 s'], [3000, '3 s'], [10000, '10 s']];
export const SCALES = [['log', 'Logarithmic'], ['linear', 'Linear'], ['notes', 'Note names']];

/*
 * help: what it does, shown when you point at the name or tap it. now: what the choice
 * comes down to, from the settings, the real sampling rate and the bins of a row.
 * analysis: the sound that is still in view is analysed again after a change.
 */
// Seconds of each held level that can be switched on.
export const HOLDS = [['1', '1 s'], ['3', '3 s'], ['10', '10 s'], ['30', '30 s'], ['60', '1 m'], ['180', '3 m'], ['600', '10 m'], ['ever', 'Ever']];

export const DEFS = [
  { group: 'General' },
  { id: 'awake', label: 'Keep the screen on', def: true, toggle: true, own: true, help: 'The screen stays on while Klankbeeld listens or plays.',
    now: () => (navigator.wakeLock ? '' : t('This browser cannot do that.')) },
  { id: 'language', label: 'Language', def: 'auto', own: true, options: [['auto', 'Automatic'], ['en', 'English'], ['nl', 'Nederlands']], help: 'Automatic follows your browser.' },
  { id: 'look', label: 'Pro look', def: 'off', own: true, options: [['off', 'Standard'], ['brass', 'Brass'], ['tube', 'Tube glow'], ['pearl', 'Pearl']], help: 'A finer finish for the menus, icons and note names.',
    now: () => (PLAY ? '' : t('Financial support encourages active development. Feature ideas and feedback are welcome on GitHub!')) },

  { group: 'Input' },

  { group: 'Picture' },
  { id: 'brightness', label: 'Brightness', def: 21, range: [-40, 40, 1], show: (v) => (v > 0 ? '+' : '') + v + ' dB', help: 'Higher brings out quiet sound.' },
  { id: 'contrast', label: 'Contrast', def: 0.65, range: [0.5, 2, 0.05], show: (v) => v.toFixed(2), help: 'Higher sets loud and quiet further apart. Nothing is cut off at any contrast.' },
  { id: 'sharpness', label: 'Sharpness', def: 0, range: [0, 3, 0.1], show: (v) => v.toFixed(1), release: true, help: 'Higher draws thinner lines. 0 shows the sound exactly as measured.' },
  { id: 'scale', label: 'Frequency scale', def: 'log', options: SCALES, help: 'Logarithmic gives every octave the same space, linear every hertz. Note names does as logarithmic, with notes along the axis.' },
  { id: 'low', label: 'Lowest frequency', def: 10, notches: true, options: [1, 2, 5, 10, 20, 50, 100].map((f) => [f, f + ' Hz']), help: 'Where the frequency axis starts. You can also drag that end of the axis.' },
  { id: 'high', label: 'Highest frequency', def: 24000, notches: true, options: [5000, 10000, 16000, 20000, 24000, 30000, 48000].map((f) => [f, f / 1000 + ' kHz']), help: 'Where the frequency axis ends. A higher sampling rate reaches higher.',
    now: (s, r) => t('This sound reaches {0} kHz.', +(r / 2000).toFixed(1)) },

  { group: 'Labels' },
  { id: 'hums', label: 'Peaks on the waterfall', def: true, toggle: true, help: 'Marks what stays, at the end of the waterfall: | a steady tone, ∧ a broad peak, ∨ a trough. Hold its button on the picture for a list with gain and Q.' },
  { id: 'steady', label: 'Peaks on the graph', def: true, toggle: true, help: 'The same marks on the graph, with the Q to dial in on an equalizer. Fainter is less certain.' },
  { id: 'notes', label: 'Notes on the waterfall', def: true, toggle: true, help: 'Names each note, and how far it is out of tune. A note that goes on keeps its name at the front of the waterfall. Overtones are fainter.' },
  { id: 'chords', label: 'Chords', def: true, toggle: true, help: 'Names the chord that the notes form together, along the time axis. It takes about a second, and shows nothing when it is not sure.' },
  { id: 'tempo', label: 'Tempo', def: true, toggle: true, help: 'Beats per minute, at the front of the waterfall. It needs about five seconds of a steady beat.' },
  { id: 'graphNotes', label: 'Notes on the graph', def: true, toggle: true, help: 'Adds the note to the frequency.' },
  { id: 'strength', label: 'Label brightness', def: 0.5, range: [0.2, 1, 0.05], show: (v) => Math.round(v * 100) + '%', help: 'How clearly the labels stand out from the picture.' },
  { id: 'tuner', label: 'Suggest the tuner', def: true, toggle: true, help: 'Shows a small button when you hold one clear note.' },
  { id: 'a4', label: 'Tuning of A4', def: 440, range: [415, 466, 1], show: (v) => v + ' Hz', help: 'The pitch that all notes are measured from. 440 Hz is the standard.' },

  { group: 'Graph' },
  { id: 'graphMs', label: 'Averaging', def: 100, notches: true, options: AVERAGING, help: 'Adds a calm line: the average over this time. The raw line stays visible. Hold the graph to get here.' },
  { id: 'holds', label: 'Peak hold', def: '10,30,180,600', many: HOLDS, help: 'Lines at the loudest level of the last seconds or minutes. Longer is fainter. Ever holds until you reset it.' },
  { id: 'holdCalm', label: 'Calmer long holds', def: true, toggle: true, help: 'Long peak hold lines follow the average, so one short click does not move them.' },

  { group: 'Recording' },
  { id: 'format', label: 'File type', def: 'mp3', options: [['mp3', 'MP3'], ['wav-png', 'WAV + PNG'], ['wav-jpg', 'WAV + JPG']], help: 'MP3 is small, with the waterfall as its cover. WAV keeps all quality, with the picture beside it.' },
  { id: 'history', label: 'Look back', def: 10, notches: true, options: [[2, '2 min'], [5, '5 min'], [10, '10 min'], [20, '20 min']], help: 'How far back you can scroll.',
    now: (s, r, bins) => t('Uses up to about {0} MB of memory.', Math.round(s.history * 60 * (2 * r + bins * 1000 / s.interval) / 1e6)) },

  { group: 'Analysis' },
  { id: 'fftSize', label: 'FFT size', def: 2048, notches: true, options: [[256, '256'], [512, '512'], [1024, '1024'], [2048, '2048'], [4096, '4096'], [8192, '8192']], analysis: true,
    help: 'How much sound is measured at a time. Larger tells pitches apart better, smaller reacts faster. Each step doubles the work.',
    now: (s, r) => t('Treble: steps of {0}, in {1}.', hz(r / s.fftSize), ms(s.fftSize / r * 1000)) },
  { id: 'decimations', label: 'Decimations', def: 4, notches: true, options: [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], analysis: true,
    help: 'Extra measurements for the bass. More shows finer bass that reacts more slowly. Each adds a little work.',
    now: (s, r) => { const b = r / Math.pow(2, s.decimations) / s.fftSize; return t('Bass: steps of {0}, in {1}.', hz(b), ms(1000 / b)); } },
  { id: 'window', label: 'Window', def: 'flat-top', options: [['blackman-harris', 'Blackman-Harris'], ['hann', 'Hann'], ['hamming', 'Hamming'], ['blackman', 'Blackman'], ['flat-top', 'Flat top'], ['rectangular', 'Rectangular']], analysis: true,
    help: 'Flat top reads levels best, Blackman-Harris separates loud from quiet, Hann draws thinner lines. All take the same work.' },
  { id: 'interval', label: 'Interval', def: 20, notches: true, options: [[10, '10 ms'], [15, '15 ms'], [20, '20 ms'], [30, '30 ms'], [50, '50 ms'], [100, '100 ms']], analysis: true,
    help: 'Time between two measurements. Longer is coarser and saves battery.', now: (s) => t('{0} times per second.', Math.round(1000 / s.interval)) },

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
const listeners = [];
export const find = (id) => DEFS.find((d) => d.id === id);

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
  const kept = JSON.parse(localStorage.getItem(KEY) || '{}');
  if (kept.pro === true && !kept.look) kept.look = 'brass'; // it was a switch before there were three
  Object.assign(settings, accept(kept));
  settings.a4 = Math.round(settings.a4); // it had halves before 2.0
} catch (e) { /* private browsing: start with the defaults */ }

export function change(values) {
  const changed = Object.keys(values).filter((k) => settings[k] !== values[k]);
  if (!changed.length) return;
  changed.forEach((k) => { settings[k] = values[k]; });
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* not kept, still applied */ }
  listeners.forEach((f) => f(changed));
}

// The value of a setting in words.
export function valueOf(d) {
  const v = settings[d.id], all = d.options || d.many;
  if (d.toggle) return v ? t('on') : t('off');
  if (all) return all.filter((o) => (d.many ? v.split(',').indexOf(o[0]) >= 0 : o[0] === v)).map((o) => t(o[1])).join(', ') || t('off');
  return d.show(v);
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
    hop: Math.max(32, Math.round(rate * s.interval / 1000)),
    peaks: { minDb: -105, clarity: 16, max: 4, holdMs: 280 }
  };
}
