/* Klankbeeld: ties the microphone, the analysis, the picture and the files together. */
import { t, setLanguage, translatePage } from './i18n.js';
import { applyLook, justBought } from './edition.js';
import { VERSION, settings as S, change, onChange, accept, exportSettings, defaultOf, needsAnalysis, needsRestart, analysisConfig, DEFS } from './settings.js';
import { getPalette, colourAt, css, wheelOf, PALETTES } from './palettes.js';
import { Take, Recording, analyse, newSegId, sourceFromBuffer, int16ToFloat, POWER } from './take.js';
import { Stage, PIN_COLOURS, centsMark, formatHz, formatDb, formatTime, loudness } from './stage.js';
import { paintBlock } from './render.js';
import { SHAPES, SOUNDS, SWEEPS } from './sounds.js';
import { Microphone, Player, TestSound, inputGain, setInputGain, audioContext, currentContext, bufferFrom, cleanName, kindOf, decode, devices, canChooseOutput, setOutput, playCheckTone, judgeCheck, CHECK, tip } from './audio.js';
import { save, download, readNotes, fitLook, fileName, clean, LABELS } from './files.js';
import { Tuner } from './tuner.js';
import { $, el, icon, setIcon, toast, tapAndHold, explainIcons, openSheet, closeSheet, openOver, closeOver, closeNote, sheetOpen, settingRow, moreOptions, settingsSheet, paletteSheet } from './ui.js';

const KB = self.KB;

let liveTake = null;      // what the microphone heard
let worker = null, sent = 0, answered = 0, load = null;
let file = null;          // { take, source, buffer, name, job } when a file is open
let recording = null;
let verdict = null;       // outcome of the filter check: { result, text }
let cutoff = false;       // the treble looks cut off
let starting = false;
const library = [];       // { kind: 'recording' | 'section', name, saved, ... }

const player = new Player(() => {
  if (player.what) testSound.stop(); // one sound at a time
  updateRoute(); updateTransport(); drawStripButtons();
});
const testSound = new TestSound(() => { updateRoute(); drawSounds(); });
const mic = new Microphone(onSamples, () => {
  if (recording) stopRecording();
  updateRoute(); updateTransport();
  // Android takes the microphone away from a page in the background.
  if (away() || performance.now() - pulse.back < 3000) { pulse.lost = true; return; }
  toast(t('The microphone was disconnected'), 4000);
});

const stage = new Stage($('picture'), {
  onLayout: placeControls,
  onHold: () => { if (file && player.what === file) player.stop(); updateLive(); },
  onSeek: () => { if (file) { file.fresh = false; updateTransport(); } },
  onRange: rangeChanged,
  onTap: tapped,
  onGraphHold: () => openSettings('graphMs')
});

/* ---------- Listening ---------- */

async function listen(deviceId) {
  if (starting) return;
  starting = true;
  if (!stage.take.length && !file) hint(t('Waiting for the microphone'));
  try {
    const rate = await mic.start(deviceId === undefined ? S.device : deviceId, S.rate);
    if (file) closeFile();
    player.stop();
    verdict = null; cutoff = false;
    if (pulse.any) pulse.any = pulse.sound = performance.now();
    const known = mic.info(), name = known ? known.name : '';
    applyGain();
    if (liveTake && liveTake.length > liveTake.eraStart) {
      // Another microphone, or the same one again: what was heard stays, after a visible break.
      if (redoing) { redoing.terminate(); redoing = null; }
      startAnalysis(liveTake.goOn(rate, name));
      if (stage.take !== liveTake) stage.setTake(liveTake, true); else goLive();
    } else {
      liveTake = new Take(rate, new Date());
      startAnalysis(0);
      stage.setTake(liveTake, true);
    }
    if (S.sink) setOutput(S.sink).catch(() => change({ sink: '' }));
    if (currentContext().state !== 'running') hint(t('Tap anywhere to start'));
    if (S.rate && Math.abs(rate - S.rate) > 1) toast(t('This device gives {0} kHz instead', rate / 1000), 3500);
  } catch (e) {
    const text = e.name === 'NotAllowedError' ? t('No microphone yet. Allow it in your browser, then tap Listen, or open a sound file.')
      : e.name === 'NotFoundError' ? t('No microphone was found. Connect one, or open a sound file.') : t('The microphone could not start: {0}', e.message);
    if (file || liveTake) toast(text, 5000); else hint(text);
  }
  starting = false;
  testSound.carryOn();
  updateRoute(); updateTransport(); updateLabels();
}

/*
 * Watching over the microphone. After a visit to another app, Chrome on Android can go on
 * with a stream of pure zeros, or with none at all, while it reports that all is well. A
 * working microphone always gives some noise. So when nothing comes in, the microphone is
 * opened again, with a new audio context, and then again at ever longer intervals. What
 * was heard stays, and a recording goes on.
 */
const pulse = { any: 0, sound: 0, back: -1e9, returning: false, lost: false, next: 0, tries: 0 };
const away = () => document.visibilityState !== 'visible';

// Nothing but zeros from a page in the background, or just back from it, is no sound:
// it would only roll the picture away.
function isAbsence(x) {
  const now = performance.now();
  pulse.any = now;
  for (let i = 0; i < x.length; i++) if (x[i] !== 0) { pulse.sound = now; pulse.tries = 0; pulse.lost = false; pulse.returning = away(); return false; }
  return away() || pulse.returning && now - pulse.back < 15000;
}

function checkPulse() {
  const now = performance.now();
  // Another microphone behind the same stream is opened anew, for its own rate and a visible
  // break. A recording is finished first.
  if (mic.swapped && !recording && !starting && !away()) { listen(mic.info().deviceId); return; }
  if (away() || starting || file || !pulse.any || !mic.stream && !pulse.lost) return;
  const quiet = now - Math.max(pulse.any, pulse.back), silent = now - Math.max(pulse.sound, pulse.back);
  if (!(pulse.lost || quiet > 1000 || silent > 1500) || now < pulse.next || pulse.tries >= 8) return;
  pulse.tries++;
  pulse.next = now + 1500 * Math.pow(1.7, pulse.tries);
  if (pulse.tries === 3) toast(t('No sound comes in. Another app may be using the microphone.'), 5000);
  reviveMic();
}
setInterval(checkPulse, 300);

async function reviveMic() {
  starting = true;
  pulse.lost = false;
  try {
    // Sound that is being played keeps its context, at first.
    const anew = !player.what || pulse.tries > 2, before = currentContext();
    if (anew) player.stop();
    const rate = await Promise.race([mic.start(S.device, S.rate, anew), new Promise((r, no) => setTimeout(() => no(new Error('no answer')), 6000))]);
    if (currentContext() !== before) player.stop();
    applyGain();
    pulse.any = pulse.sound = performance.now();
    if (!liveTake || rate !== liveTake.rate) {
      if (recording) stopRecording();
      if (redoing) { redoing.terminate(); redoing = null; }
      if (liveTake) startAnalysis(liveTake.goOn(rate, mic.info().name)); else { liveTake = new Take(rate, new Date()); startAnalysis(0); stage.setTake(liveTake, true); }
    }
    if (S.sink) setOutput(S.sink).catch(() => {});
  } catch (e) { if (!mic.stream) pulse.lost = true; }
  starting = false;
  testSound.carryOn();
  updateRoute(); updateLive();
}

// (Re)starts the analysis of the live sound from time t0, redoing what is there.
function startAnalysis(t0) {
  const c = analysisConfig(liveTake.rate);
  if (!worker) {
    worker = new Worker('js/analysis-worker.js');
    worker.onmessage = (e) => {
      answered += e.data.samples;
      if (liveTake && liveTake.addRows(e.data)) load = e.data.load;
    };
    worker.onerror = () => toast(t('The analysis stopped. Reload the page to continue.'), 6000);
  }
  const first = Math.max(liveTake.firstSample, liveTake.eraStart), from = Math.max(first, Math.round(t0 * liveTake.rate));
  // Let the long bass windows fill up with the sound from just before.
  const warm = Math.floor(Math.min(from - first, c.fftSize * Math.pow(2, c.decimations)) / c.hop);
  const seg = newSegId(), begin = from - warm * c.hop;
  liveTake.begin(seg, from / liveTake.rate, c);
  liveTake.segs[liveTake.segs.length - 1].markShift = begin / liveTake.rate;
  sent = answered = 0;
  worker.postMessage({ type: 'start', seg: seg, config: c, skip: warm });
  for (let p = begin; p < liveTake.length; p += liveTake.rate) {
    const x = int16ToFloat(liveTake.copyInt16(p, p + liveTake.rate));
    sent += x.length;
    worker.postMessage({ type: 'pcm', samples: x }, [x.buffer]);
  }
}

function firstHint() {
  if (S.seenHints >= 3 || S.clean) return; // only the waterfall: no axes to drag
  change({ seenHints: 3 });
  setTimeout(() => toast(t('Drag the axes to move and stretch them. Press and hold the waterfall to start a bookmark.'), 6000), 4000);
}

let tidy = 0;
let gain = 1, tooLoud = -1e9; // the input gain, as a factor
function applyGain() { const i = mic.info(); gain = i ? Math.pow(10, inputGain(i.name) / 20) : 1; }
function onSamples(x) {
  if (!liveTake) return;
  KB.dropGarbage(x);
  if (isAbsence(x)) return;
  if (gain !== 1) {
    let peak = 0;
    for (let i = 0; i < x.length; i++) { x[i] *= gain; if (Math.abs(x[i]) > peak) peak = Math.abs(x[i]); }
    if (peak > 1 && performance.now() - tooLoud > 20000) { tooLoud = performance.now(); toast(t('Too loud for this input gain. Lower it in the settings.'), 3500); }
  }
  if (!liveTake.length) { hint(''); firstHint(); }
  liveTake.addSamples(x);
  if (recording) recording.add(x);
  sent += x.length;
  worker.postMessage({ type: 'pcm', samples: x }, [x.buffer]);
  if (++tidy % 200 === 0) {
    liveTake.forgetBefore(liveTake.end - S.history * 60);
    if (!cutoff && tidy % 600 === 0) { cutoff = trebleMissing(); if (cutoff) updateRoute(); }
    if ((sent - answered) / liveTake.rate > 1.5) toast(t('This device cannot keep up. Try a longer transform interval in the settings.'), 4000);
  }
}

// Sound below 7 kHz but digital silence above 9 kHz points to call quality.
function trebleMissing() {
  const s = liveTake.segAt(liveTake.end), F = s.layout.freqs;
  if (liveTake.rate < 32000 || s.count * s.dt < 10) return false;
  let low = 0, high = 0;
  for (let i = Math.max(s.first, s.count - Math.round(10 / s.dt)); i < s.count; i += 5) {
    const r = Take.row(s, i);
    for (let b = 0; b < F.length; b++) {
      const v = r[0][r[1] + b];
      if (F[b] > 1000 && F[b] < 7000 && v > low) low = v;
      if (F[b] > 9000 && F[b] < 14000 && v > high) high = v;
    }
  }
  return KB.toDb(low) > -75 && KB.toDb(high) < -118;
}

onChange((ids) => {
  const has = (id) => ids.indexOf(id) >= 0;
  if (has('language')) applyLanguage();
  if (has('palette')) applyPalette();
  if (has('look')) applyLook();
  if (has('awake')) keepAwake();
  if (has('clean')) document.body.classList.toggle('clean', S.clean);
  if (has('graph') || has('graphSize') || has('clean')) stage.layout();
  if (has('hums')) placeControls();
  if (['tunerOn', 'tunerView', 'tunerWide', 'tunerTall', 'a4'].some(has)) placeControls();
  if (['clean', 'tunerOn', 'tunerView'].some(has)) nameView();
  if (has('scale') && stage.take) {
    const whole = stage.f0 <= stage.minFreq() + 21 && stage.f1 >= stage.maxFreq() * 0.99;
    if (whole) stage.resetRange(); else stage.setRange(stage.f0, stage.f1);
  }
  if (has('low') || has('high')) { if (stage.take) stage.resetRange(); }
  if (has('holds')) stage.response.resetMax();
  if (needsRestart(ids) && mic.stream) listen();
  else if (needsAnalysis(ids)) redoAnalysis();
  updateLabels();
});

