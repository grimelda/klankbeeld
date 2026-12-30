/* The microphone, playback, and what is known about the way sound travels. */
import { t } from './i18n.js';
import { SHAPES, SWEEPS, makeSound } from './sounds.js';

const Context = window.AudioContext || window.webkitAudioContext;
let ctx = null, ctxRate = 0;

// One audio context for everything. It must be started from a tap.
export async function audioContext(rate) {
  if (ctx && (rate === undefined || rate === ctxRate) && ctx.state !== 'closed') {
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1500))]);
    return ctx;
  }
  if (ctx) { try { await ctx.close(); } catch (e) { /* already closed */ } }
  ctxRate = rate || 0;
  try { ctx = rate ? new Context({ sampleRate: rate, latencyHint: 'interactive' }) : new Context({ latencyHint: 'interactive' }); } catch (e) { ctx = new Context(); }
  ctx.workletReady = false;
  await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 1500))]);
  return ctx;
}
export const currentContext = () => ctx;

// Lets go of the audio context, so that the next use makes a new one.
async function dropContext() {
  const old = ctx;
  ctx = null;
  if (old) await Promise.race([old.close().catch(() => { /* already closed */ }), new Promise((r) => setTimeout(r, 500))]);
}

export class Microphone {
  constructor(onSamples, onEnd) {
    this.onSamples = onSamples;
    this.onEnd = onEnd;
    this.stream = null;
    this.turn = 0;
  }

  // anew: with a new audio context too, for when the old one has stalled.
  async start(deviceId, rate, anew) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(window.isSecureContext === false ? t('The microphone only works on a secure (https) page.') : t('This browser gives no access to the microphone.'));
    }
    this.stop();
    const turn = ++this.turn;
    if (anew) await dropContext();
    // Ask for the bare signal: call processing treats steady tones as noise.
    const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false, voiceIsolation: false, channelCount: { ideal: 1 } };
    if (rate) audio.sampleRate = { ideal: rate };
    if (deviceId) audio.deviceId = { exact: deviceId };
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: audio }); } catch (e) {
      if (!deviceId || e.name === 'NotAllowedError') throw e;
      delete audio.deviceId; // the chosen microphone is gone: take the default one
      stream = await navigator.mediaDevices.getUserMedia({ audio: audio });
    }
    // Asked again meanwhile: this answer came too late.
    if (turn !== this.turn) { stream.getTracks().forEach((t) => t.stop()); throw new Error('late'); }
    this.stream = stream;
    // A context keeps the rate it was made with. One from a Bluetooth headset in call quality
    // would cut the treble of the next microphone, so then a new one is made, at the
    // microphone's own rate if the system still offers less.
    const poor = () => !rate && ctx && ctx.sampleRate < 44100;
    if (poor()) await dropContext();
    let c = await audioContext(rate || 0);
    const track = stream.getAudioTracks()[0], own = Math.min(48000, (track.getSettings && track.getSettings().sampleRate) || 0);
    if (poor() && own > c.sampleRate) c = await audioContext(own);
    try { this.source = c.createMediaStreamSource(stream); } catch (e) {
      // Some browsers refuse a rate that differs from the microphone's.
      c = await audioContext(0);
      this.source = c.createMediaStreamSource(stream);
    }
    this.mute = c.createGain();
    this.mute.gain.value = 0;
    this.mute.connect(c.destination);
    if (c.audioWorklet) {
      if (!c.workletReady) { await c.audioWorklet.addModule('js/capture-worklet.js'); c.workletReady = true; }
      this.node = new AudioWorkletNode(c, 'klankbeeld-capture');
      this.node.port.onmessage = (e) => { if (this.stream === stream) this.onSamples(e.data); };
    } else {
      this.node = c.createScriptProcessor(1024, 1, 1); // older iPhones
      this.node.onaudioprocess = (e) => { if (this.stream === stream) this.onSamples(new Float32Array(e.inputBuffer.getChannelData(0))); };
    }
    this.source.connect(this.node);
    this.node.connect(this.mute);
    this.track = track;
    this.opened = track.label;
    this.track.onended = () => { if (this.stream === stream) { this.stop(); this.onEnd(); } };
    this.rate = c.sampleRate;
    return this.rate;
  }

  stop() {
    if (!this.stream) return;
    this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null;
    try { this.source.disconnect(); this.node.disconnect(); this.mute.disconnect(); } catch (e) { /* the context was closed */ }
  }

  // Whether the browser has put another microphone behind the same stream.
  get swapped() { return !!this.stream && !!this.opened && !!this.track.label && this.track.label !== this.opened; }

  // What is known about the input: name, kind, rate, and what the browser does to it.
  info() {
    if (!this.stream) return null;
    const s = this.track.getSettings ? this.track.getSettings() : {}, name = cleanName(this.track.label);
    const names = { echoCancellation: t('echo cancellation'), noiseSuppression: t('noise reduction'), autoGainControl: t('automatic gain'), voiceIsolation: t('voice isolation') };
    const on = Object.keys(names).filter((k) => s[k] && s[k] !== 'none').map((k) => names[k]);
    const silent = ['echoCancellation', 'noiseSuppression', 'autoGainControl'].filter((k) => s[k] === undefined).map((k) => names[k]);
    return { name: name, kind: kindOf(this.track.label), rate: this.rate, deviceRate: s.sampleRate, deviceId: s.deviceId, on: on, unknown: silent };
  }
}

