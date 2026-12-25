/* Klankbeeld: ties the microphone, the analysis, the picture and the files together. */
import { settings as S, change, onChange, cycle, needsAnalysis, needsRestart, analysisConfig, SMOOTHING, RANGES, SPANS, SCALES } from './settings.js';
import { getPalette, colourAt, css, makeLut, PALETTES } from './palettes.js';
import { Take, Recording, analyse, newSegId, sourceFromBuffer, int16ToFloat, POWER } from './take.js';
import { Stage, PIN_COLOURS, formatCents, formatHz, formatTime, loudness } from './stage.js';
import { Waterfall, paintBlock } from './render.js';
import { Microphone, Player, audioContext, currentContext, bufferFrom, cleanName, kindOf, decode, devices, canChooseOutput, setOutput, playCheckTone, judgeCheck, CHECK, tip } from './audio.js';
import { save, download, readNotes, fitLevels, fileName, clean, LABELS } from './files.js';
import { $, el, icon, setIcon, toast, tapAndHold, openSheet, closeSheet, sheetOpen, settingsSheet, paletteSheet } from './ui.js';

const KB = self.KB;

let liveTake = null;      // what the microphone heard
let worker = null, sent = 0, answered = 0, load = null;
let file = null;          // { take, source, buffer, name, job } when a file is open
let recording = null;
let verdict = null;       // outcome of the filter check: { result, text }
let cutoff = false;       // the treble looks cut off
let starting = false;
const library = [];       // { kind: 'recording' | 'section', name, saved, ... }

const player = new Player(() => { updateRoute(); updateTransport(); drawStripButtons(); });
const mic = new Microphone(onSamples, () => { toast('The microphone was disconnected', 4000); if (recording) stopRecording(); updateRoute(); });

const stage = new Stage($('picture'), {
  onView: () => {},
  onLayout: placeControls,
  onHold: () => { if (file && player.what === file) player.stop(); updateLive(); },
  onLive: goLive,
  onSeek: () => { if (file) { file.fresh = false; updateTransport(); } },
  onSelect: showSelection
});

/* ---------- Listening ---------- */

async function listen(deviceId) {
  if (starting) return;
  starting = true;
  $('listen').disabled = true;
  try {
    const rate = await mic.start(deviceId === undefined ? S.device : deviceId, S.rate);
    if (file) closeFile();
    player.stop();
    verdict = null; cutoff = false;
    liveTake = new Take(rate, new Date());
    liveTake.live = true;
    startAnalysis(0);
    stage.setTake(liveTake, true);
    if (S.sink) setOutput(S.sink).catch(() => change({ sink: '' }));
    enter();
    keepAwake();
    if (S.rate && Math.abs(rate - S.rate) > 1) toast('This device gives ' + rate / 1000 + ' kHz instead', 3500);
  } catch (e) {
    const text = e.name === 'NotAllowedError' ? 'Klankbeeld needs permission to use the microphone. Allow it in the address bar or the browser settings, then try again.'
      : e.name === 'NotFoundError' ? 'No microphone was found. Connect one, or open a sound file.' : 'The microphone could not start: ' + e.message;
    openSheet('No sound yet', el('div', {}, [el('p', {}, [text])]));
  }
  starting = false;
  $('listen').disabled = false;
  updateRoute(); updateTransport();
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
    worker.onerror = () => toast('The analysis stopped. Reload the page to continue.', 6000);
  }
  const from = Math.max(liveTake.firstSample, Math.round(t0 * liveTake.rate));
  // Let the long bass windows fill up with the sound from just before.
  const warm = Math.floor(Math.min(from - liveTake.firstSample, c.fftSize * Math.pow(2, c.decimations)) / c.hop);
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

let tidy = 0;
function onSamples(x) {
  if (!liveTake) return;
  liveTake.addSamples(x);
  if (recording) recording.add(x);
  sent += x.length;
  worker.postMessage({ type: 'pcm', samples: x }, [x.buffer]);
  if (++tidy % 200 === 0) {
    liveTake.forgetBefore(liveTake.end - S.history * 60);
    if (!cutoff && tidy % 600 === 0) { cutoff = trebleMissing(); if (cutoff) updateRoute(); }
    if ((sent - answered) / liveTake.rate > 1.5) toast('This device cannot keep up. Try a longer transform interval in the settings.', 4000);
  }
}