function applyLanguage() {
  document.documentElement.lang = setLanguage(S.language);
  translatePage(document);
  $('noise').textContent = ''; // made anew in the new language
  if (!$('hint').hidden) hint(t('Waiting for the microphone'));
  updateRoute();
  updateLabels();
  updateTransport();
  if (sheetOpen()) openSettings('language');
}

/*
 * After a change of settings the microphone goes on at once with the new ones. What is
 * on screen is redone in the background and swapped in when it is ready, so nothing
 * waits and the picture never goes blank.
 */
let redoTimer = 0, redoing = null;
function redoAnalysis() {
  clearTimeout(redoTimer);
  redoTimer = setTimeout(() => {
    if (liveTake && mic.stream) redoLive();
    if (file) analyseFile();
  }, 160);
}

function redoLive() {
  const take = liveTake, c = analysisConfig(take.rate), to = take.length;
  if (redoing) { redoing.terminate(); redoing = null; }
  const t0 = Math.max(take.begins, take.firstSample / take.rate, to / take.rate - Math.max(60, S.span)), n = Math.floor((to - t0 * take.rate) / c.hop);
  if (n < 10) { take.cutAfter(t0); startAnalysis(t0); return; }
  startAnalysis(to / take.rate);
  const from = to - n * c.hop, warm = Math.floor(Math.min(from - take.firstSample, c.fftSize * Math.pow(2, c.decimations)) / c.hop);
  const done = new Take(take.rate), seg = newSegId(), w = redoing = new Worker('js/analysis-worker.js');
  done.begin(seg, from / take.rate, c);
  let p = from - warm * c.hop;
  done.segs[0].markShift = p / take.rate;
  // One piece at a time, which leaves the screen free in between.
  const next = () => {
    if (p >= to) {
      w.terminate();
      redoing = null;
      if (liveTake === take && done.segs[0].count) take.replace(from / take.rate, done);
      return;
    }
    const x = int16ToFloat(take.copyInt16(p, Math.min(to, p + take.rate)));
    p += take.rate;
    if (!x.length) { w.terminate(); redoing = null; return; }
    w.postMessage({ type: 'pcm', samples: x }, [x.buffer]);
  };
  w.onmessage = (e) => { if (w === redoing) { done.addRows(e.data); next(); } };
  w.onerror = () => { redoing = null; };
  w.postMessage({ type: 'start', seg: seg, config: c, skip: warm });
  next();
}


/* ---------- Files ---------- */

async function openFile(f) {
  if (!f || recording) return;
  if (f.size > 400e6) { toast(t('This file is too large to open here (400 MB at most)'), 4000); return; }
  toast(t('Opening {0}…', f.name), 20000);
  try {
    const data = await new Response(f).arrayBuffer(), notes = readNotes(data);
    const buffer = await decode(data);
    if (!buffer.length) throw new Error(t('it contains no sound'));
    mic.stop();
    player.stop();
    if (file) closeFile();
    file = { buffer: buffer, source: sourceFromBuffer(buffer), name: f.name.replace(/\.[a-z0-9]+$/i, ''), notes: notes, fresh: true, take: null,
      started: notes && notes.started ? new Date(notes.started) : new Date(f.lastModified || Date.now()) };
    if (notes && notes.settings) {
      const known = accept(notes.settings);
      const p = known.palette;
      if (p && !PALETTES.some((x) => x.id === p)) delete known.palette;
      change(known);
      clearTimeout(redoTimer);
    }
    hint('');
    analyseFile();
    toast(notes ? t('Opened as a living waterfall') : t('Opened {0}', f.name));
  } catch (e) {
    toast(t('This file could not be opened: {0}', e.message || t('unknown sound format')), 5000);
  }
  updateRoute(); updateTransport(); updateLive();
}

function analyseFile() {
  const f = file, old = f.take, take = new Take(f.source.rate, f.started);
  if (f.job && f.job.cancel) f.job.cancel();
  f.job = take;
  take.title = f.notes && f.notes.title || '';
  take.bookmarks = f.notes && f.notes.bookmarks || [];
  if (!old) f.take = take;
  const c = analysisConfig(f.source.rate);
  // At most 30,000 rows, so that long files fit in memory too.
  c.hop = Math.max(c.hop, Math.ceil(f.source.length / 30000));
  f.duration = f.source.length / f.source.rate;
  // Done again with other settings: the old picture stays until the new one is ready.
  if (!old) stage.setTake(take, false);
  let shown = 0;
  analyse(f.source, take, c, (p) => {
    if (file !== f || f.job !== take) return;
    if (old) {
      if (p < 1) return;
      const look = fitLook(take);
      f.take = stage.take = take;
      stage.waterfall.adopt(take);
      stage.base = look;
      return;
    }
    if (p - shown > 0.15 || p === 1) { stage.base = fitLook(take); shown = p; }
    if (f.fresh) stage.t = Math.min(S.span, take.end);
  }, true).done.then(() => { if (file === f) updateTransport(); }, (e) => toast(t('The analysis failed: {0}', e.message), 5000));
}

function closeFile() {
  if (!file) return;
  if (player.what === file) player.stop();
  if (file.job && file.job.cancel) file.job.cancel();
  file = null;
  stage.playing = null;
}

async function togglePlay() {
  if (!file) return;
  if (player.what === file) { stage.t = player.position(); player.stop(); stage.follow = false; return; }
  const from = file.fresh || stage.t >= file.duration - 0.1 ? 0 : stage.t;
  file.fresh = false;
  const f = file;
  await player.play(f.buffer, from, f, () => { if (file === f) { stage.t = f.take.end; stage.follow = false; updateTransport(); } });
  stage.playing = () => player.position();
  stage.follow = true;
}

/* ---------- Recording ---------- */

function toggleRecording() {
  if (recording) { stopRecording(); return; }
  if (!mic.stream || !liveTake) { listen().then(() => { if (mic.stream) toggleRecording(); }); return; }
  if (popup) popup.close();
  recording = new Recording(liveTake.rate);
  recording.take = liveTake;
  recording.t0 = liveTake.length / liveTake.rate;
  // The popup is there from the start and fills with the sound. With only the waterfall in
  // sight it waits until the recording is done.
  recording.item = { kind: 'recording', rec: recording, started: recording.started, name: '', saved: false, live: true, thumb: el('canvas', { width: 560, height: 120 }) };
  if (!S.clean) savePopup(recording.item);
  updateLabels();
}

function stopRecording() {
  const r = recording;
  recording = null;
  r.finish();
  updateLabels(); updateRoute();
  const item = r.item;
  item.live = false;
  if (r.length < r.rate * 0.2) { if (popup && popup.item === item) popup.close(); toast(t('That was too short to keep')); return; }
  r.t1 = r.t0 + r.length / r.rate;
  // Keep a small picture, in case the live view has moved on by the time it is shown.
  item.paint = () => { if (r.take.begins < r.t1) paintThumb(item.thumb, r.take, Math.max(r.t0, r.take.begins), r.t1); };
  item.paint();
  library.unshift(item);
  setTimeout(() => { item.paint(); if (popup && popup.item === item) popup.finish(); else savePopup(item); }, 60); // the last rows are still on their way
}

const wholeView = (take) => ({ f0: S.scale === 'linear' ? 0 : S.low, f1: Math.min(S.high, take.rate / 2), linear: S.scale === 'linear' });

function itemSource(item) { return item.kind === 'recording' ? item.rec : item.take; }
function itemSeconds(item) { const s = itemSource(item); return s.length / s.rate; }

// Bookmarks made while a recording ran, on the clock of that recording.
function bookmarksOf(item) {
  if (item.kind !== 'recording') return [];
  const r = item.rec;
  return library.filter((x) => x.kind === 'section' && x.from === r.take && x.t0 >= r.t0 - 0.05 && x.t1 <= r.t1 + 0.05)
    .map((x) => ({ name: nameOf(x), t0: +(x.t0 - r.t0).toFixed(3), t1: +(x.t1 - r.t0).toFixed(3) })).reverse();
}

const paintThumb = (canvas, take, t0, t1) => paintBlock(canvas, take, wholeView(take), t0, t1, stage.lut(), S.sharpness, true);

// The outline of the sound, from a look at each column, so long recordings are quick too.
async function paintWave(canvas, item) {
  const c = canvas.getContext('2d'), w = canvas.width / 2, h = canvas.height, n = itemSource(item).length, tops = [];
  // Short sounds are read in one go; of long ones a sample of each column.
  const source = itemSource(item), all = n < source.rate * 120 ? await source.read(0, n) : null;
  for (let x = 0; x < w; x++) {
    const from = Math.floor(x / w * n), size = Math.max(1, Math.ceil(n / w));
    const v = all ? all.subarray(from, from + size) : await source.read(from, Math.min(4096, size));
    let top = 0;
    for (let i = 0; i < v.length; i++) top = Math.max(top, Math.abs(v[i]));
    tops.push(top);
  }
  const loud = Math.max.apply(null, tops) || 1;
  c.fillStyle = stage.line;
  tops.forEach((v, x) => { const y = Math.max(1, v / loud * h); c.fillRect(x * 2, (h - y) / 2, 1, y); });
}

/*
 * A small popup to name, hear and save a sound. It closes by itself when left
 * alone, and then the sound stays in the library. While recording it already shows
 * what comes in, and can be given a name and tags.
 */
const POPUP_SECONDS = 30;
let popup = null;        // { close } while it is open