export function cleanName(label) {
  return (label || '').replace(/^(Default|Standaard|Communications)\s*-\s*/i, '').replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)/i, '') || t('Microphone');
}

export function kindOf(label) {
  if (/bluetooth|airpod|hands-?free|headset|buds|\bbeats\b|jabra|wh-1000|wf-1000/i.test(label)) return 'bluetooth';
  if (/built-?in|macbook|imac|internal|ingebouwd|iphone|ipad|speakerphone|array/i.test(label)) return 'built-in';
  if (/usb|boya|\bby-|external|wired|r[oø]de|scarlett|focusrite|shure|interface|line in/i.test(label)) return 'external';
  return '';
}

export async function devices() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return { inputs: [], outputs: [] };
  const all = await navigator.mediaDevices.enumerateDevices();
  const pick = (kind) => all.filter((d) => d.kind === kind && d.label && d.deviceId !== 'communications');
  return { inputs: pick('audioinput'), outputs: canChooseOutput() ? pick('audiooutput') : [] };
}

export const canChooseOutput = () => !!(Context && Context.prototype.setSinkId);
export async function setOutput(id) {
  if (ctx && ctx.setSinkId) await ctx.setSinkId(id === 'default' ? '' : id);
}

/* ---------- Input gain ---------- */

/*
 * A fixed gain in dB for each microphone, kept in this browser, because each browser
 * hands over the same microphone at its own level. Firefox on Android gives it about
 * 22 dB softer than Chrome does (measured on one phone), so there it starts at that.
 */
const GAINS = 'klankbeeld-gain', soft = /Android/.test(navigator.userAgent) && /Firefox\//.test(navigator.userAgent);
let gains = {};
try { gains = JSON.parse(localStorage.getItem(GAINS) || '{}') || {}; } catch (e) { /* nothing kept */ }
export const inputGain = (name) => (typeof gains[name] === 'number' ? gains[name] : soft ? 22 : 0);
export function setInputGain(name, db) {
  gains[name] = db;
  try { localStorage.setItem(GAINS, JSON.stringify(gains)); } catch (e) { /* not kept, still applied */ }
}

/* ---------- Test sounds ---------- */

/*
 * Plays one sound at a time: noise round and round, a sweep once, or a tone ('tone') until
 * stop(). The browser's own oscillator leaves out the overtones of a square or a sawtooth
 * that the sampling rate cannot hold, so nothing false shows up in the picture.
 */
export class TestSound {
  constructor(onChange) { this.onChange = onChange; this.kind = ''; this.volume = 0.4; this.shape = 'sine'; this.f = 440; }

  // The volume runs from silent to full in decibels, as the ear hears it.
  get gain() { return this.volume > 0 ? Math.pow(10, -2.5 * (1 - this.volume)) * (this.node && this.node.frequency ? SHAPES[this.shape] : 1) : 0; }

