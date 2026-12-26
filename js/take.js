/*
 * A take is a stretch of sound with everything known about it: the samples, the
 * analysed rows behind the waterfall, and the marks on it. The live microphone,
 * an opened file and a pinned section are all takes.
 *
 * Times are in seconds from the start of the take.
 */
import { t } from './i18n.js';
import './dsp.js';

const KB = self.KB;
const PCM_CHUNK = 65536;
const ROW_CHUNK = 256;

export const POWER = new Float32Array(256);
for (let i = 1; i < 256; i++) POWER[i] = Math.pow(10, KB.toDb(i) / 10);

export function toInt16(x) {
  const v = Math.round(x * 32767);
  return v > 32767 ? 32767 : v < -32768 ? -32768 : v;
}

let nextKey = 1;

const BREAK = 0.3; // seconds of silence where the microphone changes

// Fills in what an earlier era has of out, which starts at sample `from` at `rate`.
function convert(e, rate, from, out) {
  const a = Math.max(0, Math.ceil(e.from * rate) - from), b = Math.min(out.length, Math.floor(e.to * rate) - from);
  const sample = (p) => { const c = p < e.length && e.pcm[Math.floor(p / PCM_CHUNK) - e.pcmStart]; return c ? c[p % PCM_CHUNK] : 0; };
  if (e.rate === rate) { for (let i = a; i < b; i++) out[i] = sample(from + i); return; }
  // A windowed sinc, wider when the rate goes down so that no treble folds back.
  const cut = Math.min(1, rate / e.rate) * 0.96, half = Math.ceil(10 / cut);
  for (let i = a; i < b; i++) {
    const at = (from + i) * e.rate / rate, first = Math.floor(at) - half + 1;
    let sum = 0, all = 0;
    for (let p = Math.max(0, first); p < first + 2 * half; p++) {
      const d = p - at, x = Math.PI * cut * d, w = (d ? Math.sin(x) / x : 1) * (0.5 + 0.5 * Math.cos(Math.PI * d / half));
      sum += w * sample(p); all += w;
    }
    const v = Math.round(sum / all);
    out[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : v;
  }
}

export class Take {
  constructor(rate, started) {
    this.key = nextKey++;
    this.rate = rate;
    this.started = started || new Date();
    this.title = '';
    this.segs = [];
    this.marks = [];
    this.markIndex = {};
    this.song = [];        // each change of chord or tempo: { kind: 'chord' | 'tempo', t, value }
    this.bookmarks = [];
    this.ranges = [];      // marked on the waterfall: { t0, t1, open }
    this.pcm = [];         // Int16Array pieces of PCM_CHUNK samples
    this.pcmStart = 0;     // number of pieces already forgotten
    this.length = 0;       // samples received
    this.eras = [];        // sound from earlier microphones: { rate, from, to (seconds), length, pcm, pcmStart }
    this.breaks = [];      // where the microphone changed: { t0, t1, name }
    this.eraStart = 0;     // first sample of the microphone in use
    this.duration = 0;     // seconds, for finished takes
    this.version = 0;      // goes up when old rows change
  }

  /* ----- samples ----- */

  addSamples(x) {
    for (let i = 0; i < x.length;) {
      const slot = Math.floor(this.length / PCM_CHUNK) - this.pcmStart, at = this.length % PCM_CHUNK;
      if (!this.pcm[slot]) this.pcm[slot] = new Int16Array(PCM_CHUNK);
      const n = Math.min(x.length - i, PCM_CHUNK - at), c = this.pcm[slot];
      for (let j = 0; j < n; j++) c[at + j] = toInt16(x[i + j]);
      i += n;
      this.length += n;
    }
  }

  // Goes on with another microphone, perhaps at another rate, after a short silence. The
  // sound so far keeps its own rate and is converted when it is asked for.
  goOn(rate, name) {
    const now = this.length / this.rate, begin = this.eraStart / this.rate;
    if (this.length > this.eraStart) this.eras.push({ rate: this.rate, from: begin, to: now, length: this.length, pcm: this.pcm, pcmStart: this.pcmStart });
    this.rate = rate;
    this.length = this.eraStart = Math.round((now + BREAK) * rate);
    this.pcm = [];
    this.pcmStart = Math.floor(this.length / PCM_CHUNK);
    this.breaks.push({ t0: now, t1: this.length / rate, name: name });
    return this.length / rate;
  }

  get firstSample() {
    const e = this.eras[0];
    return e ? Math.ceil(Math.max(e.from, e.pcmStart * PCM_CHUNK / e.rate) * this.rate) : Math.max(this.eraStart, this.pcmStart * PCM_CHUNK);
  }

  copyInt16(from, to) {
    from = Math.max(this.firstSample, Math.floor(from));
    to = Math.min(this.length, Math.floor(to));
    const out = new Int16Array(Math.max(0, to - from));
    if (from < this.eraStart) this.eras.forEach((e) => convert(e, this.rate, from, out));
    for (let i = Math.max(0, this.eraStart - from); i < out.length;) {
      const p = from + i, c = this.pcm[Math.floor(p / PCM_CHUNK) - this.pcmStart], at = p % PCM_CHUNK;
      const n = Math.min(out.length - i, PCM_CHUNK - at);
      out.set(c.subarray(at, at + n), i);
      i += n;
    }
    return out;
  }

  // The same interface as the sources below, for analysis and saving.
  read(from, count) {
    return Promise.resolve(int16ToFloat(this.copyInt16(from, from + count)));
  }

  /* ----- rows ----- */

  begin(id, t0, config) {
    // Listening starts afresh, so what went before ends here.
    ['chord', 'tempo'].forEach((kind) => { if (this.songAt(kind, t0)) this.song.push({ kind: kind, t: t0, value: 0 }); });
    this.segs.push({
      id: id, window: config.window, t0: t0, dt: config.hop / config.rate, layout: KB.makeLayout(config.rate, config.fftSize, config.decimations),
      noise: KB.noiseBandwidth(config.window), chunks: [], peaks: [], first: 0, count: 0, markShift: 0
    });
  }

  addRows(m) {
    const s = this.segs[this.segs.length - 1];
    if (!s || s.id !== m.seg) return false; // left over from before a change of settings
    const bins = s.layout.bins;
    for (let i = 0; i < m.count;) {
      const slot = Math.floor(s.count / ROW_CHUNK), at = s.count % ROW_CHUNK;
      if (!s.chunks[slot]) s.chunks[slot] = new Uint8Array(ROW_CHUNK * bins);
      const n = Math.min(m.count - i, ROW_CHUNK - at);
      s.chunks[slot].set(m.rows.subarray(i * bins, (i + n) * bins), at * bins);
      i += n;
      s.count += n;
    }
    for (let i = 0; i < m.peaks.length; i++) s.peaks.push(m.peaks[i]);
    for (let i = 0; i < m.marks.length; i += 8) this.mark(s, m.marks, i);
    (m.song || []).forEach((x) => { this.song.push({ kind: x.kind, t: Math.max(s.t0, x.t + s.markShift), value: x.value }); });
    return true;
  }

  mark(s, a, i) {
    const t = a[i + 7] + s.markShift;
    if (t < s.t0) return;
    const key = s.id + ':' + a[i] + ':' + a[i + 6];
    let m = this.markIndex[key];
    if (!m) {
      m = this.markIndex[key] = { key: key, seg: s.id, id: a[i], t: t, open: false };
      this.marks.push(m);
    }
    m.t = t; m.f = a[i + 1]; m.db = a[i + 2]; m.held = !!a[i + 3]; m.n = a[i + 5];
    // From music.js: a note out of a mix, from when it sounds, and whether it lasts.
    m.mix = a[i + 6] === 1;
    if (m.mix) { m.from = a[i + 4] + s.markShift; m.long = a[i + 3] === 2; } else m.root = a[i + 4];
  }

  // The chord or tempo at time t, or nothing.
  songAt(kind, t) {
    for (let i = this.song.length - 1; i >= 0; i--) if (this.song[i].kind === kind && this.song[i].t <= t) return this.song[i].value;
    return 0;
  }

  get end() {
    const s = this.segs[this.segs.length - 1];
    return s ? s.t0 + s.count * s.dt : 0;
  }
  get begins() {
    const s = this.segs[0];
    return s ? s.t0 + s.first * s.dt : 0;
  }

  segAt(t) {
    for (let i = this.segs.length - 1; i > 0; i--) if (t >= this.segs[i].t0 && this.segs[i].count) return this.segs[i];
    return this.segs[0];
  }

  // Row i of a segment was finished at t0 + (i + 1) * dt.
  static rowIndex(s, t) {
    return Math.min(s.count - 1, Math.max(s.first, Math.round((t - s.t0) / s.dt) - 1));
  }

  peaksAt(t) {
    const s = this.segAt(t);
    if (!s || !s.count) return null;
    return s.peaks[Take.rowIndex(s, t) - s.first] || null;
  }

  // Bytes of one row as [array, offset].
  static row(s, i) {
    return [s.chunks[Math.floor(i / ROW_CHUNK)], (i % ROW_CHUNK) * s.layout.bins];
  }

  /* ----- forgetting and redoing ----- */

  forgetBefore(t) {
    this.eras.forEach((e) => { while (e.pcm.length && (e.pcmStart + 1) * PCM_CHUNK < t * e.rate) { e.pcm.shift(); e.pcmStart++; } });
    while (this.eras.length && (this.eras[0].to < t || !this.eras[0].pcm.length)) this.eras.shift();
    this.breaks = this.breaks.filter((b) => b.t1 >= t);
    this.ranges = this.ranges.filter((r) => r.open || r.t1 >= t);
    this.ranges.forEach((r) => { r.t0 = Math.max(r.t0, t); });
    while (this.pcm.length > 1 && (this.pcmStart + 1) * PCM_CHUNK < t * this.rate) { this.pcm.shift(); this.pcmStart++; }
    while (this.segs.length > 1 && this.segs[1].t0 < t) { this.segs.shift(); this.version++; }
    const s = this.segs[0];
    if (s) {
      while (s.t0 + (s.first + ROW_CHUNK) * s.dt < t && s.first + ROW_CHUNK < s.count) {
        s.chunks[Math.floor(s.first / ROW_CHUNK)] = null;
        s.peaks.splice(0, ROW_CHUNK);
        s.first += ROW_CHUNK;
      }
    }
    this.dropMarks((m) => m.t < t);
    // The chord that sounded then goes on.
    ['chord', 'tempo'].forEach((kind) => {
      const old = this.song.filter((x) => x.kind === kind && x.t < t), last = old.pop();
      this.song = this.song.filter((x) => old.indexOf(x) < 0);
      if (last) last.t = t;
    });
  }

  // Drop the analysis from time t on, so it can be redone with other settings.
  cutAfter(t) {
    this.segs = this.segs.filter((s) => s.t0 < t - 1e-9);
    const s = this.segs[this.segs.length - 1];
    if (s) {
      s.count = Math.max(s.first, Math.min(s.count, Math.floor((t - s.t0) / s.dt + 1e-6)));
      s.peaks.length = Math.min(s.peaks.length, s.count - s.first);
      if (s.count === s.first) this.segs.pop();
    }
    this.dropMarks((m) => m.t >= t);
    this.song = this.song.filter((x) => x.t < t);
    this.version++;
  }
  dropMarks(old) {
    this.marks = this.marks.filter((m) => {
      if (!old(m)) return true;
      delete this.markIndex[m.key];
      return false;
    });
  }

  // Puts analysis that was redone elsewhere, on the same clock, in place of the old
  // from t0 on. The rows that came in meanwhile, in the last segment, are added to it,
  // so that what is remembered over a longer time goes on without a break.
  replace(t0, redone) {
    const now = this.segs[this.segs.length - 1], s = redone.segs[0], marks = this.marks.filter((m) => m.t >= now.t0), song = this.song.filter((x) => x.t >= now.t0), bins = s.layout.bins;
    for (let i = now.first; i < now.count; i++) {
      const slot = Math.floor(s.count / ROW_CHUNK), r = Take.row(now, i);
      if (!s.chunks[slot]) s.chunks[slot] = new Uint8Array(ROW_CHUNK * bins);
      s.chunks[slot].set(r[0].subarray(r[1], r[1] + bins), (s.count % ROW_CHUNK) * bins);
      s.count++;
    }
    s.peaks = s.peaks.concat(now.peaks);
    s.id = now.id;
    s.markShift = now.markShift;
    this.cutAfter(t0);
    this.segs.push(s);
    this.marks = this.marks.concat(redone.marks.filter((m) => m.t < now.t0), marks);
    this.marks.forEach((m) => { this.markIndex[m.key] = m; });
    this.song = this.song.concat(redone.song.filter((x) => x.t < now.t0), song);
  }

  // A copy of a stretch of time that lives on when this take forgets it.
  section(t0, t1) {
    t0 = Math.max(t0, this.begins, this.firstSample / this.rate);
    t1 = Math.min(t1, this.end);
    const out = new Take(this.rate, this.started);
    out.offset = (this.offset || 0) + t0;
    out.title = this.title;
    const pcm = this.copyInt16(t0 * this.rate, t1 * this.rate);
    out.length = pcm.length;
    for (let i = 0; i < pcm.length; i += PCM_CHUNK) {
      const c = new Int16Array(PCM_CHUNK);
      c.set(pcm.subarray(i, i + PCM_CHUNK));
      out.pcm.push(c);
    }
    this.segs.forEach((s) => {
      const a = Math.max(s.first, Math.ceil((t0 - s.t0) / s.dt)), b = Math.min(s.count, Math.floor((t1 - s.t0) / s.dt));
      if (b <= a) return;
      const n = { id: s.id, window: s.window, t0: s.t0 + a * s.dt - t0, dt: s.dt, layout: s.layout, noise: s.noise, chunks: [], peaks: [], first: 0, count: b - a, markShift: 0 };
      const bins = s.layout.bins;
      for (let i = a; i < b; i++) {
        const j = i - a, slot = Math.floor(j / ROW_CHUNK);
        if (!n.chunks[slot]) n.chunks[slot] = new Uint8Array(ROW_CHUNK * bins);
        const r = Take.row(s, i);
        n.chunks[slot].set(r[0].subarray(r[1], r[1] + bins), (j % ROW_CHUNK) * bins);
        n.peaks.push(s.peaks[i - s.first]);
      }
      out.segs.push(n);
    });
    out.marks = this.marks.filter((m) => m.t >= t0 && (m.long ? m.from : m.t) <= t1).map((m) => Object.assign({}, m, { t: Math.min(m.t, t1) - t0 }, m.mix ? { from: m.from - t0 } : null));
    ['chord', 'tempo'].forEach((kind) => { const v = this.songAt(kind, t0); if (v) out.song.push({ kind: kind, t: 0, value: v }); });
    this.song.forEach((x) => { if (x.t > t0 && x.t <= t1) out.song.push(Object.assign({}, x, { t: x.t - t0 })); });
    out.duration = out.length / out.rate;
    return out;
  }

  // Average power per bin of the longest analysed stretch: { layout, noise, power }.
  average() {
    if (!this.segs.length) return null;
    const s = this.segs.reduce((a, b) => (b.count - b.first > a.count - a.first ? b : a));
    const bins = s.layout.bins, sum = new Float64Array(bins), n = s.count - s.first;
    for (let i = s.first; i < s.count; i++) {
      const r = Take.row(s, i);
      for (let b = 0; b < bins; b++) sum[b] += POWER[r[0][r[1] + b]];
    }
    for (let b = 0; b < bins; b++) sum[b] /= Math.max(1, n);
    return { layout: s.layout, noise: s.noise, power: sum };
  }
}

export function int16ToFloat(x) {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] / 32767;
  return out;
}