function savePopup(item) {
  if (popup) popup.close();
  toast('');
  const box = $('popup'), tags = new Set(item.tags || []);
  let total = itemSeconds(item), left = POPUP_SECONDS, busy = false, at = 0, last = performance.now(), over = false, dragging = false, timer = 0;
  const touch = () => { left = POPUP_SECONDS; };
  const playing = () => !item.live && player.what === item;
  const playFrom = (t) => { at = t; playItem(item, t, () => { at = 0; }); };

  const play = el('button', { type: 'button', class: 'mini', onclick: () => { if (item.live) return; if (playing()) { at = player.position(); player.stop(); } else playFrom(at > total - 0.05 ? 0 : at); } });
  const wave = el('canvas', { width: 560, height: 36 }), head = el('i'), clock = el('small');
  const view = el('div', { class: 'scrub', role: 'slider', tabIndex: 0, 'aria-label': t('Position in the sound'), 'aria-valuemin': 0, 'aria-valuemax': Math.round(total) }, [item.thumb, wave, head]);
  const spot = (e) => { const r = view.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total; };
  view.addEventListener('pointerdown', (e) => { if (item.live) return; dragging = true; view.setPointerCapture(e.pointerId); player.stop(); at = spot(e); });
  view.addEventListener('pointermove', (e) => { if (dragging) at = spot(e); });
  view.addEventListener('pointerup', () => { if (dragging) { dragging = false; playFrom(at); } });
  view.addEventListener('pointercancel', () => { dragging = false; });
  view.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!d || item.live) return;
    e.preventDefault();
    const to = Math.max(0, Math.min(total, (playing() ? player.position() : at) + d * Math.max(0.2, total / 20)));
    if (playing()) playFrom(to); else at = to;
  });

  const title = el('input', { type: 'text', value: item.title === undefined ? item.name : item.title, maxLength: 60, placeholder: t('Name'), 'aria-label': t('Name'), autocomplete: 'off' });
  const full = () => LABELS.filter((l) => tags.has(l)).map((l) => t(l)).concat(clean(title.value)).filter(Boolean).join(' ');
  const tagRow = el('div', { class: 'tags' }, LABELS.map((l) => {
    const b = el('button', { type: 'button', onclick: () => { if (tags.has(l)) tags.delete(l); else tags.add(l); mark(); } }, [t(l)]);
    const mark = () => b.setAttribute('aria-pressed', String(tags.has(l)));
    mark();
    return b;
  }));
  const formats = [['mp3', 'MP3', t('Small, with the waterfall as album art')], ['wav-png', 'WAV + PNG', t('High quality, with a PNG picture')], ['wav-jpg', 'WAV + JPG', t('High quality, with a JPG picture')]];
  const kinds = el('div', { class: 'tags' }, formats.map((f) => el('button', { type: 'button', title: f[2], onclick: () => { change({ format: f[0] }); markKind(); } }, [f[1]])));
  const markKind = () => Array.from(kinds.children).forEach((b, i) => b.setAttribute('aria-pressed', String(formats[i][0] === S.format)));
  markKind();

  const go = el('button', { type: 'button', class: 'save', onclick: async () => {
    if (item.live) { toggleRecording(); return; }
    busy = go.disabled = true;
    try {
      const files = await save({ source: itemSource(item), started: item.started, title: (item.n ? '#' + item.n + ' ' : '') + full(), section: item.section, bookmarks: bookmarksOf(item) }, S.format,
        (part, p) => { go.textContent = Math.round(p * 100) + '%'; });
      for (let i = 0; i < files.length; i++) {
        if (i) await new Promise((r) => setTimeout(r, 600)); // browsers drop downloads that come together
        download(files[i].blob, files[i].name);
      }
      item.saved = true;
      if (full()) item.name = full();
      updateCount();
      if (popup === me) me.close();
      toast(t('Saved {0}', files.map((f) => f.name).join(t(' and '))), 3500);
    } catch (e) {
      busy = go.disabled = false;
      go.textContent = t('Try again');
      toast(t('Saving failed: {0}', e.message), 5000);
    }
  } }, [t('Save')]);
  const bar = el('i', { class: 'time' });

  const listeners = [['pointerdown', touch], ['keydown', touch], ['input', touch], ['pointerenter', (e) => { over = e.pointerType === 'mouse'; }], ['pointerleave', () => { over = false; touch(); }]];
  const me = { item: item, finish: () => { total = itemSeconds(item); view.setAttribute('aria-valuemax', Math.round(total)); touch(); begin(); }, close: () => {
    popup = null;
    cancelAnimationFrame(timer);
    listeners.forEach((l) => box.removeEventListener(l[0], l[1]));
    item.title = title.value;
    item.tags = Array.from(tags);
    if (playing()) player.stop();
    box.hidden = true;
    box.textContent = '';
  } };
  listeners.forEach((l) => box.addEventListener(l[0], l[1]));

  box.textContent = '';
  [bar, el('button', { type: 'button', class: 'mini later', 'aria-label': t('Close, keep it in the library'), title: t('Later: it stays in the library'), onclick: () => leave() }, [icon('close')]),
    el('div', { class: 'hear' }, [play, view]), el('div', { class: 'named' }, [title, clock]), tagRow, el('div', { class: 'end' }, [kinds, go])].forEach((x) => box.appendChild(x));
  box.hidden = false;
  popup = me;

  // Closing keeps the sound; the picture flies to where it can be found again.
  const leave = () => {
    const live = item.live, from = item.thumb.getBoundingClientRect(), ghost = el('canvas', { width: 560, height: 120, class: 'flying' });
    ghost.getContext('2d').drawImage(item.thumb, 0, 0);
    me.close();
    if (live || item.saved) return;
    keep(item);
    updateCount();
    const to = $('marks').getBoundingClientRect();
    ghost.style.cssText = 'left:' + from.left + 'px;top:' + from.top + 'px;width:' + from.width + 'px;height:' + from.height + 'px';
    if (ghost.animate) {
      document.body.appendChild(ghost);
      ghost.animate([{ transform: 'none', opacity: 1 }, { transform: 'translate(' + (to.left + to.width / 2 - 14 - from.left) + 'px,' + (to.top + 8 - from.top) + 'px) scale(' + 28 / from.width + ')', opacity: 0.5 }],
        { duration: 650, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => ghost.remove();
    }
    toast(t('Kept in the Library, below'), 3500);
  };

  let shown = null, sketch = null;
  const begin = () => {
    box.classList.toggle('recording', !!item.live);
    play.classList.toggle('rec', !!item.live);
    shown = null;
    play.textContent = '';
    go.textContent = item.live ? t('Stop') : t('Save');
    if (item.live) { sketch = liveSketch(item, wave); play.setAttribute('aria-label', t('Recording')); return; }
    wave.getContext('2d').clearRect(0, 0, wave.width, wave.height);
    paintWave(wave, item).catch(() => { /* only decoration */ });
  };
  begin();
  const tick = (now) => {
    timer = requestAnimationFrame(tick);
    const dt = (now - last) / 1000;
    last = now;
    if (item.live) {
      head.style.left = sketch(now) * 100 + '%';
      clock.textContent = formatTime(itemSeconds(item));
      return;
    }
    if (playing()) at = player.position();
    if (shown !== playing()) { shown = playing(); setIcon(play, shown ? 'pause' : 'play'); play.setAttribute('aria-label', shown ? t('Pause') : t('Play')); }
    head.style.left = Math.min(1, at / total) * 100 + '%';
    clock.textContent = formatTime(at) + ' / ' + formatTime(total);
    view.setAttribute('aria-valuenow', Math.round(at));
    // The clock waits while the popup is in use.
    if (over || busy || dragging || shown || document.activeElement === title) left = POPUP_SECONDS; else left -= Math.min(dt, 0.5);
    bar.style.transform = 'scaleX(' + Math.max(0, left / POPUP_SECONDS) + ')';
    if (left <= 0) leave();
  };
  tick(performance.now());
}

/*
 * Draws a running recording from left to right. When the width is full, everything
 * moves up to half of it and it goes on. Returns how far it is, from 0 to 1.
 */
function liveSketch(item, wave) {
  const picture = item.thumb.getContext('2d'), W = item.thumb.width, H = item.thumb.height, lines = wave.getContext('2d');
  const r = item.rec, take = r.take, part = el('canvas', { height: H });
  let span = 12, done = 0, drawn = 0, tops = [];
  return (now) => {
    const ready = Math.max(0, Math.min(r.length / r.rate, take.end - r.t0));
    if (now - drawn > 90) {
      drawn = now;
      while (ready > span) {
        const half = el('canvas', { width: W, height: H });
        half.getContext('2d').drawImage(item.thumb, 0, 0, W / 2, H);
        picture.clearRect(0, 0, W, H);
        picture.drawImage(half, 0, 0);
        tops = tops.filter((v, i) => i % 2 === 0).map((v, i) => Math.max(v, tops[i * 2 + 1] || 0));
        done = Math.floor(done / 2);
        span *= 2;
      }
      const to = Math.floor(ready / span * W), at = (x) => r.t0 + x / W * span;
      if (to > done) {
        part.width = to - done;
        paintThumb(part, take, at(done), at(to));
        picture.drawImage(part, done, 0);
        done = to;
      }
      while (tops.length * 2 + 2 <= to) {
        const x = tops.length * 2, v = take.copyInt16(at(x) * r.rate, at(x + 2) * r.rate);
        let top = 0;
        for (let i = 0; i < v.length; i++) top = Math.max(top, Math.abs(v[i]));
        tops.push(top);
      }
      const loud = Math.max.apply(null, tops.concat(300));
      lines.clearRect(0, 0, wave.width, wave.height);
      lines.fillStyle = stage.line;
      tops.forEach((v, i) => { const y = Math.max(1, v / loud * wave.height); lines.fillRect(i * 2, (wave.height - y) / 2, 1, y); });
    }
    return Math.min(1, ready / span);
  };
}

// How many recordings wait in the library to be saved, on its button.
function updateCount() {
  const n = library.filter((x) => x.kind === 'recording' && !x.saved).length, b = $('marks');
  if (n) b.dataset.count = n; else delete b.dataset.count;
}

window.addEventListener('beforeunload', (e) => {
  if (recording || library.some((x) => x.kind === 'recording' && !x.saved)) { e.preventDefault(); e.returnValue = ''; }
});

/* ---------- Sections: select, bookmark, pin, play ---------- */

/*
 * A finished range on the waterfall is a bookmark: it is in the library at once, and
 * follows when its edges are moved. Each has a number, and a bar with its name and buttons
 * that rolls along with it.
 */
const nextNumber = () => 1 + Math.max.apply(null, [0].concat(library.map((x) => x.n || 0), stage.take.ranges.map((r) => r.n || 0)));
const nameOf = (item) => (item.n ? '#' + item.n + ' ' : '') + (item.title || item.name || t('Recording {0}', item.started.toTimeString().slice(0, 5)));

let tapHint = 0;
function tapped() {
  const now = performance.now();
  if (now < tapHint || stage.openRange || !stage.take.length) return;
  tapHint = now + 20000;
  toast(t('Press and hold to start a bookmark'), 2500);
}

function rangeChanged(r, gone) {
  updateLabels();
  if (r.open) {
    tapHint = 1e12; // they know how
    r.n = nextNumber();
    toast(t('{0} is running. Press and hold again to end it.', '#' + r.n + ' ' + t('Bookmark')), 4000);
    return;
  }
  const old = r.item, used = old && (old.saved || pinOf(old) || player.what === old);
  if (old && !used && library.indexOf(old) >= 0) library.splice(library.indexOf(old), 1);
  r.item = null;
  if (!gone) {
    // One that is pinned, saved or playing stays as it is, and this becomes another.
    if (used || !r.n) r.n = nextNumber();
    r.item = makeSection(r);
    if (r.item) {
      if (old && !used) { r.item.title = old.title; r.item.tags = old.tags; }
      keep(r.item);
      if (!old) toast(t('{0} is in the Library', nameOf(r.item)), 2500);
    }
  }
  updateCount();
}

const iconButton = (name, label, f) => { const b = el('button', { type: 'button', 'aria-label': label, title: label, onclick: f }); setIcon(b, name); return b; };
const light = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };

/*
 * The label of a bookmark, the same on the waterfall and on its pin: its sign, its name,
 * which can be typed over, its buttons, and a cross at the far side. get() gives the
 * bookmark; ready() says whether a tap on the name may change it.
 */
function makeLabel(get, buttons, cross, ready) {
  const name = el('b'), long = el('small');
  const field = el('button', { type: 'button', class: 'name', title: t('Rename'), onclick: () => {
    const item = (!ready || ready()) && get();
    if (!item) return;
    const input = el('input', { type: 'text', value: item.title || item.name, maxLength: 60, 'aria-label': t('Name'), autocomplete: 'off' });
    let open = true;
    const done = (save) => { if (!open) return; open = false; if (save) item.title = input.value.trim(); input.replaceWith(field); };
    input.addEventListener('blur', () => done(true));
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    field.replaceWith(input);
    input.focus();
    input.select();
  } }, [name]);
  cross.classList.add('cross');
  return { name: name, long: long, box: el('div', { class: 'label' }, [el('div', { class: 'top' }, [icon('mark'), field, long, cross]), el('div', { class: 'do' }, buttons)]) };
}
const pinOf = (item) => stage.pins.find((p) => p.item === item);
const flipPin = (item) => { if (pinOf(item)) unpin(pinOf(item)); else pin(item); };

const bars = new Map(); // the label of each range
function makeBar(r) {
  const item = () => r.item || (r.item = makeSection(r)), act = (name, label, f) => iconButton(name, label, () => { const i = item(); if (i) f(i); });
  const play = act('play', t('Play'), playSection), pinned = act('pin', t('Pin'), flipPin), stop = el('button', { type: 'button', class: 'stop', 'aria-label': t('End this bookmark'), title: t('End this bookmark'), onclick: () => stage.endRange() }, [el('i')]);
  // Shown by its number only, a tap picks it first.
  const bar = makeLabel(item, [play, pinned, act('save', t('Save'), (i) => { keep(i); savePopup(i); })], iconButton('close', t('Remove'), () => stage.dropRange(r)),
    () => { stage.selection = r; return !r.open && !bar.box.classList.contains('short'); });
  bar.play = play; bar.pin = pinned;
  pinned.classList.add('pinning'); // pins are not in sight in fullscreen
  bar.box.firstChild.appendChild(stop);
  $('bars').appendChild(bar.box);
  return bar;
}
// The bars roll along with the picture. Where a bookmark is too short for its buttons, only
// its number is there, until it is picked.
function placeBars() {
  const list = stage.bars, seen = new Set(list.map((b) => b.r));
  bars.forEach((bar, r) => { if (!seen.has(r)) { bar.box.remove(); bars.delete(r); } });
  list.forEach((b) => {
    const r = b.r;
    if (!bars.has(r)) bars.set(r, makeBar(r));
    const bar = bars.get(r), name = r.item ? nameOf(r.item) : '#' + r.n + ' ' + t('Bookmark'), short = !b.on && (S.clean || b.size < (stage.side ? 130 : 36)), pinned = r.item && pinOf(r.item);
    const text = short ? '#' + r.n : name, long = short ? '' : (r.t1 - r.t0).toFixed(1) + ' s', type = 'label bar' + (r.open ? ' open' : '') + (short ? ' short' : '') + (b.on ? ' on' : '');
    if (bar.name.textContent !== text) bar.name.textContent = text;
    if (bar.long.textContent !== long) bar.long.textContent = long;
    if (bar.box.className !== type) bar.box.className = type;
    setIcon(bar.play, r.item && player.what === r.item ? 'pause' : 'play');
    light(bar.pin, !!pinned);
    bar.box.style.setProperty('--pin', pinned ? pinned.colour : 'transparent');
    // Never past the end of the picture, so the cross stays in reach.
    bar.box.style.transform = 'translate(min(' + Math.round(b.x) + 'px, ' + Math.floor(stage.side ? stage.H : stage.W) + 'px - 100%),' + Math.round(b.y) + 'px) translate(0,' + (stage.side ? 0 : '-50%') + ')';
  });
}