  async play(kind) {
    this.stop();
    this.kind = kind;
    this.onChange();
    const c = await audioContext();
    if (this.kind !== kind || this.node) return; // something else was chosen meanwhile
    const s = SWEEPS[kind], now = c.currentTime + 0.01, g = this.level = c.createGain(), n = this.node = s || kind === 'tone' ? c.createOscillator() : this.noise(c, kind);
    this.context = c;
    // Noise fades in slowly, a tone only enough not to click.
    g.gain.setValueAtTime(0, now);
    g.gain.setTargetAtTime(this.gain, now, n.frequency ? 0.008 : 0.4);
    if (n.frequency) {
      n.type = this.shape;
      n.frequency.setValueAtTime(this.within(s ? s[0] : this.f), now);
    }
    if (s) {
      n.frequency.exponentialRampToValueAtTime(s[1], now + s[2]);
      g.gain.setTargetAtTime(0, now + s[2] - 0.04, 0.008);
    }
    n.onended = () => {
      n.disconnect(); g.disconnect();
      if (this.node === n) { this.node = null; this.kind = ''; this.onChange(); }
    };
    n.connect(g);
    g.connect(c.destination);
    n.start(now);
    if (s) { this.until = now + s[2]; n.stop(this.until); }
  }
  noise(c, kind) {
    const parts = makeSound(kind, c.sampleRate), b = c.createBuffer(parts.length, parts[0].length, c.sampleRate), n = c.createBufferSource();
    parts.forEach((x, i) => b.getChannelData(i).set(x));
    n.buffer = b;
    n.loop = true;
    return n;
  }
  within(f) { return Math.min(f, 0.45 * this.context.sampleRate); }
  setFrequency(f) {
    this.f = f;
    if (this.kind === 'tone' && this.node) this.node.frequency.setTargetAtTime(this.within(f), this.context.currentTime, 0.01);
    this.onChange();
  }
  setShape(shape) {
    this.shape = shape;
    if (this.node && this.node.frequency) { this.node.type = shape; this.setVolume(this.volume); }
    this.onChange();
  }
  setVolume(v) {
    this.volume = v;
    if (!this.node) return;
    this.level.gain.cancelScheduledValues(this.context.currentTime);
    this.level.gain.setTargetAtTime(this.gain, this.context.currentTime, 0.05);
    if (SWEEPS[this.kind]) this.level.gain.setTargetAtTime(0, this.until - 0.04, 0.008);
  }
  stop() {
    if (!this.kind) return;
    const n = this.node, g = this.level, c = this.context;
    this.kind = '';
    this.node = null;
    if (n && c.state !== 'closed') {
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0, c.currentTime, n.frequency ? 0.015 : 0.06);
      n.stop(c.currentTime + 0.5);
    }
    this.onChange();
  }
  // Another microphone rate replaces the audio context, which silences everything in it.
  carryOn() { if (this.node && this.context !== ctx) this.play(this.kind); }
}

/* ---------- Playback ---------- */

export class Player {
  constructor(onChange) { this.onChange = onChange; this.what = null; }

  async play(buffer, offset, what, onEnd) {
    this.stop();
    const c = await audioContext();
    const n = this.node = c.createBufferSource();
    n.buffer = buffer;
    n.connect(c.destination);
    this.what = what;
    this.offset = offset;
    this.length = buffer.duration;
    this.began = c.currentTime + 0.02;
    n.start(this.began, offset);
    n.onended = () => { if (this.node !== n) return; this.node = null; this.what = null; this.onChange(); if (onEnd) onEnd(); };
    this.onChange();
  }
  // Seconds into the buffer that are being heard now.
  position() {
    if (!this.node) return this.offset || 0;
    return Math.max(this.offset, Math.min(this.length, this.offset + ctx.currentTime - this.began - (ctx.outputLatency || ctx.baseLatency || 0)));
  }
  stop() {
    if (!this.node) return;
    const n = this.node;
    this.node = null;
    this.what = null;
    try { n.stop(); } catch (e) { /* had not started */ }
    n.disconnect();
    this.onChange();
  }
}

