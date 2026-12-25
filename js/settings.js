/* Every setting, its explanation, and where it is kept between visits. */

const hz = (v) => (v < 10 ? v.toFixed(1) : Math.round(v)) + ' Hz';
const ms = (v) => (v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms');

export const SMOOTHING = [[0, 'Off'], [24, '1/24 octave'], [12, '1/12 octave'], [6, '1/6 octave'], [3, '1/3 octave'], [1, '1 octave']];
export const RANGES = [['auto', 'Automatic'], [60, '60 dB'], [90, '90 dB'], [120, '120 dB']];
export const SPANS = [[5, '5 seconds'], [15, '15 seconds'], [30, '30 seconds'], [60, '1 minute']];
export const SCALES = [['log', 'Logarithmic'], ['linear', 'Linear'], ['notes', 'Note names']];

/*
 * what: what it means. more: what happens when you raise it. cost: performance.
 * live: a readout of the current result; r is the real sampling rate.
 */
export const DEFS = [
  { group: 'Picture' },
  { id: 'contrast', label: 'Contrast', def: 1.15, range: [0.6, 2, 0.05], show: (v) => v.toFixed(2),
    what: 'How strongly loud parts stand out from quiet ones.', more: 'Quiet sound sinks into the background.', cost: 'None.' },
  { id: 'span', label: 'Time on screen', def: 15, options: SPANS,
    what: 'How many seconds of sound fit in the waterfall.', more: 'The picture flows more slowly and you see more of the past.', cost: 'None worth noting.' },
  { id: 'scale', label: 'Frequency axis', def: 'log', options: SCALES,
    what: 'Logarithmic gives every octave the same width, as you hear it. Linear gives every hertz the same width.', cost: 'None.' },
  { id: 'range', label: 'Level range', def: 'auto', options: RANGES,
    what: 'The distance between the quietest and loudest level that is drawn, in the graph and in the colours.', more: 'Quieter details appear, with less contrast.', cost: 'None.' },
  { id: 'top', label: 'Loudest level', def: 0, range: [-80, 10, 5], show: (v) => v + ' dB', when: (s) => s.range !== 'auto',
    what: 'The level at the top of the graph. You can also drag the graph up or down.', cost: 'None.' },
  { id: 'clean', label: 'Only the waterfall', def: false, toggle: true, hidden: true },

  { group: 'Peaks and notes' },
  { id: 'circles', label: 'Peak circles', def: true, toggle: true, what: 'Circles each peak where it was found. The circles flow along with the waterfall.', cost: 'Very small.' },
  { id: 'notes', label: 'Held notes', def: true, toggle: true, what: 'Names a tone that holds its pitch, with the cents it is off. Off: every peak shows hertz.', cost: 'None.' },
  { id: 'harmonics', label: 'Harmonics', def: true, toggle: true, what: 'Labels the overtones of a held note, dimmer than the note itself.', cost: 'None.' },
  { id: 'tuner', label: 'Tuner', def: true, toggle: true, what: 'Shows the strongest held note large, with a needle for sharp or flat.', cost: 'None.' },
  { id: 'peakCount', label: 'Number of peaks', def: 6, range: [1, 20, 1], analysis: true, show: (v) => String(v),
    what: 'How many of the loudest peaks are marked at the same time.', more: 'More labels, and a busier picture.', cost: 'Very small.' },
  { id: 'clarity', label: 'Peak clarity', def: 14, range: [6, 30, 1], analysis: true, show: (v) => v + ' dB',
    what: 'How far a peak must rise above the sound around it.', more: 'Fewer, more certain peaks.', cost: 'None.' },
  { id: 'holdMs', label: 'Hold time', def: 400, range: [100, 1500, 50], analysis: true, show: ms,
    what: 'How long a pitch must stay steady before it counts as a note.', more: 'Only long notes are named. Low notes always need a little longer.', cost: 'None.' },
  { id: 'a4', label: 'Tuning of A4', def: 440, range: [415, 466, 0.5], show: (v) => v + ' Hz',
    what: 'The reference pitch for all notes and cents. Most music uses 440 Hz.', cost: 'None.' },
  { id: 'flats', label: 'Write flats', def: false, toggle: true, what: 'B♭ instead of A♯.', cost: 'None.' },

  { group: 'Response graph' },
  { id: 'graph', label: 'Response graph', def: true, toggle: true, what: 'The level of every frequency right now, above the waterfall.', cost: 'Small.' },
  { id: 'graphSize', def: 0.3, hidden: true },
  { id: 'octaves', label: 'Per-octave smoothing', def: 12, options: SMOOTHING,
    what: 'Adds up the sound in bands of a musical width. Pink noise then reads as a flat line, and a single tone still reads its true level.', more: 'Wider bands show the broad shape and hide narrow peaks.', cost: 'Very small.' },
  { id: 'graphMs', label: 'Graph calmness', def: 150, options: [[0, 'Off'], [50, 'Fast, 50 ms'], [150, 'Medium, 150 ms'], [500, 'Slow, 0.5 s'], [2000, 'Very slow, 2 s']],
    what: 'Exponential smoothing: how long the graph remembers earlier sound.', more: 'A calmer line that reacts later.', cost: 'None worth noting.' },
  { id: 'maxHold', label: 'Highest level line', def: false, toggle: true, what: 'Keeps a thin line at the highest level reached. Tap “Reset highest” in the legend to start again.', cost: 'Very small.' },
  { id: 'evenOut', label: 'Even out loudness', def: true, toggle: true, what: 'Shifts the curves of pinned sections to the same overall loudness, so you compare tone and not volume.', cost: 'None.' },

  { group: 'Analysis' },
  { id: 'rate', label: 'Sampling rate', def: 0, options: [[0, 'What the device gives'], [96000, '96 kHz'], [48000, '48 kHz'], [44100, '44.1 kHz'], [22050, '22 kHz'], [16000, '16 kHz']], restart: true,
    what: 'Snapshots of the sound per second. The highest frequency you can see is half of it.', more: 'Higher treble becomes visible, if the microphone has it.', cost: 'Rises in proportion.',
    live: (s, r) => hz(r) + ' now, so up to ' + hz(r / 2) },
  { id: 'fftSize', label: 'FFT size', def: 2048, options: [[256, '256'], [512, '512'], [1024, '1024'], [2048, '2048'], [4096, '4096'], [8192, '8192']], analysis: true,
    what: 'How many samples each look at the sound contains.', more: 'Finer frequency detail, blurrier timing.', cost: 'A little more than doubles with every step.',
    live: (s, r) => hz(r / s.fftSize) + ' detail and ' + ms(s.fftSize / r * 1000) + ' per look in the treble' },
  { id: 'decimations', label: 'Decimations', def: 4, options: [[0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5'], [6, '6']], analysis: true,
    what: 'Extra looks at half the sampling rate, a quarter, and so on, for the low notes.', more: 'Finer detail in the bass, but the bass reacts more slowly.', cost: 'One extra FFT per update for every step.',
    live: (s, r) => { const b = r / Math.pow(2, s.decimations) / s.fftSize; return hz(b) + ' detail and ' + ms(1000 / b) + ' per look in the bass'; } },
  { id: 'window', label: 'Window function', def: 'blackman-harris', options: [['blackman-harris', 'Blackman-Harris'], ['hann', 'Hann'], ['hamming', 'Hamming'], ['blackman', 'Blackman'], ['flat-top', 'Flat top'], ['rectangular', 'Rectangular']], analysis: true,
    what: 'How each slice of sound fades in and out. Blackman-Harris separates loud from quiet, Hann is balanced, flat top is the steadiest for reading levels.', cost: 'None.' },
  { id: 'interval', label: 'Transform interval', def: 20, options: [[10, '10 ms'], [15, '15 ms'], [20, '20 ms'], [30, '30 ms'], [50, '50 ms'], [100, '100 ms']], analysis: true,
    what: 'The time between two looks at the sound.', more: 'A coarser waterfall. No sound is skipped, whatever you choose.', cost: 'Falls in proportion, and saves battery.',
    live: (s) => Math.round(1000 / s.interval) + ' looks per second' },
  { id: 'smoothMs', label: 'Waterfall smoothing', def: 0, options: [[0, 'Off'], [30, '30 ms'], [80, '80 ms'], [200, '200 ms']], analysis: true,
    what: 'Exponential smoothing of the picture itself.', more: 'Softer and dreamier, with less sharp timing.', cost: 'None worth noting.' },

  { group: 'Recording and memory' },
  { id: 'format', label: 'Save as', def: 'mp3', options: [['mp3', 'MP3 with the waterfall as album art'], ['wav-png', 'High quality: WAV and PNG'], ['wav-jpg', 'High quality: WAV and JPG']],
    what: 'An MP3 is one small file that opens in Klankbeeld as a living waterfall. WAV keeps every detail, for measuring and producing.' },
  { id: 'bitrate', label: 'MP3 quality', def: 192, options: [[128, '128 kbit/s'], [192, '192 kbit/s'], [320, '320 kbit/s']], when: (s) => s.format === 'mp3',
    what: 'How much detail the MP3 keeps.', more: 'Larger files that lose less.', live: (s) => 'About ' + (s.bitrate * 60 / 8000).toFixed(1) + ' MB per minute' },
  { id: 'history', label: 'Look back', def: 10, options: [[2, '2 minutes'], [5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes']],
    what: 'How much sound you can scroll back through without recording. It stays in memory and disappears when you close the page.', more: 'Uses more memory.',
    live: (s, r, bins) => 'Up to about ' + Math.round(s.history * 60 * (2 * r + bins * 1000 / s.interval) / 1e6) + ' MB' },
  { id: 'awake', label: 'Keep the screen on', def: true, toggle: true, what: 'Stops the screen from sleeping while Klankbeeld listens, where the browser allows it.', cost: 'Uses more battery.' },

  { id: 'palette', def: 'deep-water', hidden: true },
  { id: 'device', def: '', hidden: true },
  { id: 'sink', def: '', hidden: true },
  { id: 'seenHints', def: false, hidden: true }
];

export const PRESETS = [
  { name: 'Waterfall', note: 'Balanced detail and timing', set: { fftSize: 2048, decimations: 4, window: 'blackman-harris', interval: 20, smoothMs: 0, octaves: 12, graphMs: 150 } },
  { name: 'Tuner', note: 'Finer pitch, slower', set: { fftSize: 4096, decimations: 4, window: 'blackman-harris', interval: 30, smoothMs: 0, octaves: 24, graphMs: 150, tuner: true, notes: true } },
  { name: 'Room and EQ', note: 'Calm, broad curves', set: { fftSize: 4096, decimations: 5, window: 'hann', interval: 50, smoothMs: 80, octaves: 6, graphMs: 2000 } },
  { name: 'Rhythm', note: 'Sharp timing', set: { fftSize: 1024, decimations: 2, window: 'hann', interval: 10, smoothMs: 0, octaves: 12, graphMs: 50 } }
];

const KEY = 'klankbeeld-settings';
const listeners = [];

export const settings = {};
DEFS.forEach((d) => { if (d.id) settings[d.id] = d.def; });

try {
  const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
  DEFS.forEach((d) => {
    if (!d.id || saved[d.id] === undefined || typeof saved[d.id] !== typeof d.def && d.id !== 'range') return;
    if (d.options && !d.options.some((o) => o[0] === saved[d.id])) return;
    settings[d.id] = saved[d.id];
  });
  settings.clean = false;
} catch (e) { /* private browsing: start with the defaults */ }

export function change(values) {
  const changed = Object.keys(values).filter((k) => settings[k] !== values[k]);
  if (!changed.length) return;
  changed.forEach((k) => { settings[k] = values[k]; });
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch (e) { /* not kept, still applied */ }
  listeners.forEach((f) => f(changed));
}

export function onChange(f) { listeners.push(f); }

export function resetAll() {
  const v = {};
  DEFS.forEach((d) => { if (d.id && ['palette', 'device', 'sink', 'seenHints'].indexOf(d.id) < 0) v[d.id] = d.def; });
  change(v);
}

export function cycle(id) {
  const o = DEFS.find((d) => d.id === id).options;
  const i = o.findIndex((x) => x[0] === settings[id]);
  const next = o[(i + 1) % o.length];
  change({ [id]: next[0] });
  return next[1];
}

export const needsAnalysis = (ids) => ids.some((id) => { const d = DEFS.find((x) => x.id === id); return d && d.analysis; });
export const needsRestart = (ids) => ids.some((id) => { const d = DEFS.find((x) => x.id === id); return d && d.restart; });

export function analysisConfig(rate) {
  const s = settings;
  return {
    rate: rate, fftSize: s.fftSize, decimations: s.decimations, window: s.window,
    hop: Math.max(32, Math.round(rate * s.interval / 1000)), smoothMs: s.smoothMs,
    peaks: { minDb: -105, clarity: s.clarity, max: s.peakCount, holdMs: s.holdMs }
  };
}