function makeSection(s, name) {
  const from = stage.take, take = from.section(s.t0, s.t1);
  if (!take.length || !take.segs.length) { toast(t('There is no sound there yet')); return null; }
  // During a recording, times count from its start: that is the file they end up in.
  const base = recording && from === recording.take && s.t0 >= recording.t0 ? recording.t0 : 0, start = Math.max(0, s.t0 - base), stop = s.t1 - base;
  const item = { kind: 'section', n: s.n || nextNumber(), from: from, t0: s.t0, t1: s.t1, take: take, section: [start, stop], started: base ? recording.started : from.started, saved: false };
  item.name = name || t('Bookmark');
  item.thumb = el('canvas', { width: 560, height: 120 });
  paintThumb(item.thumb, take, 0, take.end);
  return item;
}
function keep(item) { if (library.indexOf(item) < 0) library.unshift(item); }

function pin(item) {
  keep(item);
  if (pinOf(item)) return;
  if (stage.pins.length >= 5) { toast(t('Five sections is the most that fit. Unpin one first.'), 3000); return; }
  const colour = PIN_COLOURS.find((c) => !stage.pins.some((p) => p.colour === c)), average = item.take.average();
  const canvas = el('canvas'), head = el('div', { class: 'head', hidden: true });
  const p = { item: item, colour: colour, average: average, loudness: loudness(average), line: true, canvas: canvas, head: head, key: '' };
  p.play = iconButton('play', t('Play'), () => playSection(item));
  p.show = iconButton('line', t('Its line on the graph'), () => {
    p.line = !p.line;
    if (p.line) change({ graph: true });
    toast(p.line ? t('{0} is on the graph', nameOf(item)) : t('{0} is off the graph', nameOf(item)));
  });
  // Measured from this pin: the others, or else the sound itself.
  p.compare = iconButton('delta', t('Difference with this pin'), () => {
    stage.zero = stage.zero === p ? null : p;
    if (stage.zero) change({ graph: true });
    toast(stage.zero ? t('The graph shows the difference with {0}', nameOf(item)) : t('The graph shows the sound again'));
  });
  const unpinning = iconButton('pin', t('Unpin'), () => unpin(p));
  light(unpinning, true);
  const label = makeLabel(() => item, [p.play, unpinning, iconButton('save', t('Save'), () => savePopup(item)), p.show, p.compare], iconButton('close', t('Unpin'), () => unpin(p)));
  p.name = label.name;
  p.box = el('div', { class: 'strip' }, [canvas, head, label.box]);
  p.box.style.setProperty('--pin', colour);
  stage.pins.push(p);
  $('strips').appendChild(p.box);
  updateLabels();
  stage.resize();
}
function unpin(p) {
  if (player.what === p.item) player.stop();
  stage.pins.splice(stage.pins.indexOf(p), 1);
  if (stage.zero === p) stage.zero = null;
  p.box.remove();
  updateLabels();
  stage.resize();
}

async function playSection(item) {
  if (player.what === item) player.stop(); else await playItem(item, 0);
}
async function playItem(item, from, onEnd) {
  await audioContext();
  if (!item.buffer) item.buffer = bufferFrom(await itemSource(item).read(0, itemSource(item).length), itemSource(item).rate);
  const buffer = item.buffer;
  await player.play(buffer, Math.min(from, buffer.duration - 0.01), item, () => { item.buffer = null; if (onEnd) onEnd(); });
}

function drawStripButtons() {
  stage.pins.forEach((p) => setIcon(p.play, player.what === p.item ? 'pause' : 'play'));
  shelf.forEach((x) => setIcon(x.play, player.what === x.item ? 'pause' : 'play'));
}

let stripTime = 0;
function drawStrips(now) {
  stage.pins.forEach((p) => {
    const on = player.what === p.item, name = nameOf(p.item);
    if (p.name.textContent !== name) p.name.textContent = name;
    p.head.hidden = !on;
    light(p.show, p.line);
    light(p.compare, stage.zero === p);
    if (!on) return;
    const part = player.position() / player.length;
    p.head.style.top = stage.side ? 0 : (1 - part) * 100 + '%';
    p.head.style.left = stage.side ? part * 100 + '%' : 0;
  });
  if (now - stripTime < 90) return;
  const d = stage.dpr, v = stage.view, width = (p) => Math.round(p.box.clientWidth * d);
  const lut = stage.lut();
  // One strip at a time keeps zooming smooth.
  const p = stage.pins.find((q) => q.key !== [v.f0, v.f1, v.linear, width(q), q.box.clientHeight, stage.lutKey, S.sharpness, stage.side].join('|'));
  if (!p) return;
  stripTime = now;
  p.key = [v.f0, v.f1, v.linear, width(p), p.box.clientHeight, stage.lutKey, S.sharpness, stage.side].join('|');
  p.canvas.width = width(p);
  p.canvas.height = Math.max(1, Math.round(p.canvas.clientHeight * d));
  paintBlock(p.canvas, p.item.take, v, 0, p.item.take.end, lut, S.sharpness, stage.side);
}

let shelf = []; // the sounds in the library while it is open: { item, play, head }
function drawShelf() {
  shelf.forEach((x) => { const on = player.what === x.item; x.head.hidden = !on; if (on) x.head.style.left = player.position() / player.length * 100 + '%'; });
}