// Sound below 7 kHz but digital silence above 9 kHz points to call quality.
function trebleMissing() {
  if (liveTake.rate < 32000 || liveTake.end < 10) return false;
  const s = liveTake.segAt(liveTake.end), F = s.layout.freqs;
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

let range = S.range;
onChange((ids) => {
  const has = (id) => ids.indexOf(id) >= 0;
  if (has('range')) {
    // Leaving the automatic range keeps the loudest level where it was.
    const wasAuto = range === 'auto';
    range = S.range;
    if (wasAuto && !has('top')) change({ top: Math.min(10, Math.max(-80, Math.round(stage.auto.top / 5) * 5)) });
  }
  if (has('palette')) applyPalette();
  if (has('graph') || has('graphSize') || has('clean')) stage.layout();
  if (has('clean')) document.body.classList.toggle('clean', S.clean);
  if (has('scale') && stage.take) {
    const whole = stage.f0 <= 21 && stage.f1 >= stage.maxFreq() * 0.99;
    if (whole) stage.resetRange(); else stage.setRange(stage.f0, stage.f1);
  }
  if (has('maxHold')) stage.response.resetMax();
  if (needsRestart(ids) && mic.stream) listen();
  else if (needsAnalysis(ids)) redoAnalysis();
  if (has('awake')) keepAwake();
  updateLabels();
});

let redoTimer = 0;
function redoAnalysis() {
  clearTimeout(redoTimer);
  redoTimer = setTimeout(() => {
    if (liveTake) {
      const t0 = Math.max(liveTake.begins, liveTake.firstSample / liveTake.rate, liveTake.end - 60);
      liveTake.cutAfter(t0);
      startAnalysis(t0);
    }
    if (file) analyseFile();
  }, 160);
}

/* ---------- Files ---------- */

async function openFile(f) {
  if (!f || recording) return;
  if (f.size > 400e6) { toast('This file is too large to open here (400 MB at most)', 4000); return; }
  toast('Opening ' + f.name + '…', 20000);
  try {
    const data = await new Response(f).arrayBuffer(), notes = readNotes(data);
    const buffer = await decode(data);
    if (!buffer.length) throw new Error('it contains no sound');
    mic.stop();
    player.stop();
    if (file) closeFile();
    file = { buffer: buffer, source: sourceFromBuffer(buffer), name: f.name.replace(/\.[a-z0-9]+$/i, ''), notes: notes, fresh: true, take: null,
      started: notes && notes.started ? new Date(notes.started) : new Date(f.lastModified || Date.now()) };
    if (notes && notes.settings) {
      const known = {};
      Object.keys(notes.settings).forEach((k) => { if (k in S && typeof S[k] === typeof notes.settings[k]) known[k] = notes.settings[k]; });
      const p = known.palette;
      if (p && !PALETTES.some((x) => x.id === p)) delete known.palette;
      change(known);
      clearTimeout(redoTimer);
    }
    enter();
    analyseFile();
    toast(notes ? 'Opened as a living waterfall' : 'Opened ' + f.name);
  } catch (e) {
    toast('This file could not be opened: ' + (e.message || 'unknown sound format'), 5000);
  }
  updateRoute(); updateTransport(); updateLive();
}

function analyseFile() {
  const f = file, old = f.take, take = new Take(f.source.rate, f.started);
  if (old && old.cancel) old.cancel();
  take.title = f.notes && f.notes.title || '';
  take.bookmarks = f.notes && f.notes.bookmarks || [];
  f.take = take;
  const c = analysisConfig(f.source.rate);
  // At most 30,000 rows, so that long files fit in memory too.
  c.hop = Math.max(c.hop, Math.ceil(f.source.length / 30000));
  f.duration = f.source.length / f.source.rate;
  if (old) { stage.take = take; stage.waterfall.invalidate(); } else stage.setTake(take, false);
  let shown = 0;
  analyse(f.source, take, c, (p) => {
    if (file !== f || f.take !== take) return;
    take.version++;
    if (p - shown > 0.15 || p === 1) { stage.auto = Object.assign(stage.auto, fitLevels(take)); shown = p; }
    if (f.fresh) stage.t = Math.min(S.span, take.end);
  }, true).done.then(() => { if (file === f) updateTransport(); }, (e) => toast('The analysis failed: ' + e.message, 5000));
}

function closeFile() {
  if (!file) return;
  if (player.what === file) player.stop();
  if (file.take && file.take.cancel) file.take.cancel();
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
  recording = new Recording(liveTake.rate);
  recording.take = liveTake;
  recording.t0 = liveTake.length / liveTake.rate;
  keepAwake();
  updateLabels();
}

function stopRecording() {
  const r = recording;
  recording = null;
  r.finish();
  updateLabels(); updateRoute();
  if (r.length < r.rate * 0.2) { toast('That was too short to keep'); return; }
  r.t1 = r.t0 + r.length / r.rate;
  const item = { kind: 'recording', rec: r, started: r.started, name: '', saved: false };
  // Keep a small picture, in case the live view has moved on by the time it is shown.
  item.thumb = el('canvas', { width: 720, height: 260, class: 'preview' });
  item.paint = () => { if (r.take.begins < r.t1) paintBlock(item.thumb, r.take, wholeView(r.take), Math.max(r.t0, r.take.begins), r.t1, stage.lut()); };
  item.paint();
  library.unshift(item);
  setTimeout(() => { item.paint(); saveSheet(item); }, 60); // the last rows are still on their way
}

const wholeView = (take) => ({ f0: S.scale === 'linear' ? 0 : 20, f1: Math.min(20000, take.rate / 2), linear: S.scale === 'linear' });

function itemSource(item) { return item.kind === 'recording' ? item.rec : item.take; }
function itemSeconds(item) { const s = itemSource(item); return s.length / s.rate; }

// Bookmarks made while a recording ran, on the clock of that recording.
function bookmarksOf(item) {
  if (item.kind !== 'recording') return [];
  const r = item.rec;
  return library.filter((x) => x.kind === 'section' && x.from === r.take && x.t0 >= r.t0 - 0.05 && x.t1 <= r.t1 + 0.05)
    .map((x) => ({ name: x.name, t0: +(x.t0 - r.t0).toFixed(3), t1: +(x.t1 - r.t0).toFixed(3) })).reverse();
}

function saveSheet(item) {
  let label = '';
  const title = el('input', { type: 'text', value: item.name, maxLength: 60, placeholder: 'Title (optional)', 'aria-label': 'Title', oninput: () => name() });
  const file = el('p', { class: 'live' });
  const labels = el('div', { class: 'choices' }, LABELS.map((l) => el('button', { type: 'button', onclick: (e) => {
    label = label === l ? '' : l;
    Array.from(labels.children).forEach((b) => { b.className = b.textContent === label ? 'on' : ''; });
    name();
  } }, [l])));
  const formats = [['mp3', 'MP3', 'Waterfall as album art'], ['wav-png', 'High quality', 'WAV and a PNG picture'], ['wav-jpg', 'High quality', 'WAV and a JPG picture']];
  const kinds = el('div', { class: 'choices' }, formats.map((f) => el('button', { type: 'button', onclick: () => { change({ format: f[0] }); mark(); } }, [f[1], el('small', {}, [f[2]])])));
  const full = () => [label, clean(title.value)].filter(Boolean).join(' ');
  const name = () => { file.textContent = fileName(item.started, full(), item.section) + (S.format === 'mp3' ? '.mp3' : '.wav and ' + (S.format === 'wav-jpg' ? '.jpg' : '.png')); };
  const mark = () => { Array.from(kinds.children).forEach((b, i) => { b.className = formats[i][0] === S.format ? 'on' : ''; }); name(); };
  mark();
  const go = el('button', { type: 'button', class: 'big', onclick: async () => {
    go.disabled = true;
    try {
      const files = await save({ source: itemSource(item), started: item.started, title: full(), section: item.section, bookmarks: bookmarksOf(item) }, S.format,
        (part, p) => { go.textContent = part + ' ' + Math.round(p * 100) + '%'; });
      for (let i = 0; i < files.length; i++) {
        if (i) await new Promise((r) => setTimeout(r, 600)); // browsers drop downloads that come together
        download(files[i].blob, files[i].name);
      }
      item.saved = true;
      if (full()) item.name = full();
      if (go.isConnected) closeSheet();
      toast('Saved ' + files.map((f) => f.name).join(' and '), 3500);
    } catch (e) {
      go.disabled = false;
      go.textContent = 'Try again';
      toast('Saving failed: ' + e.message, 5000);
    }
  } }, ['Save']);
  const body = el('div', {}, [item.thumb, el('p', {}, [formatTime(itemSeconds(item)) + ' long']), title, labels, kinds, file, el('div', { class: 'bottom' }, [
    el('button', { type: 'button', class: 'quiet', onclick: closeSheet }, ['Later']), go])]);
  openSheet(item.kind === 'recording' ? 'Save recording' : 'Save section', body);
}

window.addEventListener('beforeunload', (e) => {
  if (recording || library.some((x) => x.kind === 'recording' && !x.saved)) { e.preventDefault(); e.returnValue = ''; }
});

/* ---------- Sections: select, bookmark, pin, play ---------- */

function showSelection(s) {
  const box = $('select');
  box.hidden = !s;
  updateLive();
  if (!s) return;
  box.textContent = '';
  const button = (label, f) => box.appendChild(el('button', { type: 'button', onclick: () => {
    const item = makeSection(s);
    stage.selection = null;
    showSelection(null);
    if (item) f(item);
  } }, [label]));
  button('Pin', (i) => pin(i));
  button('Play', (i) => playSection(i));
  button('Bookmark', (i) => { keep(i); toast('Bookmarked. Find it in the library.'); });
  button('Save', (i) => { keep(i); saveSheet(i); });
  box.appendChild(el('button', { type: 'button', 'aria-label': 'Cancel', onclick: () => { stage.selection = null; showSelection(null); } }, ['✕']));
}

function makeSection(s, name) {
  const from = stage.take, take = from.section(s.t0, s.t1);
  if (!take.length || !take.segs.length) { toast('There is no sound there yet'); return null; }
  // During a recording, times count from its start: that is the file they end up in.
  const base = recording && from === recording.take && s.t0 >= recording.t0 ? recording.t0 : 0, start = Math.max(0, s.t0 - base), stop = s.t1 - base;
  const item = { kind: 'section', from: from, t0: s.t0, t1: s.t1, take: take, section: [start, stop], started: base ? recording.started : from.started, saved: false };
  item.name = name || formatTime(start) + ' to ' + formatTime(stop);
  item.thumb = el('canvas', { width: 720, height: 260, class: 'preview' });
  paintBlock(item.thumb, take, wholeView(take), 0, take.end, stage.lut());
  return item;
}
function keep(item) { if (library.indexOf(item) < 0) library.unshift(item); }

function pin(item) {
  keep(item);
  if (stage.pins.some((p) => p.item === item)) return;
  if (stage.pins.length >= 5) { toast('Five sections is the most that fit. Unpin one first.', 3000); return; }
  const colour = PIN_COLOURS.find((c) => !stage.pins.some((p) => p.colour === c)), average = item.take.average();
  const canvas = el('canvas'), head = el('div', { class: 'head', hidden: true });
  const play = el('button', { type: 'button', class: 'icon', 'aria-label': 'Play ' + item.name, onclick: () => playSection(item) });
  setIcon(play, 'play');
  const p = { item: item, colour: colour, average: average, loudness: loudness(average), canvas: canvas, play: play, head: head, key: '' };
  p.box = el('div', { class: 'strip' }, [canvas, head,
    el('button', { type: 'button', class: 'name', onclick: () => playSection(item) }, [item.name]),
    el('div', { class: 'side' }, [play, el('button', { type: 'button', class: 'icon', 'aria-label': 'Unpin ' + item.name, onclick: () => unpin(p) }, [icon('close')])])]);
  p.box.style.setProperty('--pin', colour);
  stage.pins.push(p);
  $('strips').appendChild(p.box);
  updateLabels();
  stage.resize();
}
function unpin(p) {
  if (player.what === p.item) player.stop();
  stage.pins.splice(stage.pins.indexOf(p), 1);
  if (!stage.pins.length) stage.difference = false;
  p.box.remove();
  updateLabels();
  stage.resize();
}

async function playSection(item) {
  if (player.what === item) { player.stop(); return; }
  await audioContext();
  const x = item.kind === 'recording' ? await item.rec.read(0, item.rec.length) : int16ToFloat(item.take.copyInt16(0, item.take.length));
  await player.play(bufferFrom(x, itemSource(item).rate), 0, item);
}

function drawStripButtons() { stage.pins.forEach((p) => setIcon(p.play, player.what === p.item ? 'pause' : 'play')); }

let stripTime = 0;
function drawStrips(now) {
  stage.pins.forEach((p) => {
    const on = player.what === p.item;
    p.head.hidden = !on;
    if (on) p.head.style.top = (1 - player.position() / player.length) * 100 + '%';
  });
  if (now - stripTime < 90) return;
  const d = stage.dpr, v = stage.view, w = Math.round(stage.W * d);
  const lut = stage.lut();
  // One strip at a time keeps zooming smooth.
  const p = stage.pins.find((q) => q.key !== [v.f0, v.f1, v.linear, w, q.box.clientHeight, stage.lutKey].join('|'));
  if (!p) return;
  stripTime = now;
  p.key = [v.f0, v.f1, v.linear, w, p.box.clientHeight, stage.lutKey].join('|');
  p.canvas.width = w;
  p.canvas.height = Math.max(1, Math.round(p.box.clientHeight * d));
  paintBlock(p.canvas, p.item.take, v, 0, p.item.take.end, lut);
}

function librarySheet() {
  const body = el('div');
  const list = () => {
    body.textContent = '';
    const marks = file && file.take ? file.take.bookmarks : [];
    if (marks.length) {
      body.appendChild(el('h3', {}, ['Bookmarks in this file']));
      marks.forEach((m) => body.appendChild(el('div', { class: 'item' }, [
        el('button', { type: 'button', class: 'what', onclick: () => { closeSheet(); stage.hold(); stage.seek(m.t1); } }, [el('b', {}, [m.name]), el('small', {}, [formatTime(m.t0) + ' to ' + formatTime(m.t1)])]),
        el('button', { type: 'button', class: 'act', onclick: () => { const i = makeSection(m, m.name); if (i) { pin(i); closeSheet(); } } }, ['Pin'])])));
    }
    const group = (title, kind) => {
      const items = library.filter((x) => x.kind === kind);
      if (!items.length) return;
      body.appendChild(el('h3', {}, [title]));
      items.forEach((x) => body.appendChild(el('div', { class: 'item' }, [
        el('button', { type: 'button', class: 'what', 'aria-label': 'Play ' + (x.name || 'recording'), onclick: () => playSection(x) }, [
          el('b', {}, [x.name || 'Recording ' + x.started.toTimeString().slice(0, 5)]),
          el('small', {}, [formatTime(itemSeconds(x)) + (kind === 'recording' ? (x.saved ? ', saved' : ', not saved yet') : x.saved ? ', saved' : '')])]),
        kind === 'section' ? el('button', { type: 'button', class: 'act', onclick: () => { const p = stage.pins.find((q) => q.item === x); if (p) unpin(p); else pin(x); list(); } }, [stage.pins.some((q) => q.item === x) ? 'Unpin' : 'Pin']) : null,
        el('button', { type: 'button', class: 'act', onclick: () => saveSheet(x) }, ['Save']),
        el('button', { type: 'button', class: 'icon', 'aria-label': 'Remove', onclick: () => remove(x) }, [icon('close')])])));
    };
    group('Recordings', 'recording');
    group('Bookmarks', 'section');
    if (!body.children.length) body.appendChild(el('p', {}, ['Recordings and bookmarks of this visit appear here. To bookmark a stretch of sound, press and hold on the waterfall, then drag up or down.']));
    else body.appendChild(el('p', {}, ['Tap a name to hear it. What you do not save disappears when you close the page.']));
  };
  const remove = (x) => {
    if (x.kind === 'recording' && !x.saved && !x.sure) { x.sure = true; toast('Not saved yet. Tap again to remove it for good.', 3500); setTimeout(() => { x.sure = false; }, 3500); return; }
    if (player.what === x) player.stop();
    const p = stage.pins.find((q) => q.item === x);
    if (p) unpin(p);
    library.splice(library.indexOf(x), 1);
    list();
  };
  list();
  openSheet('Library', body);
}

/* ---------- Sound in and out ---------- */

function inputState() {
  const i = mic.info();
  if (!i) return null;
  let state = i.on.length ? 'filtered' : i.unknown.length ? 'unknown' : 'unfiltered';
  let why = i.on.length ? 'The browser reports that it applies ' + i.on.join(' and ') + '.'
    : i.unknown.length ? 'The browser does not say whether it applies ' + i.unknown.join(' or ') + '. The check below tells you more.'
      : 'The browser reports no echo cancellation, noise reduction or automatic gain. The system or the microphone itself could still do something, which the check below can hear.';
  if (cutoff || i.deviceRate && i.deviceRate <= 16000) { state = 'filtered'; why = 'There is no treble at all in this sound, which points to a call-quality connection.'; }
  if (verdict && verdict.result === 'filtered') { state = 'filtered'; why = verdict.text; }
  if (verdict && verdict.result === 'clean' && state === 'unknown') { state = 'unfiltered'; why = verdict.text; }
  return Object.assign(i, { state: state, why: why });
}

function updateRoute() {
  const dot = $('route-dot'), i = inputState(), playing = player.what ? 'playing' : 'silent';
  dot.className = '';
  let text = 'Not listening';
  if (file) text = 'In: ' + file.name;
  else if (i) { text = 'In: ' + i.name + ', ' + +(i.rate / 1000).toFixed(1) + ' kHz, ' + i.state; dot.className = i.state === 'unfiltered' ? 'good' : i.state === 'filtered' ? 'warn' : ''; }
  $('route-text').textContent = text + '. Out: ' + playing;
}

async function routeSheet() {
  const body = el('div'), i = inputState();
  const d = await devices().catch(() => ({ inputs: [], outputs: [] }));
  body.appendChild(el('h3', {}, ['In']));
  if (file) body.appendChild(el('p', {}, ['Reading the file ' + file.name + '. The microphone is off.']));
  else if (!i) body.appendChild(el('p', {}, ['The microphone is off.']));
  if (d.inputs.length) {
    body.appendChild(el('div', { class: 'choices' }, d.inputs.map((x) => {
      const kind = kindOf(x.label), b = el('button', { type: 'button', disabled: !!recording, onclick: () => { change({ device: x.deviceId }); closeSheet(); listen(x.deviceId); } },
        [cleanName(x.label), kind ? el('small', {}, [{ bluetooth: 'Bluetooth', 'built-in': 'Built in', external: 'External' }[kind]]) : null]);
      if (i && i.deviceId === x.deviceId) b.className = 'on';
      return b;
    })));
    if (recording) body.appendChild(el('p', {}, ['You can change the microphone when the recording has stopped.']));
  }
  if (!mic.stream) body.appendChild(el('div', { class: 'choices' }, [el('button', { type: 'button', onclick: () => { closeSheet(); listen(); } }, ['Listen to the microphone'])]));
  if (i) {
    body.appendChild(el('p', { class: 'live' }, [+(i.rate / 1000).toFixed(1) + ' kHz, ' + i.state]));
    body.appendChild(el('p', {}, [i.why]));
    if (i.kind === 'bluetooth' || i.state !== 'unfiltered') body.appendChild(el('p', {}, ['Tip: ' + tip(i.kind)]));
    body.appendChild(el('h3', {}, ['Is my sound unfiltered?']));
    const out = el('p', {}, ['Plays a steady tone and then a softer one, 10 seconds in all, and listens for changes. Use the speaker at a normal volume, in a quiet room.']);
    const go = el('button', { type: 'button', disabled: !!recording, onclick: () => runCheck(go, out) }, ['Start the 10-second check']);
    body.appendChild(out);
    body.appendChild(el('div', { class: 'choices' }, [go]));
  }
  body.appendChild(el('h3', {}, ['Out']));
  body.appendChild(el('p', {}, [player.what ? 'Klankbeeld is playing sound now.' : 'Klankbeeld is silent. It only makes sound when you play something back or run the check.']));
  if (canChooseOutput() && d.outputs.length) {
    body.appendChild(el('div', { class: 'choices' }, d.outputs.map((x) => {
      const b = el('button', { type: 'button', onclick: () => setOutput(x.deviceId).then(() => { change({ sink: x.deviceId }); routeSheet(); }, () => toast('That output cannot be used')) }, [cleanName(x.label)]);
      if ((S.sink || 'default') === x.deviceId) b.className = 'on';
      return b;
    })));
  } else body.appendChild(el('p', {}, ['This browser always uses the output chosen in your system settings.']));
  openSheet('Sound in and out', body);
}

async function runCheck(button, out) {
  if (!liveTake || !mic.stream) return;
  player.stop();
  button.disabled = true;
  button.textContent = 'Listening…';
  const take = liveTake, t0 = take.end;
  await playCheckTone();
  await new Promise((r) => setTimeout(r, 400));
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
  button.disabled = false;
  button.textContent = 'Check again';
}

/* ---------- Controls on the picture ---------- */

function placeControls() {
  const g = stage.graphH, top = stage.wfTop;
  $('axis-db').style.top = (g > 110 ? 36 : 0) + 'px';
  $('axis-db').style.height = Math.max(0, g - 14 - (g > 110 ? 36 : 0)) + 'px';
  $('axis-hz').style.top = g + 'px';
  $('axis-time').style.top = top + 'px';
  $('axis-time').style.height = Math.max(0, stage.H - top) + 'px';
  $('divider').style.top = top + 'px';
  updateLabels();
}

const labelOf = (options, v) => options.find((o) => o[0] === v)[1];

function updateLabels() {
  $('legend').textContent = S.octaves ? labelOf(SMOOTHING, S.octaves) : 'No smoothing';
  $('legend').hidden = !stage.graphH;
  $('reset-max').hidden = !stage.graphH || !S.maxHold;
  $('compare').hidden = !stage.graphH || !stage.pins.length;
  $('compare').textContent = stage.difference ? (stage.pins.length > 1 ? 'Difference of two pins' : 'Difference with pin') : 'Curves';
  $('axis-db').hidden = !stage.graphH;
  $('record').classList.toggle('on', !!recording);
  $('record').setAttribute('aria-label', recording ? 'Stop recording' : 'Record');
  $('open').disabled = !!recording;
  $('graph').classList.toggle('on', S.graph);
  $('graph').setAttribute('aria-pressed', String(S.graph));
  updateLive();
}

function updateLive() {
  const button = $('freeze'), text = button.querySelector('span');
  $('live').hidden = !!file || stage.follow || !stage.take || !!stage.selection;
  if (file) { text.textContent = 'Listen'; setIcon(button, 'mic'); button.classList.remove('on'); } else {
    text.textContent = stage.follow ? 'Freeze' : 'Frozen'; setIcon(button, 'pause'); button.classList.toggle('on', !stage.follow);
  }
}

function goLive() {
  stage.follow = true;
  stage.selection = null;
  if (liveTake) stage.t = liveTake.end;
  showSelection(null);
}

function updateTransport() {
  $('transport').hidden = !file;
  if (!file) return;
  setIcon($('play'), player.what === file ? 'pause' : 'play');
  $('play').setAttribute('aria-label', player.what === file ? 'Pause' : 'Play');
  const t = file.fresh ? 0 : Math.min(stage.t, file.duration);
  if (document.activeElement !== $('seek') || player.what === file) $('seek').value = file.duration ? t / file.duration * 1000 : 0;
  $('clock').textContent = formatTime(t) + ' / ' + formatTime(file.duration);
}

function applyPalette() {
  stage.setPalette();
  const p = getPalette(S.palette), root = document.documentElement.style, at = (x) => colourAt(p, x);
  root.setProperty('--paper', css(at(0)));
  root.setProperty('--ink', stage.ink);
  root.setProperty('--accent', css(at(p.light ? 0.62 : 0.76)));
  root.setProperty('--panel', p.light ? css(at(0.05)) : css(at(0.09)));
  document.documentElement.style.colorScheme = p.light ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]').content = css(at(0));
  $('palette-chip').style.background = 'conic-gradient(' + [0.2, 0.4, 0.6, 0.8, 0.95, 0.2].map((x) => css(at(x))).join(',') + ')';
}