export function bufferFrom(samples, rate) {
  const b = (ctx || new Context()).createBuffer(1, Math.max(1, samples.length), rate);
  b.getChannelData(0).set(samples);
  return b;
}

export async function decode(arrayBuffer) {
  const c = await audioContext();
  return new Promise((resolve, reject) => {
    const p = c.decodeAudioData(arrayBuffer, resolve, (e) => reject(e || new Error(t('Unknown sound format'))));
    if (p && p.catch) p.catch(reject);
  });
}

/* ---------- The filter check ---------- */

/*
 * Plays a steady tone, then the same tone 18 dB softer, while levelAt(f, t0, t1)
 * reads back what the microphone picked up. Noise reduction makes the steady tone
 * fade; automatic gain makes the soft tone swell. The first tone can not be much shorter:
 * the noise reduction in Chrome leaves a new tone alone for more than two seconds, and has
 * taken off about 8 dB after three and a half (measured).
 */
export const CHECK = { f: 1000, loud: 3.5, soft: 1 };

// Beeps for as long as wanted() says so. Tells whether the tones were played to the end.
export async function playCheckTone(wanted) {
  const c = await audioContext(), o = c.createOscillator(), g = c.createGain(), t = c.currentTime + 0.05, end = t + CHECK.loud + CHECK.soft;
  o.frequency.value = CHECK.f;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.25, t + 0.05);
  g.gain.setValueAtTime(0.25, t + CHECK.loud);
  g.gain.linearRampToValueAtTime(0.25 * Math.pow(10, -18 / 20), t + CHECK.loud + 0.05);
  g.gain.setTargetAtTime(0, end, 0.02);
  o.connect(g); g.connect(c.destination);
  o.start(t); o.stop(end + 0.2);
  while (c.currentTime < end) {
    if (c.state === 'closed') return false;
    if (!wanted()) {
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setTargetAtTime(0, c.currentTime, 0.02);
      o.stop(c.currentTime + 0.2);
      return false;
    }
    await new Promise((r) => setTimeout(r, 30));
  }
  return true;
}

export function judgeCheck(level) {
  const L = CHECK.loud, before = level(-1.2, -0.2), early = level(0.5, 1), late = level(L - 0.4, L - 0.1);
  const softEarly = level(L + 0.35, L + 0.55), softLate = level(L + 0.7, L + 0.95);
  if (early - before < 20) return { result: 'unheard', text: t('The microphone barely heard the tone. Turn the volume up, use the speaker instead of headphones, and try again.') };
  if (early - late > 4) return { result: 'filtered', text: t('The steady tone faded by {0} dB. Something is reducing noise, and it treats held notes as noise.', Math.round(early - late)) };
  if (softEarly - before < 8) return { result: 'unsure', text: t('The steady tone stayed level, which is a good sign. The soft tone was too close to the background to check automatic gain.') };
  if (softLate - softEarly > 4 || late - softLate < 12) return { result: 'filtered', text: t('The soft tone came back louder than it should. Automatic gain is changing your levels.') };
  return { result: 'clean', text: t('Both tones arrived as they were sent. Nothing seems to be filtering the sound.') };
}

// One tip for this device.
export function tip(kind) {
  if (kind === 'bluetooth') return t('Bluetooth microphones often switch to call quality and lose treble. Use a built-in, wired or USB microphone, and keep Bluetooth for listening.');
  const ua = navigator.userAgent;
  if (/Android/.test(ua)) return t('Some Android phones filter their own microphone before the browser gets it. A wired or USB microphone often avoids that.');
  if (/iPhone|iPad/.test(ua)) return t('While Klankbeeld listens, open Control Centre and set Mic Mode to Standard, not Voice Isolation.');
  if (/Mac/.test(ua)) return t('While Klankbeeld listens, click the microphone or video icon in the menu bar and set Mic Mode to Standard, not Voice Isolation.');
  return t('Check the sound settings of your computer for “enhancements” or noise reduction, and switch them off.');
}