function librarySheet() {
  const body = el('div', { class: 'compact library' });
  const list = () => {
    body.textContent = '';
    shelf = [];
    const marks = file && file.take ? file.take.bookmarks : [];
    if (marks.length) {
      body.appendChild(el('h3', {}, [t('Bookmarks in this file')]));
      marks.forEach((m) => body.appendChild(el('div', { class: 'item' }, [
        el('button', { type: 'button', class: 'what', onclick: () => { closeSheet(); stage.lookBack(m.t1); } }, [el('b', {}, [m.name]), el('small', {}, [t('{0} to {1}', formatTime(m.t0), formatTime(m.t1))])]),
        el('button', { type: 'button', class: 'act', onclick: () => { const i = makeSection(m, m.name.replace(/^#\d+ /, '')); if (i) { pin(i); closeSheet(); } } }, [t('Pin')])])));
    }
    // Each sound with its picture and outline: play it, or tap the picture to hear it from there.
    const card = (x) => {
      const play = el('button', { type: 'button', class: 'icon', 'aria-label': t('Play {0}', nameOf(x)), onclick: () => playSection(x) }), head = el('i', { hidden: true });
      setIcon(play, player.what === x ? 'pause' : 'play');
      if (!x.wave) { x.wave = el('canvas', { width: 560, height: 36 }); paintWave(x.wave, x).catch(() => { /* only decoration */ }); }
      const view = el('div', { class: 'view', onclick: (e) => { const r = view.getBoundingClientRect(); playItem(x, Math.max(0, Math.min(0.99, (e.clientX - r.left) / r.width)) * itemSeconds(x)); } }, [x.thumb, x.wave, head]);
      shelf.push({ item: x, play: play, head: head });
      const pinned = pinOf(x), state = x.saved ? t(', saved') : x.kind === 'recording' ? t(', not saved yet') : '';
      return el('div', { class: 'sound' }, [
        el('div', { class: 'item' }, [
          el('button', { type: 'button', class: 'what', 'aria-label': t('Open {0}', nameOf(x)), onclick: () => { closeSheet(); savePopup(x); } }, [el('b', {}, [nameOf(x)]), el('small', {}, [formatTime(itemSeconds(x)) + state])]),
          x.kind === 'section' ? el('button', { type: 'button', class: 'act', onclick: () => { flipPin(x); list(); } }, [pinned ? t('Unpin') : t('Pin')]) : null,
          el('button', { type: 'button', class: 'act', onclick: () => { closeSheet(); savePopup(x); } }, [t('Save')]),
          el('button', { type: 'button', class: 'icon', 'aria-label': t('Remove'), onclick: () => remove(x) }, [icon('close')])]),
        el('div', { class: 'listen' }, [play, view])]);
    };
    const group = (title, kind) => {
      const items = library.filter((x) => x.kind === kind);
      if (!items.length) return;
      body.appendChild(el('h3', {}, [title]));
      items.forEach((x) => body.appendChild(card(x)));
    };
    group(t('Recordings'), 'recording');
    group(t('Bookmarks'), 'section');
    if (!body.children.length) body.appendChild(el('p', {}, [t('Recordings and bookmarks of this visit appear here. To bookmark a stretch of sound, press and hold the waterfall where it starts. Press and hold again to end it, or drag right away to cover a stretch.')]));
    else body.appendChild(el('p', {}, [t('Tap a name to rename or save it. What you do not save disappears when you close the page.')]));
  };
  const remove = (x) => {
    if (x.kind === 'recording' && !x.saved && !x.sure) { x.sure = true; toast(t('Not saved yet. Tap again to remove it for good.'), 3500); setTimeout(() => { x.sure = false; }, 3500); return; }
    if (player.what === x) player.stop();
    const p = pinOf(x), r = x.from && x.from.ranges.find((q) => q.item === x);
    if (p) unpin(p);
    if (library.indexOf(x) >= 0) library.splice(library.indexOf(x), 1);
    if (r) { r.item = null; x.from.ranges = x.from.ranges.filter((q) => q !== r); if (stage.selection === r) stage.selection = null; }
    updateCount();
    list();
  };
  list();
  openSheet(t('Library'), body, { onClose: () => { shelf = []; } });
}

/* ---------- Sound in and out ---------- */

function inputState() {
  const i = mic.info();
  if (!i) return null;
  let state = i.on.length ? 'filtered' : i.unknown.length ? 'unknown' : 'unfiltered';
  let why = i.on.length ? t('The browser reports that it applies {0}.', i.on.join(t(' and ')))
    : i.unknown.length ? t('The browser does not say whether it applies {0}. The check below tells you more.', i.unknown.join(t(' or ')))
      : t('The browser reports no echo cancellation, noise reduction or automatic gain. The system or the microphone itself could still do something, which the check below can hear.');
  if (cutoff || i.deviceRate && i.deviceRate <= 16000) { state = 'filtered'; why = t('There is no treble at all in this sound, which points to a call-quality connection.'); }
  if (verdict && verdict.result === 'filtered') { state = 'filtered'; why = verdict.text; }
  if (verdict && verdict.result === 'clean' && state === 'unknown') { state = 'unfiltered'; why = verdict.text; }
  return Object.assign(i, { state: state, why: why });
}

function updateRoute() {
  const dot = $('route-dot'), i = inputState(), playing = testSound.kind ? soundPlaying() : player.what ? t('playing') : t('silent');
  dot.className = '';
  let text = t('Not listening');
  if (file) text = t('In: {0}', file.name);
  else if (i) { text = t('In: {0}', i.name + (inputGain(i.name) ? ', ' + formatDb(inputGain(i.name), true) : '') + ', ' + +(i.rate / 1000).toFixed(1) + ' kHz, ' + t(i.state)); dot.className = i.state === 'unfiltered' ? 'good' : i.state === 'filtered' ? 'warn' : ''; }
  // What sounds goes first, so that a narrow screen shows it too.
  $('route-text').textContent = testSound.kind || player.what ? t('Out: {0}. {1}', playing, text) : t('{0}. Out: {1}', text, playing);
}

// The microphone, its gain and its rate, as rows for the settings and for the sheet below.
function inputRows(changed) {
  const box = el('div'), rates = DEFS.find((x) => x.id === 'rate').options;
  const show = async () => {
    const d = await devices().catch(() => ({ inputs: [] })), now = inputState(), kinds = { bluetooth: 'Bluetooth', 'built-in': t('Built in'), external: t('External') };
    // What the browser really does with a new rate is known a little later.
    const done = () => { if (box.isConnected) (changed || show)(); };
    const pick = (what, label, on, values) => el('button', { type: 'button', disabled: !!recording, 'aria-pressed': String(on), onclick: () => { change(values); toast(what + ': ' + label); if (values.device !== undefined) listen(values.device).then(done); else setTimeout(done, 700); } }, [label]);
    box.textContent = '';
    if (d.inputs.length) box.appendChild(settingRow(t('Microphone'), () => (recording ? t('You can change the microphone when the recording has stopped.') : t('Where the sound comes from. What is already on screen stays when you switch.')),
      el('div', { class: 'tags' }, d.inputs.map((x) => { const name = cleanName(x.label), kind = kinds[kindOf(x.label)]; return pick(t('Microphone'), kind ? name + ', ' + kind : name, !!now && now.deviceId === x.deviceId, { device: x.deviceId }); }))));
    if (now) {
      const say = () => formatDb(inputGain(now.name), true), out = el('output', {}, [say()]);
      box.appendChild(settingRow(t('Input gain'), () => t('Makes this microphone louder or softer in this browser. It never changes by itself.'),
        el('span', { class: 'set slide' }, [out, el('input', { type: 'range', min: '-12', max: '40', step: '1', value: String(inputGain(now.name)), 'aria-label': t('Input gain'), oninput: (e) => { setInputGain(now.name, +e.target.value); applyGain(); out.textContent = say(); updateRoute(); toast(t('Input gain') + ': ' + say()); } })])));
    }
    box.appendChild(settingRow(t('Sampling rate'), () => t('Half of it is the highest frequency you can see: 48 kHz reaches 24 kHz.'), el('div', { class: 'tags' }, rates.map((r) => pick(t('Sampling rate'), t(r[1]), r[0] === S.rate, { rate: r[0] })))));
    if (!changed) box.appendChild(moreOptions(() => routeSheet(true)));
  };
  show();
  return box;
}

// Over the settings it leaves out the rows that are there already.
async function routeSheet(over) {
  const body = el('div', { class: 'compact' }), i = inputState();
  const d = await devices().catch(() => ({ outputs: [] }));
  if (over && !sheetOpen()) return;
  body.appendChild(el('h3', {}, [t('In')]));
  if (file) body.appendChild(el('p', {}, [t('Reading the file {0}. The microphone is off.', file.name)]));
  else if (!i) body.appendChild(el('p', {}, [t('The microphone is off.')]));
  if (!over) body.appendChild(inputRows(() => routeSheet()));
  if (!mic.stream) body.appendChild(el('div', { class: 'choices' }, [el('button', { type: 'button', onclick: () => { closeSheet(); listen(); } }, [t('Listen to the microphone')])]));
  if (i) {
    body.appendChild(el('p', { class: 'live' }, [+(i.rate / 1000).toFixed(1) + ' kHz, ' + t(i.state)]));
    body.appendChild(el('p', {}, [i.why]));
    if (i.kind === 'bluetooth' || i.state !== 'unfiltered') body.appendChild(el('p', {}, [t('Tip: {0}', tip(i.kind))]));
    body.appendChild(el('h3', {}, [t('Is my sound unfiltered?')]));
    const out = el('p', {}, [checkText()]);
    const go = el('button', { type: 'button', disabled: !!recording, onclick: () => runCheck(go, out) }, [t('Start the check, with a beep')]);
    body.appendChild(out);
    body.appendChild(el('div', { class: 'choices' }, [go]));
  }
  body.appendChild(el('h3', {}, [t('Out')]));
  body.appendChild(el('p', {}, [player.what ? t('Klankbeeld is playing sound now.') : t('Klankbeeld is silent. It only makes sound when you play something back or run the check.')]));
  if (canChooseOutput() && d.outputs.length) {
    body.appendChild(el('div', { class: 'choices' }, d.outputs.map((x) => {
      const b = el('button', { type: 'button', onclick: () => setOutput(x.deviceId).then(() => { change({ sink: x.deviceId }); routeSheet(over); toast(t('Out') + ': ' + cleanName(x.label)); }, () => toast(t('That output cannot be used'))) }, [cleanName(x.label)]);
      if ((S.sink || 'default') === x.deviceId) b.className = 'on';
      return b;
    })));
  } else body.appendChild(el('p', {}, [t('This browser always uses the output chosen in your system settings.')]));
  (over ? openOver : openSheet)(t('Sound in and out'), body);
}

const checkText = () => t('This beeps for about {0} seconds: a loud tone and a soft one, to hear what the microphone makes of them. Use the speaker, in a quiet room. A second click stops it.', Math.round(CHECK.loud + CHECK.soft));
let checking = null, silentFrom = 0; // the check that is beeping now, and when the last sound stopped
async function runCheck(button, out) {
  if (checking && checking.button === button) { checking = null; return; }
  if (!liveTake || !mic.stream) return;
  const turn = checking = { button: button };
  if (player.what || testSound.kind) silentFrom = performance.now();
  player.stop();
  testSound.stop();
  button.textContent = t('Stop the beep');
  // The tone is compared with the second before it, which has to be quiet.
  await new Promise((r) => setTimeout(r, Math.max(0, silentFrom + 1500 - performance.now())));
  const take = liveTake, t0 = take.end;
  // Closing the sheet stops it too.
  const heard = await playCheckTone(() => checking === turn && button.isConnected && !!mic.stream);
  silentFrom = performance.now();
  if (heard) await new Promise((r) => setTimeout(r, 400));
  if (!heard || checking !== turn) {
    if (checking === turn) checking = null;
    if (!checking) { button.textContent = t('Start the check, with a beep'); out.textContent = checkText(); }
    return;
  }
  checking = null;
  // The highest tone level near the check frequency, averaged over a stretch.
  verdict = judgeCheck((a, b) => {
    let sum = 0, n = 0;
    for (let t = t0 + a; t < t0 + b; t += 0.04) {
      const s = take.segAt(t);
      if (t < take.begins) continue;
      const r = Take.row(s, Take.rowIndex(s, t)), F = s.layout.freqs;
      let best = 0;
      for (let k = 0; k < F.length; k++) if (Math.abs(F[k] - CHECK.f) < 40) best = Math.max(best, POWER[r[0][r[1] + k]]);
      sum += best; n++;
    }
    return 10 * Math.log10(sum / Math.max(1, n) + 1e-13);
  });
  updateRoute();
  out.textContent = verdict.text + (verdict.result === 'filtered' ? ' ' + tip(mic.info() ? mic.info().kind : '') : '');
  button.textContent = t('Check again');
}

/* ---------- Controls on the picture ---------- */

function placeControls() {
  const g = stage.graphH, top = stage.wfTop, W = stage.W, H = stage.H;
  document.body.classList.toggle('side', stage.side);
  placeTuner();
  // Each handle covers a part of the picture, given in u and v (see stage.js).
  const cover = (id, u0, v0, u1, v1) => {
    const a = stage.spot(u0, v0), b = stage.spot(u1, v1), style = $(id).style;
    style.left = Math.min(a.x, b.x) + 'px'; style.top = Math.min(a.y, b.y) + 'px';
    style.width = Math.abs(a.x - b.x) + 'px'; style.height = Math.abs(a.y - b.y) + 'px';
  };
  cover('axis-db', 0, 0, stage.side ? 26 : 40, Math.max(0, g));
  cover('axis-hz', 0, g, W, top);
  cover('axis-time', 0, top, stage.side ? 26 : 40, H);
  cover('divider', W / 2 - 44, top, W / 2 + 44, Math.min(H, top + 26));
  // On a wide screen the graph is a column; its chips stay on it.
  const edge = Math.max(stage.spot(0, 0).x, stage.spot(0, g).x);
  $('reset-max').style.right = stage.side ? H - edge + 8 + 'px' : '';
  $('corner').style.maxHeight = stage.side ? '' : Math.max(42, stage.wfH - (S.hums ? 46 : 12)) + 'px';
  updateLabels();
}

function updateLabels() {
  updateCount();
  stage.chip = !!stage.graphH && S.holds.indexOf('ever') >= 0;
  $('reset-max').hidden = !stage.chip;
  $('axis-db').hidden = !stage.graphH;
  document.body.classList.toggle('hums', S.hums);
  $('piece').classList.toggle('on', !!stage.openRange);
  $('notes').classList.toggle('on', S.notes);
  $('notes').setAttribute('aria-pressed', String(S.notes));
  $('tune').classList.toggle('on', S.tunerOn);
  $('tune').setAttribute('aria-pressed', String(S.tunerOn));
  $('tune').setAttribute('aria-label', S.tunerOn ? tunerKind() : t('Tuner'));
  $('hums').classList.toggle('on', S.hums);
  $('hums').setAttribute('aria-pressed', String(S.hums));
  ['record', 'take'].forEach((id) => {
    $(id).classList.toggle('on', !!recording);
    $(id).setAttribute('aria-label', recording ? t('Stop recording') : t('Record'));
  });
  if (!recording) $('take').lastChild.textContent = '';
  $('open').disabled = !!recording;
  $('graph').classList.toggle('on', S.graph);
  $('graph').setAttribute('aria-pressed', String(S.graph));
  updateLive();
}

function updateLive() {
  const button = $('freeze'), text = button.querySelector('span');
  $('live').hidden = !!file || stage.follow && !stage.behind || !stage.take;
  if (file || !mic.stream && !starting) { text.textContent = t('Listen'); setIcon(button, 'mic'); button.classList.remove('on'); } else {
    text.textContent = stage.follow ? t('Freeze') : t('Frozen'); setIcon(button, 'pause'); button.classList.toggle('on', !stage.follow);
  }
}

function goLive() {
  stage.follow = true;
  stage.behind = 0;
  if (liveTake) stage.t = liveTake.end;
  updateLive();
}

function updateTransport() {
  $('transport').hidden = !file;
  if (!file) return;
  setIcon($('play'), player.what === file ? 'pause' : 'play');
  $('play').setAttribute('aria-label', player.what === file ? t('Pause') : t('Play'));
  const at = file.fresh ? 0 : Math.min(stage.t, file.duration);
  if (document.activeElement !== $('seek') || player.what === file) $('seek').value = file.duration ? at / file.duration * 1000 : 0;
  $('clock').textContent = formatTime(at) + ' / ' + formatTime(file.duration);
}

function applyPalette() {
  stage.setPalette();
  const p = getPalette(S.palette), root = document.documentElement.style, at = (x) => colourAt(p, x);
  root.setProperty('--paper', css(at(0)));
  root.setProperty('--ink', stage.ink);
  root.setProperty('--veil', stage.halo);
  root.setProperty('--accent', css(at(p.light ? 0.62 : 0.76)));
  root.setProperty('--note', p.note);
  root.setProperty('--panel', p.light ? css(at(0.05)) : css(at(0.09)));
  document.documentElement.style.colorScheme = p.light ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]').content = css(at(0));
  $('palette-chip').style.background = wheelOf(p);
  document.body.classList.toggle('light', !!p.light);
}

const tuner = new Tuner($('tuner-picture'), stage);

// Over the end of the waterfall, unless it was put somewhere else.
const tunerPitch = $('tuner-pitch').querySelector('input'), pitchDef = DEFS.find((d) => d.id === 'a4');
['min', 'max', 'step'].forEach((k, i) => { tunerPitch[k] = pitchDef.range[i]; });
const tunerKind = () => (S.tunerView === 'notes' ? t('Tuner: twelve notes') : t('Tuner: dial'));
const GAP = 14; // between the tuner and what is around it
const tunerPlace = () => (stage.side ? 'tunerWide' : 'tunerTall');
// The box of the tuner in the picture: { x, y, w, h }.
function tunerBox() {
  const side = stage.side, W = side ? stage.H : stage.W, H = side ? stage.W : stage.H, kept = S[tunerPlace()].split(' ').map(Number);
  if (kept.length === 4 && kept.every((v) => v >= 0 && v <= 1) && kept[2] && kept[3]) return fitTuner({ x: kept[0] * W, y: kept[1] * H, w: kept[2] * W, h: kept[3] * H });
  // Only the waterfall: the buttons go away, so it can use their place.
  const low = S.clean ? GAP + Math.max(0, (parseFloat(getComputedStyle($('corner')).bottom) || 0) - 6) : side ? 62 : GAP;
  if (side) { const w = Math.min(W / 2, stage.wfH - 2 * GAP); return fitTuner({ x: W - GAP - w, y: 18, w: w, h: H - 18 - low }); }
  const small = W < 600, edge = small ? 12 : Math.max(66, W * 0.09), h = H / 2;
  return fitTuner({ x: edge, y: H - low - h, w: W - edge - (small && !S.clean ? 56 : edge), h: h });
}
const leastWide = () => (stage.side ? 320 : 240);
// Not too small to read, and never out of the picture.
function fitTuner(b) {
  const W = stage.side ? stage.H : stage.W, H = stage.side ? stage.W : stage.H, w = Math.min(W - 8, Math.max(leastWide(), b.w)), h = Math.min(H - 8, Math.max(170, b.h));
  return { x: Math.max(4, Math.min(W - 4 - w, b.x)), y: Math.max(4, Math.min(H - 4 - h, b.y)), w: w, h: h };
}
function placeTuner() {
  const box = $('tuner'), side = stage.side, b = tunerBox();
  if (box.hidden === S.tunerOn) tuner.reset();
  box.hidden = !S.tunerOn;
  document.body.classList.toggle('tuning', S.tunerOn);
  Object.assign(box.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
  // At the end of the waterfall, the labels there move aside.
  const far = stage.H - (side ? b.x + b.w : b.y + b.h), wide = (side ? b.h : b.w) / stage.W;
  stage.covered = S.tunerOn && far < 70 && wide > 0.6 ? stage.H - (side ? b.x : b.y) : 0;
  document.body.style.setProperty('--tuner', (side || !stage.covered ? 92 : stage.covered) + 'px');
  // The notes at the bottom keep clear of the buttons.
  const c = $('corner').getBoundingClientRect(), r = box.getBoundingClientRect(), under = S.clean && S.tunerOn && c.left < r.right && c.right > r.left && c.bottom > r.bottom - 30 && c.top < r.bottom;
  $('tuner-foot').style.paddingRight = under ? r.right - c.left + 2 + 'px' : '';
  $('tuner-foot').style.paddingLeft = side && S.tunerView === 'notes' ? tuner.sizes(b.h / 12, true).head + 7 + 'px' : '';
  $('tune-kind').textContent = !S.tunerOn ? '' : S.tunerView === 'notes' ? '12' : 'D';
  tunerPitch.value = S.a4;
  $('tuner-pitch').querySelector('output').textContent = S.a4 + ' Hz';
  $('tuner-a4').textContent = 'A4 = ' + S.a4;
  $('tuner-kind').textContent = tunerKind();
}
function showPitch(open) {
  $('tuner-pitch').hidden = !open;
  $('tuner-a4').setAttribute('aria-expanded', String(open));
}
// What to say when the tuner opens, changes or goes.
function setTuner(view) {
  change(view ? { tunerOn: true, tunerView: view } : { tunerOn: false });
  offer.end = 0;
  offer.next = performance.now() + 120000; // it was just used, so it need not be offered
  offer.ignored = 0;
  $('offer').hidden = true;
  showPitch(false);
  toast(!view ? t('Tuner hidden') : view === 'notes' ? t('Twelve note tuner opened') : t('Dial tuner opened'), 1200);
}

// The sound for the tuner: what is heard, or the open file.
let fileSound = null;
function soundOnScreen() {
  const take = stage.take;
  if (take === liveTake && take) return { rate: take.rate, read: (from, n) => {
    const out = new Float32Array(n), a = Math.max(from, take.firstSample), x = take.copyInt16(a, from + n);
    for (let i = 0; i < x.length; i++) out[a - from + i] = x[i] / 32767;
    return out;
  } };
  if (!file || take !== file.take) return null;
  if (!fileSound || fileSound.of !== file.buffer) {
    const b = file.buffer, all = [];
    for (let c = 0; c < b.numberOfChannels; c++) all.push(b.getChannelData(c));
    fileSound = { of: b, rate: b.sampleRate, read: (from, n) => {
      const out = new Float32Array(n);
      all.forEach((x) => { for (let i = Math.max(0, -from); i < n && from + i < x.length; i++) out[i] += x[from + i] / all.length; });
      return out;
    } };
  }
  return fileSound;
}

/*
 * One clear note that is held for a while brings up a small button that offers the tuner.
 * It goes away by itself. Who leaves it alone sees it again after five minutes at the
 * earliest, and after the second time not any more.
 */
const offer = { since: 0, seen: 0, name: '', end: 0, next: 0, ignored: 0 };
function offerTuner(now) {
  const box = $('offer');
  if (offer.end) {
    if (now < offer.end && S.tuner && !S.clean) return;
    offer.end = 0;
    offer.next = now + 300000;
    offer.ignored++;
    box.hidden = true;
  }
  const n = S.tuner && !S.clean && !popup && !sheetOpen() && offer.ignored < 2 && now > offer.next ? stage.tunerNote(true) : null;
  if (!n) { if (now - offer.seen > 250) offer.since = 0; return; }
  offer.seen = now;
  if (!offer.since || n.name !== offer.name) { offer.since = now; offer.name = n.name; }
  if (now - offer.since < 600) return;
  offer.since = 0;
  offer.end = now + 7000;
  box.textContent = '';
  box.appendChild(document.createTextNode(t('Open the tuner?')));
  box.appendChild(el('b', {}, [n.name]));
  box.hidden = false;
}

function updateTuner(now) {
  if (S.tunerOn) tuner.frame(now, soundOnScreen()); else offerTuner(now);
}

/* ---------- Buttons ---------- */

function info() {
  const t = file ? file.take : liveTake, rate = t ? t.rate : 48000;
  return { rate: rate, bins: KB.makeLayout(rate, S.fftSize, S.decimations).bins, load: mic.stream ? load : null };
}
function openSettings(focus) {
  const s = settingsSheet(info, focus, { copy: copySettings, save: saveSettings, load: () => $('settings-file').click(), fit: fitBrightness, palettes: () => openPalettes(true), input: () => inputRows() });
  openSheet(t('Settings'), s.body, { onClose: s.stop, dock: true });
  if (s.target) s.target.scrollIntoView({ block: 'center' });
}

// Shifts the colour curve so that the sound on screen sits well in the colour curve.
function fitBrightness() {
  const take = stage.take, from = Math.max(take.begins, stage.t - S.span);
  if (stage.t - from < 1) { toast(t('Nothing to look at yet')); return; }
  const want = fitLook(take.section(from, stage.t));
  if (stage.base) { stage.base = want; change({ brightness: 0 }); } else change({ middle: Math.round(want.mid), brightness: 0 });
}

function settingsText() {
  return JSON.stringify({ app: 'Klankbeeld settings', version: VERSION, settings: exportSettings(), view: { f0: Math.round(stage.f0), f1: Math.round(stage.f1) },
    screen: { width: innerWidth, height: innerHeight, scale: window.devicePixelRatio }, sound: { rate: info().rate }, browser: navigator.userAgent }, null, 2);
}
function saveSettings() { download(new Blob([settingsText()], { type: 'application/json' }), fileName(new Date(), 'settings') + '.json'); }
function copy(text, done, failed) {
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(done), failed); else failed();
}
function copySettings() {
  copy(settingsText(), t('Settings copied. Paste them anywhere.'), () => { saveSettings(); toast(t('Copying is not allowed here, so it was saved as a file'), 3500); });
}
async function loadSettings(f) {
  try {
    const all = JSON.parse(await new Response(f).text()), v = accept(all.settings || all);
    if (v.palette && !PALETTES.some((p) => p.id === v.palette)) delete v.palette;
    if (!Object.keys(v).length) throw new Error('no settings');
    change(v);
    if (all.view && all.view.f1 > all.view.f0) stage.setRange(+all.view.f0, +all.view.f1);
    if (sheetOpen()) openSettings();
    toast(t('Settings loaded'));
  } catch (e) { toast(t('That file holds no Klankbeeld settings'), 3500); }
}

// The steady tones of the sound on screen, as a list from low to high.
function humSheet() {
  const list = stage.steadyList(), body = el('div', { class: 'compact' });
  const cells = (h) => [{ hum: t('Tone'), peak: t('Peak'), dip: t('Trough') }[h.kind], formatHz(h.f), h.kind === 'hum' ? KB.note(h.f, S.a4).name + ' ' + centsMark(h.cents) : 'Q ' + h.q.toFixed(1), (h.gain > 0 ? '+' : '−') + Math.abs(Math.round(h.gain)) + ' dB'];
  body.appendChild(el('p', {}, [list.length ? t('Tones that are always there, broad peaks and troughs, in the sound now on screen. A higher Q is narrower.') : t('None found yet. It takes about ten seconds of sound.')]));
  if (list.length) {
    body.appendChild(el('table', { class: 'tones' }, [el('tr', {}, ['', 'Hz', t('Note') + ' / Q', t('Stands out')].map((s) => el('th', {}, [s])))].concat(list.map((h) => el('tr', {}, cells(h).map((s) => el('td', {}, [s])))))));
    body.appendChild(el('div', { class: 'choices' }, [el('button', { type: 'button',
      onclick: () => copy(list.map((h) => cells(h).join('\t')).join('\n'), t('List copied'), () => toast(t('Copying is not allowed here'))) }, [t('Copy list')])]));
  }
  openSheet(t('Peaks and troughs'), body, { low: true });
}

function openPalettes(over) {
  const take = stage.take, t1 = stage.t, t0 = Math.max(take.begins, t1 - S.span);
  (over ? openOver : openSheet)(t('Colours'), paletteSheet({ take: t1 - t0 > 0.5 ? take : null, view: stage.view, t0: t0, t1: t1, look: stage.look(), lying: stage.side }), { low: true });
}

$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; openFile(f); });
$('settings-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) loadSettings(f); });
$('record').addEventListener('click', toggleRecording);
$('take').addEventListener('click', toggleRecording);
// A sheet takes the place of the popup.
new MutationObserver(() => { if (popup && sheetOpen()) popup.close(); }).observe($('sheet'), { attributes: true, attributeFilter: ['hidden'] });
$('marks').addEventListener('click', librarySheet);
$('menu').addEventListener('click', () => openSettings());
$('palette').addEventListener('click', () => openPalettes());
$('route').addEventListener('click', () => routeSheet());
$('sounds').addEventListener('click', toggleSounds);

/* ---------- Test sounds ---------- */

const soundName = (kind) => ({ pink: t('Pink'), brown: t('Brown'), white: t('White'), rain: t('Rain'), sub: t('Sub'), low: t('Low'), mid: t('Mid'), high: t('High'), full: t('Full'), sine: t('Sine'), square: t('Square'), sawtooth: t('Saw') })[kind];
const sweepRange = (kind) => t('Sweep from {0} to {1}', formatHz(SWEEPS[kind][0]), formatHz(SWEEPS[kind][1]));
// What is playing, in a few words, for the line at the top.
function soundPlaying() {
  const k = testSound.kind;
  return k === 'tone' ? formatHz(testSound.f) : SWEEPS[k] ? sweepRange(k).replace(/^./, (c) => c.toLowerCase()) : soundName(k).toLowerCase();
}
function playSound(kind) { player.stop(); testSound.play(kind); }

function drawSounds() {
  const box = $('noise');
  $('sounds').classList.toggle('on', !!testSound.kind);
  $('sounds').setAttribute('aria-expanded', String(!box.hidden));
  box.querySelectorAll('button[value]').forEach((b) => b.setAttribute('aria-pressed', String(b.value === testSound.kind)));
  const slider = box.querySelector('.tone');
  if (!slider) return;
  const note = KB.note(testSound.f, S.a4).name, hz = formatHz(testSound.f);
  slider.classList.toggle('on', testSound.kind === 'tone');
  slider.querySelector('b').style.left = toneAt(testSound.f) * 100 + '%';
  slider.setAttribute('aria-valuenow', String(Math.round(testSound.f)));
  slider.setAttribute('aria-valuetext', hz + ', ' + note);
  slider.querySelector('output').textContent = hz + ' ' + note;
  $('shape').setAttribute('aria-label', t('Shape: {0}', soundName(testSound.shape)));
  setIcon($('shape'), testSound.shape);
}

// The tone slider: 20 Hz to 20 kHz, every octave as wide. It sounds for as long as it is held.
const TONE = [20, 20000], toneAt = (f) => Math.log(f / TONE[0]) / Math.log(TONE[1] / TONE[0]);
function toneSlider() {
  const slider = el('div', { class: 'tone', tabindex: '0', role: 'slider', 'aria-label': t('Tone: sounds while you hold it'), 'aria-valuemin': String(TONE[0]), 'aria-valuemax': String(TONE[1]) },
    [el('output'), el('b')].concat([['100', 100], ['1k', 1000], ['10k', 10000]].map(([name, f]) => el('i', { style: 'left:' + toneAt(f) * 100 + '%' }, [name]))));
  let held = false, since = 0, timer = 0;
  const to = (part) => testSound.setFrequency(TONE[0] * Math.pow(TONE[1] / TONE[0], Math.max(0, Math.min(1, part))));
  const point = (e) => { const r = slider.getBoundingClientRect(); to((e.clientX - r.left) / r.width); };
  const press = () => { if (held) return; held = true; since = performance.now(); clearTimeout(timer); playSound('tone'); };
  // A short tap is still long enough to hear and see.
  const release = () => { if (!held) return; held = false; timer = setTimeout(() => { if (testSound.kind === 'tone') testSound.stop(); }, Math.max(0, since + 250 - performance.now())); };
  slider.addEventListener('pointerdown', (e) => { if (e.button) return; slider.setPointerCapture(e.pointerId); point(e); press(); });
  slider.addEventListener('pointermove', (e) => { if (held && slider.hasPointerCapture(e.pointerId)) point(e); });
  slider.addEventListener('lostpointercapture', release);
  slider.addEventListener('contextmenu', (e) => e.preventDefault());
  // The arrows go up and down by a tenth of a semitone, with Shift by a whole one.
  slider.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, ' ': 0 }[e.key];
    if (step === undefined) return;
    e.preventDefault(); e.stopPropagation();
    if (step) to(toneAt(testSound.f * Math.pow(2, step * (e.shiftKey ? 1 : 0.1) / 12)));
    press();
  });
  slider.addEventListener('keyup', release);
  slider.addEventListener('blur', release);
  return slider;
}

function toggleSounds() {
  const box = $('noise');
  if (!box.firstChild) {
    const button = (kind) => el('button', { type: 'button', value: kind, title: SWEEPS[kind] ? sweepRange(kind) : '', onclick: () => { if (testSound.kind === kind) testSound.stop(); else playSound(kind); } }, [soundName(kind)]);
    const row = (parts) => el('div', { class: 'keys' }, parts), names = Object.keys(SHAPES);
    // One icon for the shape of the wave, between the two things it works on: the sweeps and the tone.
    const shape = el('button', { type: 'button', id: 'shape', onclick: () => testSound.setShape(names[(names.indexOf(testSound.shape) + 1) % names.length]) });
    box.appendChild(el('div', { class: 'made' }, [
      row([el('span', {}, [t('Noise')])].concat(SOUNDS.map(button))),
      el('div', { class: 'waves' }, [el('div', { class: 'what' }, [el('span', {}, [t('Sweep')]), shape, el('span', {}, [t('Tone')])]), el('div', {}, [row(Object.keys(SWEEPS).map(button)), toneSlider()])])]));
    box.appendChild(el('div', { class: 'loud' }, [
      el('button', { type: 'button', class: 'icon', 'aria-label': t('Close'), onclick: toggleSounds }, [icon('close')]),
      el('label', { title: t('Volume') }, [el('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(testSound.volume), 'aria-label': t('Volume'), oninput: (e) => testSound.setVolume(+e.target.value) })]), icon('speaker')]));
  }
  box.hidden = !box.hidden;
  if (box.hidden && testSound.kind === 'tone') testSound.stop();
  drawSounds();
  if (!box.hidden) moveSounds(0, 0);
}

// It can be dragged by every part that is not a control, and stays within the window.
function moveSounds(dx, dy) {
  const box = $('noise'), r = box.getBoundingClientRect();
  if (box.hidden || !dx && !dy && !box.style.left) return;
  box.style.left = Math.max(4, Math.min(innerWidth - r.width - 4, r.left + dx)) + 'px';
  box.style.top = Math.max(4, Math.min(innerHeight - r.height - 4, r.top + dy)) + 'px';
  box.style.right = box.style.bottom = 'auto';
}
(() => {
  const box = $('noise');
  let at = null;
  box.addEventListener('pointerdown', (e) => { if (e.button || e.target.closest('button, input, .tone')) return; box.setPointerCapture(e.pointerId); at = { x: e.clientX, y: e.clientY }; });
  box.addEventListener('pointermove', (e) => {
    if (!at || !box.hasPointerCapture(e.pointerId)) return;
    const before = box.getBoundingClientRect();
    moveSounds(e.clientX - at.x, e.clientY - at.y);
    // At the edge it waits for the finger to come back.
    const after = box.getBoundingClientRect();
    at.x += after.left - before.left; at.y += after.top - before.top;
  });
  box.addEventListener('lostpointercapture', (e) => { if (e.target === box) at = null; });
  // Or the browser takes a quick drag for a scroll, and ignores the next tap.
  box.addEventListener('touchstart', (e) => { if (!e.target.closest('button, input')) e.preventDefault(); }, { passive: false });
  window.addEventListener('resize', () => moveSounds(0, 0));
})();
$('live').addEventListener('click', goLive);
$('graph').addEventListener('click', () => change({ graph: !S.graph }));
$('eye').addEventListener('click', toggleClean);
$('play').addEventListener('click', togglePlay);
$('reset-max').addEventListener('click', () => stage.response.resetMax());
$('seek').addEventListener('input', (e) => {
  if (!file) return;
  if (player.what === file) player.stop();
  file.fresh = false;
  stage.follow = false;
  stage.t = e.target.value / 1000 * file.duration;
  updateTransport();
});
$('freeze').addEventListener('click', freeze);

function freeze() {
  if (file || !mic.stream) { listen(); return; }
  if (stage.follow) stage.hold(); else goLive();
}
// With only the waterfall in sight, the buttons show for a moment when someone is there.
let idle = 0;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idle);
  idle = setTimeout(() => { if ((document.activeElement || {}).type !== 'text') document.body.classList.add('idle'); }, 2500);
}
['pointermove', 'pointerdown', 'keydown'].forEach((n) => window.addEventListener(n, wake, { capture: true, passive: true }));
wake();
function toggleClean() {
  change({ clean: !S.clean });
  stage.resize();
  if (S.clean) toast(t('Move the mouse or tap to see the buttons'), 1800);
}

/*
 * A link can open a view: #fullscreen, #tuner, #tuner-notes, or together, #fullscreen-tuner.
 * The address follows what is on the screen, so it can be copied and sent as it is.
 */
function openView() {
  const has = (word) => location.hash.toLowerCase().indexOf(word) > 0, full = has('fullscreen'), tune = has('tuner');
  if (!full && !tune) return;
  change({ clean: full, tunerOn: tune, tunerView: tune ? (has('notes') ? 'notes' : 'dial') : S.tunerView });
  stage.resize();
}
function nameView() {
  const name = [S.clean ? 'fullscreen' : '', S.tunerOn ? 'tuner' : '', S.tunerOn && S.tunerView === 'notes' ? 'notes' : ''].filter(Boolean).join('-');
  try { history.replaceState(null, '', name ? '#' + name : location.pathname + location.search); } catch (e) { /* not a web page */ }
}
window.addEventListener('hashchange', openView);

tapAndHold($('hums'), () => { change({ hums: !S.hums }); toast(S.hums ? t('Peaks and troughs shown') : t('Peaks and troughs hidden'), 1200); }, humSheet);
$('notes').addEventListener('click', () => { change({ notes: !S.notes }); toast(S.notes ? t('Note names on the waterfall') : t('No note names on the waterfall'), 1200); });
// One button for all: the dial, the twelve notes, and off.
$('tune').addEventListener('click', () => setTuner(!S.tunerOn ? 'dial' : S.tunerView === 'dial' ? 'notes' : ''));
$('tuner-close').addEventListener('click', () => setTuner(''));
$('tuner-kind').addEventListener('click', () => setTuner(S.tunerView === 'dial' ? 'notes' : 'dial'));
$('tuner-a4').addEventListener('click', () => showPitch($('tuner-pitch').hidden));
tunerPitch.addEventListener('input', () => change({ a4: +tunerPitch.value }));
$('tuner-pitch').addEventListener('dblclick', () => change({ a4: defaultOf('a4') }));
window.addEventListener('pointerdown', (e) => { if (!$('tuner-pitch').contains(e.target) && e.target !== $('tuner-a4')) showPitch(false); }, true);
// Pointing at a note, or tapping it, gives its strip more contrast.
$('tuner-picture').addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !e.buttons) tuner.pick = tuner.laneAt(e.offsetX, e.offsetY); });
$('tuner-picture').addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tuner.pick = -1; });
$('offer').addEventListener('click', () => setTuner(S.tunerView));
$('piece').addEventListener('click', () => {
  // Starts a bookmark at this moment; the next tap ends it.
  if (stage.openRange) stage.endRange();
  else if (!stage.startRange(stage.t)) toast(t('There is no sound there yet'));
});

const recordHelp = () => (recording ? [t('Stop recording'), t('Then you can name it and save it.'), 'R'] : [t('Record'), t('Records the sound with its waterfall. Press again to stop, and save it as MP3 or WAV.'), 'R']);
explainIcons({
  route: () => [t('Sound in and out'), t('Choose the microphone and the output, and check whether the sound is unfiltered.')],
  sounds: () => [t('Test sounds'), t('Noise, sweeps and a tone, to test a speaker, a microphone or a room.'), 'T'],
  shape: () => [t('Shape: {0}', soundName(testSound.shape)), t('For the sweeps and the tone. Tap for the next: sine, square, saw.')],
  menu: () => [t('Settings'), t('Input, picture, labels, recording, language and analysis.'), 'M'],
  live: () => [t('Back to live'), t('Returns to the sound of this moment.')],
  palette: () => [t('Colours'), t('Choose the colours of the waterfall.'), 'C'],
  piece: () => (stage.openRange ? [t('End this bookmark'), t('Then you can play, pin or save it.')] : [t('Bookmark'), t('Marks a stretch of sound from now on. Press again to end it, then play, pin or save it.')]),
  notes: () => [t('Note names'), t('Names the notes on the waterfall, and how far they are out of tune. Press to show or hide.')],
  tune: () => [S.tunerOn ? tunerKind() : t('Tuner'), t('Shows how far a note is out of tune. Each press goes on to the next: dial, twelve notes, off.')],
  hums: () => [t('Peaks and troughs'), t('Marks steady tones, broad peaks and troughs. Press to show or hide, hold for the list.')],
  take: recordHelp,
  record: recordHelp,
  eye: () => (S.clean ? [t('Show everything'), t('Brings back the graph, the axes and the buttons.'), 'H'] : [t('Only the waterfall'), t('Hides everything else. The buttons come back when you move or tap.'), 'H']),
  open: () => [t('Open'), t('Opens a sound file, such as MP3, WAV, M4A, FLAC or OGG.')],
  marks: () => [t('Library'), t('Your recordings and bookmarks of this visit, to play, name and save.'), 'L'],
  freeze: () => (file || !mic.stream ? [t('Listen'), t('Listens to the microphone.')] : stage.follow ? [t('Freeze'), t('Holds the picture still, while listening goes on. Press again to go back to live.'), t('Space')] : [t('Frozen'), t('Press to go back to live.'), t('Space')]),
  graph: () => [t('Graph'), t('The level of each frequency at this moment. Press to show or hide.'), 'G'],
  version: () => [t('Version {0}', VERSION)],
  'tuner-a4': () => [t('Reference pitch'), t('The pitch that all notes are measured from. 440 Hz is the standard.')],
  'tuner-kind': () => [tunerKind(), t('Press to switch between the dial and the twelve notes.')],
  'tuner-close': () => [t('Close the tuner')]
});

// Where the pointer is on the picture, in u and v.
const onPicture = (e) => { const b = $('stage').getBoundingClientRect(); return stage.place(e.clientX - b.left, e.clientY - b.top); };

/*
 * The axes are handles. o: { start(event), move(du, dv, from), reset }.
 * A double tap goes back to the normal range.
 */
function handle(node, o) {
  let from = null, moved = false, last = 0;
  node.addEventListener('pointerdown', (e) => { from = Object.assign(o.start(e), { x: e.clientX, y: e.clientY }); moved = false; node.setPointerCapture(e.pointerId); });
  node.addEventListener('pointermove', (e) => {
    if (!from) return;
    const m = stage.move(e.clientX - from.x, e.clientY - from.y);
    if (Math.hypot(m.x, m.y) > 4) moved = true;
    if (moved) o.move(m.x, m.y, from);
  });
  ['pointerup', 'pointercancel'].forEach((n) => node.addEventListener(n, () => { from = null; }));
  node.addEventListener('click', () => {
    if (moved) { moved = false; return; }
    const now = performance.now();
    if (now - last < 350) { o.reset(); last = 0; } else last = now;
  });
  node.addEventListener('keydown', (e) => {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
    if (!d) return;
    e.preventDefault();
    const m = stage.move(d[0] * 20, d[1] * 20);
    o.move(m.x, m.y, Object.assign({ x: 0, y: 0 }, o.start(null)));
  });
}
const levelText = () => toast(t('{0} to {1} dB', S.floor, S.top), 900);
handle($('axis-db'), {
  // The upper part moves the top, the lower part the bottom, the middle both.
  start: (e) => { const y = e ? onPicture(e).y / stage.graphH : 0.5; return { top: S.top, floor: S.floor, part: y < 0.3 ? 'top' : y > 0.7 ? 'floor' : 'both' }; },
  move: (dx, dy, from) => { if (from.part === 'both') stage.shiftLevels(from, dy); else stage.stretchLevels(from, dy, from.part === 'top'); levelText(); },
  reset: () => { change({ top: defaultOf('top'), floor: defaultOf('floor') }); levelText(); }
});
handle($('axis-hz'), {
  start: (e) => ({ f0: stage.f0, f1: stage.f1, at: e ? onPicture(e).x / stage.W : 0.5, way: '' }),
  move: (dx, dy, from) => {
    if (!from.way) from.way = Math.abs(dx) >= Math.abs(dy) ? 'pan' : 'zoom';
    if (from.way === 'pan') stage.dragAxis(from, from.at, from.at + dx / stage.W); else stage.zoomFrom(from, from.at, Math.exp(-dy / 120));
  },
  reset: () => stage.resetRange()
});
handle($('axis-time'), {
  // The moment that was grabbed stays under the pointer.
  start: (e) => ({ span: S.span, grab: e ? onPicture(e).y - stage.wfTop : 100 }),
  move: (dx, dy, from) => { const y = Math.max(16, from.grab), v = from.span * y / Math.max(4, y + dy); change({ span: Math.round(Math.min(120, Math.max(3, v)) * 10) / 10 }); toast(t('{0} seconds on screen', Math.round(S.span)), 900); },
  reset: () => change({ span: defaultOf('span') })
});

// The edge of the graph: drag to resize, or all the way up to fold.
(() => {
  const d = $('divider');
  let from = null, moved = false;
  d.addEventListener('pointerdown', (e) => { from = { y: onPicture(e).y, h: stage.graphH }; moved = false; d.setPointerCapture(e.pointerId); });
  d.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dy = onPicture(e).y - from.y;
    if (Math.abs(dy) > 5) moved = true;
    if (!moved) return;
    const h = from.h + dy;
    if (h < 40) change({ graph: false }); else change({ graph: true, graphSize: Math.min(0.7, Math.max(0.1, h / stage.H)) });
  });
  ['pointerup', 'pointercancel'].forEach((n) => d.addEventListener(n, () => { from = null; }));
})();

// The tuner can be dragged anywhere, and resized at its edges and corners.
(() => {
  const box = $('tuner'), grip = $('tuner-edge');
  let from = null, onGrip = false;
  const free = (e) => e.target !== grip && e.target.closest('button, label'); // these have their own use
  // Which edges are under the pointer: x and y are −1 for left and top, 1 for right and bottom, 0 for none.
  const edges = (e) => {
    const r = box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, near = e.pointerType === 'mouse' ? 8 : 16, corner = near + 12;
    if (e.target === grip) return stage.side ? { x: -1, y: 0 } : { x: 0, y: -1 };
    const at = (v, size, by) => (v < by ? -1 : v > size - by ? 1 : 0), ex = at(x, r.width, near), ey = at(y, r.height, near), cx = at(x, r.width, corner), cy = at(y, r.height, corner);
    return cx && cy ? { x: cx, y: cy } : { x: ex, y: ey };
  };
  const keep = (b) => {
    const all = $('stage').getBoundingClientRect();
    b = fitTuner(b);
    change({ [tunerPlace()]: [b.x / all.width, b.y / all.height, b.w / all.width, b.h / all.height].map((v) => Math.round(v * 1e4) / 1e4).join(' ') });
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.button || free(e)) return;
    onGrip = e.target === grip;
    from = { x: e.clientX, y: e.clientY, at: edges(e), box: tunerBox(), moved: false };
    box.setPointerCapture(e.pointerId);
  });
  box.addEventListener('pointermove', (e) => {
    if (!from) {
      if (e.pointerType === 'mouse' && !free(e)) { const k = edges(e); box.style.cursor = !k.x && !k.y ? 'grab' : !k.y ? 'ew-resize' : !k.x ? 'ns-resize' : k.x === k.y ? 'nwse-resize' : 'nesw-resize'; }
      return;
    }
    const dx = e.clientX - from.x, dy = e.clientY - from.y, b = from.box, k = from.at;
    if (!from.moved && Math.hypot(dx, dy) < 5) return;
    from.moved = true;
    if (!k.x && !k.y) {
      // It settles at a neat distance from the sides.
      const all = $('stage').getBoundingClientRect(), settle = (v, end) => (Math.abs(v - GAP) < 9 ? GAP : Math.abs(v - (end - GAP)) < 9 ? end - GAP : v);
      box.style.cursor = 'grabbing';
      keep({ x: settle(b.x + dx, all.width - b.w), y: settle(b.y + dy, all.height - b.h), w: b.w, h: b.h });
      return;
    }
    // The other side stays where it is.
    const w = Math.max(leastWide(), b.w + k.x * dx), h = Math.max(170, b.h + k.y * dy), left = k.x < 0 ? Math.max(4, b.x + b.w - w) : b.x, top = k.y < 0 ? Math.max(4, b.y + b.h - h) : b.y, all = $('stage').getBoundingClientRect();
    keep({ x: left, y: top, w: k.x < 0 ? b.x + b.w - left : k.x ? Math.min(w, all.width - 4 - left) : b.w, h: k.y < 0 ? b.y + b.h - top : k.y ? Math.min(h, all.height - 4 - top) : b.h });
  });
  box.addEventListener('pointerup', (e) => {
    // A tap on a strip of the twelve notes. A mouse only has to point.
    if (from && !from.moved && e.pointerType !== 'mouse') { const r = $('tuner-picture').getBoundingClientRect(), k = tuner.laneAt(e.clientX - r.left, e.clientY - r.top); tuner.pick = k === tuner.pick ? -1 : k; }
  });
  ['pointerup', 'pointercancel'].forEach((n) => box.addEventListener(n, () => { from = null; box.style.cursor = ''; }));
  box.addEventListener('dblclick', () => { if (onGrip) change({ [tunerPlace()]: '' }); });
  // Arrow keys move it, with Shift they resize it.
  grip.addEventListener('keydown', (e) => {
    const s = { ArrowUp: [0, -20], ArrowLeft: [-20, 0], ArrowDown: [0, 20], ArrowRight: [20, 0] }[e.key], b = tunerBox();
    if (!s) return;
    e.preventDefault();
    e.stopPropagation();
    keep(e.shiftKey ? { x: b.x, y: b.y, w: b.w + s[0], h: b.h + s[1] } : { x: b.x + s[0], y: b.y + s[1], w: b.w, h: b.h });
  });
})();

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (closeNote()) return; if (popup) popup.close(); else if (closeOver()) return; else if (sheetOpen()) closeSheet(); else if (!$('noise').hidden) toggleSounds(); else if (S.clean) toggleClean(); else if (stage.openRange) stage.dropRange(stage.openRange); else stage.selection = null; return; }
  if (sheetOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.activeElement && document.activeElement.type === 'text') return;
  const onButton = /^(BUTTON|INPUT)$/.test(document.activeElement && document.activeElement.tagName);
  const keys = { r: toggleRecording, g: () => change({ graph: !S.graph }), h: toggleClean, m: () => openSettings(), t: toggleSounds, c: () => openPalettes(), l: librarySheet, ' ': () => (file ? togglePlay() : freeze()) };
  const f = keys[e.key.toLowerCase()];
  if (!f || e.key === ' ' && onButton) return;
  e.preventDefault();
  f();
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => { e.preventDefault(); openFile(e.dataTransfer.files[0]); });