let tunerTime = 0, tunerSeen = 0;
function updateTuner(now) {
  if (now - tunerTime < 80) return;
  tunerTime = now;
  const n = S.tuner && !S.clean ? stage.tunerNote() : null, box = $('tuner');
  if (!n) { if (now - tunerSeen > 700 || !S.tuner) box.hidden = true; return; }
  tunerSeen = now;
  box.hidden = false;
  box.classList.toggle('in-tune', Math.abs(n.cents) < 3);
  const note = $('tuner-note');
  if (note.dataset.name !== n.name) { note.dataset.name = n.name; note.textContent = n.letter; note.appendChild(el('sub', {}, [String(n.octave)])); }
  $('tuner-needle').style.left = 50 + n.cents + '%';
  $('tuner-cents').textContent = formatCents(n.cents);
  $('tuner-text').textContent = (n.f < 1000 ? n.f.toFixed(1) + ' Hz' : formatHz(n.f));
}

/* ---------- Buttons ---------- */

function info() {
  const t = file ? file.take : liveTake, rate = t ? t.rate : 48000;
  return { rate: rate, bins: KB.makeLayout(rate, S.fftSize, S.decimations).bins, load: mic.stream ? load : null };
}
function openSettings(focus) {
  const s = settingsSheet(info, focus, !!recording);
  openSheet('Settings', s.body, { onClose: s.stop });
  if (s.target) s.target.scrollIntoView({ block: 'center' });
}
function openPalettes() {
  let take = stage.take, t1 = stage.t, t0 = t1 - S.span, levels = stage.levels();
  if (take) { t0 = Math.max(take.begins, t0); if (t1 - t0 < 0.5) take = null; }
  if (!take && demo) { take = demo; t0 = 1; t1 = 13; levels = fitLevels(demo); }
  if (!take) return;
  openSheet('Colours', paletteSheet({ take: take, view: take === stage.take ? stage.view : wholeView(take), t0: t0, t1: t1, levels: levels }), { low: true });
}