/* ---------- Sources of finished sound: { rate, length, read(from, count) } ---------- */

// A recording. Pieces go into Blobs, which browsers move out of memory.
export class Recording {
  constructor(rate) {
    this.rate = rate;
    this.length = 0;
    this.started = new Date();
    this.blobs = [];
    this.piece = rate * 10;
    this.buf = new Int16Array(this.piece);
    this.n = 0;
    this.bookmarks = [];
  }
  add(x) {
    for (let i = 0; i < x.length; i++) {
      this.buf[this.n++] = toInt16(x[i]);
      if (this.n === this.piece) this.flush();
    }
    this.length += x.length;
  }
  flush() {
    if (!this.n) return;
    this.blobs.push(new Blob([this.buf.slice(0, this.n)]));
    this.n = 0;
  }
  finish() { this.flush(); this.buf = null; }
  async read(from, count) {
    const to = Math.min(this.length, from + count), out = new Float32Array(Math.max(0, to - from));
    for (let p = from; p < to;) {
      const piece = Math.floor(p / this.piece), at = p % this.piece, n = Math.min(to - p, this.piece - at);
      const part = this.blobs[piece].slice(at * 2, (at + n) * 2);
      out.set(int16ToFloat(new Int16Array(await new Response(part).arrayBuffer())), p - from);
      p += n;
    }
    return out;
  }
}