/* ---------- Staying awake ---------- */

/*
 * The screen stays on while there is something to see. A browser may take that back at any
 * time, or give it only right after a tap, so it is asked for again whenever it is missing.
 * The apps answer the same question in their own way: see android/src/main/assets/bridge.js.
 */
let lock = null, asking = false;
async function keepAwake() {
  const want = S.awake && !away() && !!(mic.stream || player.what);
  if (asking || !navigator.wakeLock || want === !!lock) return;
  asking = true;
  try {
    if (want) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } else await lock.release();
  } catch (e) { /* refused, for one to save the battery */ }
  asking = false;
}
setInterval(keepAwake, 2000);
['pointerup', 'keydown'].forEach((n) => window.addEventListener(n, () => setTimeout(keepAwake), true));
document.addEventListener('visibilitychange', () => {
  if (away()) { pulse.returning = true; return; }
  const now = performance.now(), c = currentContext();
  if (recording && now - pulse.sound > 1000) toast(t('The microphone was interrupted while the page was away'), 4000);
  Object.assign(pulse, { back: now, returning: true, next: 0, tries: 0 });
  if (c && c.state !== 'running' && (mic.stream || player.what)) c.resume();
  keepAwake();
});
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', updateRoute);

/* ---------- Opening ---------- */

/*
 * The page opens on the empty picture and asks for the microphone right away.
 * Some browsers only start audio after a tap; then any tap will do.
 */