$('listen').addEventListener('click', () => listen());
$('listen-file').addEventListener('click', () => $('file').click());
$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; openFile(f); });
$('record').addEventListener('click', toggleRecording);
$('marks').addEventListener('click', librarySheet);
$('menu').addEventListener('click', () => openSettings());
$('palette').addEventListener('click', openPalettes);
$('route').addEventListener('click', routeSheet);
$('live').addEventListener('click', goLive);
$('graph').addEventListener('click', () => change({ graph: !S.graph }));
$('eye').addEventListener('click', toggleClean);
$('play').addEventListener('click', togglePlay);
$('reset-max').addEventListener('click', () => stage.response.resetMax());
$('compare').addEventListener('click', () => { stage.difference = !stage.difference; updateLabels(); });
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
  if (file) { listen(); return; }
  if (!stage.take) return;
  if (stage.follow) stage.hold(); else goLive();
}
function toggleClean() {
  change({ clean: !S.clean });
  stage.resize();
  if (S.clean) toast('Tap the eye to bring everything back', 1800);
}

tapAndHold($('legend'), () => toast('Smoothing: ' + cycle('octaves')), () => openSettings('octaves'));
tapAndHold($('axis-db'), () => toast('Level range: ' + cycle('range').replace('A', 'a')), () => openSettings('range'));
tapAndHold($('axis-hz'), () => toast('Frequency axis: ' + cycle('scale').toLowerCase()), () => openSettings('scale'));
tapAndHold($('axis-time'), () => toast('On screen: ' + cycle('span')), () => openSettings('span'));