export function sourceFromBuffer(buffer) {
  const channels = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(buffer.getChannelData(c));
  return {
    rate: buffer.sampleRate, length: buffer.length,
    read: async (from, count) => {
      const to = Math.min(buffer.length, from + count), out = new Float32Array(Math.max(0, to - from));
      channels.forEach((d) => { for (let i = 0; i < out.length; i++) out[i] += d[from + i] / channels.length; });
      return out;
    }
  };
}

/* ---------- Analysing finished sound as fast as the device can ---------- */

function mirrored(x, length, before) {
  const out = new Float32Array(length), n = Math.min(length, x.length);
  for (let i = 0; i < n; i++) out[before ? length - 1 - i : i] = x[before ? i : x.length - 1 - i];
  return out;
}

let nextSeg = 1;
export const newSegId = () => nextSeg++;

// Analyses into `take`, and with `keep` stores the samples there too.
// Returns { done: Promise, cancel }.
export function analyse(source, take, config, progress, keep) {
  const worker = new Worker('js/analysis-worker.js');
  const lead = KB.leadFor(config), seg = newSegId(), step = Math.max(config.hop, Math.round(source.rate * 2));
  const total = source.length + 2 * lead;
  let at = -lead, waiting = 0, finished = 0, stopped = false;
  config = Object.assign({}, config, { lead: lead });
  take.begin(seg, 0, config);
  take.segs[take.segs.length - 1].markShift = -2 * lead / config.rate;
  // Before the start and after the end the sound is mirrored, which avoids a
  // bright splash where a recording begins or stops in the middle of a tone.
  const read = async (from) => {
    if (from < 0) return mirrored(await source.read(0, lead), lead, true);
    if (from >= source.length) return mirrored(await source.read(Math.max(0, source.length - lead), lead), lead, false);
    return source.read(from, step);
  };
  const done = new Promise((resolve, reject) => {
    const stop = () => { stopped = true; worker.terminate(); resolve(take); };
    let feeding = false;
    // One read at a time, so pieces cannot overtake each other.
    const feed = async () => {
      if (feeding) return;
      feeding = true;
      while (waiting < 3 && at < source.length + 1 && !stopped) {
        waiting++;
        const from = at;
        at = from < 0 ? 0 : from >= source.length ? Infinity : Math.min(source.length, from + step);
        const x = await read(from);
        if (stopped) break;
        if (keep && from >= 0 && from < source.length) take.addSamples(x);
        worker.postMessage({ type: 'pcm', samples: x }, [x.buffer]);
      }
      feeding = false;
    };
    const run = () => feed().catch((e) => { worker.terminate(); reject(e); });
    worker.onmessage = (e) => {
      take.addRows(e.data);
      waiting--;
      finished += e.data.samples;
      if (progress) progress(Math.min(1, finished / total));
      if (finished >= total) stop(); else run();
    };
    worker.onerror = (e) => { worker.terminate(); reject(new Error(e.message || t('The analysis stopped'))); };
    worker.postMessage({ type: 'start', seg: seg, config: config, skip: 2 * lead / config.hop });
    if (source.length) run(); else stop();
    take.cancel = stop;
  });
  return { done: done, cancel: () => take.cancel() };
}