function hint(text) {
  $('hint').textContent = text;
  $('hint').hidden = !text;
}
function waitForTap() {
  let first = true;
  const wake = () => {
    const c = currentContext();
    if (mic.stream) { if (c && c.state !== 'running') c.resume(); } else if (first && !file && !starting) listen();
    first = false;
  };
  window.addEventListener('pointerup', wake, true);
  window.addEventListener('keydown', wake, true);
}

/* ---------- Every frame ---------- */

let drawn = 0;
function frame(now) {
  requestAnimationFrame(frame);
  // Sixty times a second is as smooth as this gets; a screen of 120 Hz would cost twice the work.
  if (now - drawn < 10) return;
  drawn = now;
  stage.frame(now);
  placeBars();
  drawShelf();
  drawStrips(now);
  updateTuner(now);
  if (file && player.what === file) updateTransport();
  if (recording) {
    const time = formatTime(recording.length / recording.rate);
    $('route-text').textContent = t('Recording {0}', time);
    $('take').lastChild.textContent = time;
  }
}

if (window.ResizeObserver) new ResizeObserver(() => stage.resize()).observe($('stage'));
window.addEventListener('resize', () => stage.resize());
document.documentElement.lang = setLanguage(S.language);
translatePage(document);
applyLook();
// A look was bought, or returned.
window.addEventListener('shop', () => {
  const id = justBought();
  if (id) { change({ look: id }); toast(t('Thank you for supporting the development of silly sound systems :)'), 5000); }
  applyLook();
});
applyPalette();
openView();
nameView();
document.body.classList.toggle('clean', S.clean);
stage.resize();
updateRoute();
stage.setTake(new Take(48000), true);
hint(t('Waiting for the microphone'));
if (S.clean) toast(t('Move the mouse or tap to see the buttons'), 3500);
waitForTap();
listen();
requestAnimationFrame(frame);

/*
 * The version, bottom left. When a newer one has arrived it says so, and a tap loads it.
 * Right after opening, with nothing to lose, it loads by itself.
 */
$('version').textContent = VERSION;
$('version').addEventListener('click', () => { if ($('version').className === 'new') location.reload(); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const old = navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!old || $('version').className === 'new') return;
    if (performance.now() < 8000 && !recording && !library.length && !file) { location.reload(); return; }
    $('version').className = 'new';
    $('version').textContent = t('New version: tap to load');
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(() => {});
}

// For tests and for the curious.
window.klankbeeld = { stage: stage, library: library, settings: S, change: change, openFile: openFile, get live() { return liveTake; }, get file() { return file; }, get load() { return load; } };