// The edge of the graph: drag to resize, all the way up or a tap to fold.
(() => {
  const d = $('divider');
  let from = null, moved = false;
  d.addEventListener('pointerdown', (e) => { from = { y: e.clientY, h: stage.graphH }; moved = false; d.setPointerCapture(e.pointerId); });
  d.addEventListener('pointermove', (e) => {
    if (!from) return;
    const dy = e.clientY - from.y;
    if (Math.abs(dy) > 5) moved = true;
    if (!moved) return;
    const h = from.h + dy;
    if (h < 40) change({ graph: false }); else change({ graph: true, graphSize: Math.min(0.7, Math.max(0.1, h / stage.H)) });
  });
  ['pointerup', 'pointercancel'].forEach((n) => d.addEventListener(n, () => { from = null; }));
  d.addEventListener('click', () => { if (!moved) change({ graph: !S.graph }); });
})();

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (sheetOpen()) closeSheet(); else if (S.clean) toggleClean(); else if (stage.selection) { stage.selection = null; showSelection(null); } return; }
  if (sheetOpen() || e.metaKey || e.ctrlKey || e.altKey || !$('welcome').hidden) return;
  const onButton = /^(BUTTON|INPUT)$/.test(document.activeElement && document.activeElement.tagName);
  const keys = { r: toggleRecording, g: () => change({ graph: !S.graph }), h: toggleClean, m: () => openSettings(), c: openPalettes, l: librarySheet, ' ': () => (file ? togglePlay() : freeze()) };
  const f = keys[e.key.toLowerCase()];
  if (!f || e.key === ' ' && onButton) return;
  e.preventDefault();
  f();
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => { e.preventDefault(); openFile(e.dataTransfer.files[0]); });

/* ---------- Staying awake ---------- */

let lock = null;
async function keepAwake() {
  const want = mic.stream && (S.awake || recording) && document.visibilityState === 'visible';
  try {
    if (want && !lock && navigator.wakeLock) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } else if (!want && lock) await lock.release();
  } catch (e) { lock = null; /* low battery mode refuses; nothing to do */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const c = currentContext();
  if (c && c.state !== 'running' && (mic.stream || player.what)) {
    if (recording) toast('The microphone was interrupted while the page was away', 4000);
    c.resume();
  }
  keepAwake();
});
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', updateRoute);

/* ---------- The first screen ---------- */

let demo = null, demoFall = null;

// A made-up piece of sound, analysed for real and shown without playing it.
function makeDemo() {
  const rate = 32000, n = rate * 40, x = new Float32Array(n), two = 2 * Math.PI;
  const tone = (t0, len, f, amp, glide, vibrato, rich) => {
    const phase = new Float64Array(rich + 1);
    for (let i = 0; i < len * rate; i++) {
      const j = Math.floor(t0 * rate) + i, u = i / (len * rate), t = i / rate;
      if (j >= n) break;
      const env = Math.sin(Math.PI * Math.pow(u, 0.45)), g = f * Math.pow(2, glide * u * u * (3 - 2 * u)) * (1 + vibrato * Math.sin(two * 4.6 * t) * u);
      let v = 0;
      for (let h = 1; h <= rich; h++) {
        if (g * h > rate / 2.2) break;
        phase[h] += two * g * h / rate;
        v += Math.sin(phase[h]) * Math.pow(h, -1.1 - u) * (0.6 + 0.4 * Math.sin(two * (0.13 + 0.07 * h) * t + h));
      }
      x[j] += amp * env * v;
    }
  };
  const notes = [110, 164.81, 220, 246.94, 329.63, 440, 493.88, 659.26];
  let seed = 7;
  const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
  for (let t = 0; t < 36; t += 2.1) tone(t + random(), 4 + 3 * random(), notes[Math.floor(random() * 8)], 0.05, random() < 0.35 ? (random() < 0.5 ? 0.585 : -0.415) : 0, 0.006 * random(), 14);
  for (let t = 1; t < 37; t += 0.9) tone(t + random(), 0.25 + 1.4 * random(), 1200 + 5000 * random() * random(), 0.01, random() * 0.6 - 0.3, 0.004, 3);
  for (let t = 0.5; t < 38; t += 3.4) tone(t, 6, 55 * (random() < 0.5 ? 1 : 1.5), 0.08, 0, 0.002, 8);
  let low = 0;
  for (let i = 0; i < n; i++) { low += (random() - 0.5 - low) * 0.12; x[i] += low * 0.0012 * (1 + Math.sin(two * i / n * 9)); }
  return { rate: rate, length: n, read: (a, c) => Promise.resolve(x.slice(a, a + c)) };
}

async function startDemo() {
  const source = makeDemo(), take = new Take(source.rate);
  await analyse(source, take, Object.assign(analysisConfig(source.rate), { fftSize: 2048, decimations: 4, window: 'blackman-harris', hop: 640, smoothMs: 40 })).done;
  demo = take;
  const canvas = el('canvas'), l = fitLevels(take);
  $('welcome-art').appendChild(canvas);
  demoFall = { canvas: canvas, fall: new Waterfall(), levels: l, t: 9 };
}

function drawDemo(dt) {
  const d = demoFall;
  if (!d) return;
  const c = d.canvas, k = Math.min(2, window.devicePixelRatio || 1), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) d.t += dt;
  if (d.t > demo.end) d.t = 1;
  if (d.look !== S.palette) { d.look = S.palette; d.lut = makeLut(getPalette(S.palette), d.levels.floor, d.levels.top, 1.2); }
  const px = 16 / h, top = Math.min(Math.floor(d.t / px), Math.floor(demo.end / px) - 1);
  d.fall.draw(c.getContext('2d'), demo, { f0: 45, f1: 9000, linear: false }, top, px, d.lut, d.look, 0, 0, w, h);
}

function enter() {
  if ($('welcome').hidden) return;
  $('welcome').hidden = true;
  $('welcome-art').textContent = '';
  demoFall = null;
  stage.resize();
  if (!S.seenHints) {
    change({ seenHints: true });
    setTimeout(() => toast('Tap an axis to change it. Hold and drag on the waterfall to select a piece.', 6000), 1500);
  }
}

/* ---------- Every frame ---------- */

let before = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (!$('welcome').hidden) { drawDemo(dt); return; }
  stage.frame(now);
  drawStrips(now);
  updateTuner(now);
  if (file && player.what === file) updateTransport();
  if (recording) $('route-text').textContent = 'Recording ' + formatTime(recording.length / recording.rate);
}

if (window.ResizeObserver) new ResizeObserver(() => stage.resize()).observe($('stage'));
window.addEventListener('resize', () => stage.resize());
applyPalette();
stage.resize();
updateRoute();
startDemo().catch(() => { /* the first screen also works without its picture */ });
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// For tests and for the curious.
window.klankbeeld = { stage: stage, library: library, settings: S, change: change, openFile: openFile, get live() { return liveTake; }, get file() { return file; }, get load() { return load; } };
