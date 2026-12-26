/* Turns analysed rows into pixels and curves. No interface code here. */
import { Take, POWER } from './take.js';
import { LUT_SIZE, hueOf } from './palettes.js';

const KB = self.KB;

/* ---------- The frequency axis ---------- */

// A view is { f0, f1, linear }. Positions run from 0 (left) to 1 (right).
export function freqAt(view, x) {
  return view.linear ? view.f0 + (view.f1 - view.f0) * x : view.f0 * Math.pow(view.f1 / view.f0, x);
}
export function xAt(view, f) {
  return view.linear ? (f - view.f0) / (view.f1 - view.f0) : Math.log(f / view.f0) / Math.log(view.f1 / view.f0);
}

// Fractional position of a frequency in a stored row.
export function binAt(layout, f) {
  const levels = layout.levels;
  for (let i = 0; i < levels.length; i++) {
    const L = levels[i];
    if (f <= (L.k1 + 1) * L.df || i === levels.length - 1) return Math.min(layout.bins - 1, Math.max(L.start - 1, 0, L.start + f / L.df - L.k0));
  }
  return 0;
}

const columnCache = new Map();

// For each pixel column: the bins it covers, or the place between two bins.
function columns(layout, view, width) {
  const key = [layout.key, view.f0, view.f1, view.linear, width].join('|');
  let c = columnCache.get(key);
  if (c) return c;
  c = { key: key, lo: new Int32Array(width), hi: new Int32Array(width), mix: new Float32Array(width), hue: new Uint32Array(width) };
  let p0 = binAt(layout, freqAt(view, 0));
  for (let x = 0; x < width; x++) {
    const f1 = freqAt(view, (x + 1) / width), p1 = binAt(layout, f1);
    const lo = Math.ceil(p0), hi = Math.ceil(p1) - 1;
    if (freqAt(view, x / width) > layout.rate / 2) { c.lo[x] = -1; } else if (hi >= lo) { c.lo[x] = lo; c.hi[x] = hi; } else {
      const m = (p0 + p1) / 2, b = Math.min(layout.bins - 2, Math.floor(m));
      c.lo[x] = b; c.hi[x] = -1; c.mix[x] = m - b;
    }
    c.hue[x] = hueOf(freqAt(view, (x + 0.5) / width)) * LUT_SIZE;
    p0 = p1;
  }
  if (columnCache.size > 12) columnCache.clear();
  columnCache.set(key, c);
  return c;
}

/* ---------- The waterfall ---------- */

// Paints any run of pixel rows of a take. One instance keeps its own scratch space.
export class Painter {
  constructor(sharp) { this.line = new Float32Array(0); this.sharp = sharp || 0; this.crisp = new Float32Array(0); }

  /*
   * A pure tone fills several bins, which looks like a glow around the line. This
   * darkens the flanks of every ridge in proportion to how far they are below it.
   * The ridge itself keeps its level, and nothing gets darker than the quietest
   * sound close by, so faint sound between the lines stays visible.
   */
  sharpen(a, o, bins) {
    if (this.crisp.length !== bins) { this.crisp = new Float32Array(bins); this.low = new Uint8Array(bins + 8).fill(255); }
    const out = this.crisp, k = this.sharp, low = this.low, end = o + bins;
    // The least of five neighbours; of three such groups below it is the least of thirteen.
    for (let b = 0; b < bins; b++) {
      const i = o + b;
      let m = a[i];
      if (b > 0 && a[i - 1] < m) m = a[i - 1];
      if (b > 1 && a[i - 2] < m) m = a[i - 2];
      if (i + 1 < end && a[i + 1] < m) m = a[i + 1];
      if (i + 2 < end && a[i + 2] < m) m = a[i + 2];
      low[b + 4] = m;
    }
    for (let b = 0; b < bins; b++) {
      const v = a[o + b];
      let m = v;
      if (b > 0 && a[o + b - 1] > m) m = a[o + b - 1];
      if (b > 1 && a[o + b - 2] > m) m = a[o + b - 2];
      if (b < bins - 1 && a[o + b + 1] > m) m = a[o + b + 1];
      if (b < bins - 2 && a[o + b + 2] > m) m = a[o + b + 2];
      const x = v - k * (m - v);
      let least = low[b + 4];
      if (low[b] < least) least = low[b];
      if (low[b + 8] < least) least = low[b + 8];
      out[b] = x > least ? x : least;
    }
    return out;
  }

  // One analysed row as levels per pixel, keeping the loudest of what is there.
  addRow(s, i, c, line) {
    const r = Take.row(s, i), lo = c.lo, hi = c.hi, mix = c.mix;
    let a = r[0], o = r[1];
    if (this.sharp) { a = this.sharpen(a, o, s.layout.bins); o = 0; }
    for (let x = 0; x < line.length; x++) {
      const l = lo[x];
      if (l < 0) continue;
      let v;
      if (hi[x] < 0) v = a[o + l] + (a[o + l + 1] - a[o + l]) * mix[x];
      else { v = a[o + l]; for (let b = l + 1; b <= hi[x]; b++) if (a[o + b] > v) v = a[o + b]; }
      if (v > line[x]) line[x] = v;
    }
  }

  // Paints time t (seconds, lasting px seconds) into out[at...]. False: no sound there.
  // With `keep`, the levels are stored there too, to colour the row again later.
  paint(take, view, width, t, px, lut, out, at, keep) {
    if (this.line.length !== width) { this.line = new Float32Array(width); this.have = ''; }
    const line = this.line, s = take.segAt(t + px / 2);
    if (!s || s.count <= s.first || t + px < s.t0 + s.first * s.dt || t > s.t0 + (s.count + 1) * s.dt) {
      out.fill(lut[0], at, at + width);
      if (keep) keep.fill(0, at, at + width);
      return false;
    }
    const c = columns(s.layout, view, width);
    const from = (t - s.t0) / s.dt - 1, to = from + px / s.dt;
    let first = Math.max(s.first, Math.ceil(from)), last = Math.min(s.count - 1, Math.ceil(to) - 1);
    // Several pixels per row: repeat the nearest one, which keeps edges crisp.
    if (last < first) first = last = Math.min(s.count - 1, Math.max(s.first, Math.round((from + to) / 2)));
    const key = [take.key, take.version, s.id, c.key, this.sharp, first, last].join('/');
    if (key !== this.have) {
      this.have = key;
      line.fill(0);
      for (let i = first; i <= last; i++) this.addRow(s, i, c, line);
    }
    const scale = (LUT_SIZE - 1) / 255, hue = c.hue;
    if (keep) for (let x = 0; x < width; x++) keep[at + x] = line[x] * scale;
    if (lut.length > LUT_SIZE) for (let x = 0; x < width; x++) out[at + x] = lut[hue[x] + ((line[x] * scale) | 0)];
    else for (let x = 0; x < width; x++) out[at + x] = lut[(line[x] * scale) | 0];
    return true;
  }
}

const BUDGET = 8;            // milliseconds of painting per frame while the picture changes

/*
 * The flowing picture. A canvas is used as a ring: a pixel row is painted once and
 * then only moves, until the view changes. Repainting all of it takes several frames.
 * Meanwhile the last finished picture is shown stretched into place, on top of a
 * coarse one for the parts it does not reach, so dragging an axis stays fluent.
 */
export class Waterfall {
  constructor() {
    this.ring = this.makeRing();
    this.back = this.makeRing();
    this.coarse = document.createElement('canvas');
    this.painter = new Painter();
    this.cost = 0.05;          // milliseconds per painted row, measured
  }

  makeRing() {
    const canvas = document.createElement('canvas');
    return { canvas: canvas, ctx: canvas.getContext('2d', { alpha: false }), key: '', look: '', ids: new Float64Array(0), levels: new Uint16Array(0), whole: false };
  }

  // Shows the rows up to number `top`, each lasting px seconds, newest at the top.
  draw(target, take, view, top, px, lut, lutKey, x, y, w, h, sharp) {
    this.painter.sharp = sharp || 0;
    if (w < 1 || h < 1) return;
    const look = [take.key, view.linear, w, h].join('|'), key = [look, take.version, sharp, view.f0, view.f1, px].join('|');
    const fresh = key !== this.ring.key;
    if (fresh) {
      if (this.ring.whole) { const r = this.ring; this.ring = this.back; this.back = r; }
      const r = this.ring;
      if (r.canvas.width !== w || r.canvas.height !== h) { r.canvas.width = w; r.canvas.height = h; r.ids = new Float64Array(h); r.levels = new Uint16Array(w * h); }
      r.ids.fill(NaN);
      Object.assign(r, { key: key, look: look, view: { f0: view.f0, f1: view.f1, linear: view.linear }, px: px, lutKey: lutKey, whole: false });
    }
    // Other colours only: the levels are known, so everything changes at once.
    if (this.ring.lutKey !== lutKey) this.recolour(this.ring, take, view, lut, lutKey, w, h);
    const r = this.ring, slot = (k) => h - 1 - (((k % h) + h) % h), missing = [];
    for (let k = top; k > top - h; k--) if (r.ids[slot(k)] !== k) missing.push(k);

    const all = this.back.look !== look || missing.length * this.cost < BUDGET * 1.3;
    // A picture that changes again next frame is not worth the start of a sharp one.
    const count = all ? missing.length : fresh ? 0 : Math.max(8, Math.floor(BUDGET / this.cost));
    if (count) this.fill(r, take, view, missing.slice(0, count), px, lut, w, slot);
    r.top = top;
    r.whole = count >= missing.length;
    if (r.whole) { this.show(target, r, x, y, w, h, 1, 0, w); return; }

    if (this.back.lutKey !== lutKey) this.recolour(this.back, take, this.back.view, lut, lutKey, w, h);
    target.save();
    target.beginPath(); target.rect(x, y, w, h); target.clip();
    const at = (t) => y + top + 1 - t / px, b = this.back, x0 = x + xAt(view, b.view.f0) * w, x1 = x + xAt(view, b.view.f1) * w;
    const newest = at((b.top + 1) * b.px), oldest = at((b.top + 1 - h) * b.px);
    // Where the last picture does not reach: everything, or only some rows.
    const sides = x0 > x + 0.5 || x1 < x + w - 0.5, from = !sides && newest <= y + 0.5 ? Math.min(h, Math.max(0, Math.floor(oldest - y))) : 0;
    const to = !sides && oldest >= y + h - 0.5 ? Math.max(0, Math.min(h, Math.ceil(newest - y))) : h;
    if (to > from) this.rough(target, take, view, top, px, lut, x, y, w, from, to);
    this.show(target, b, x, newest, w, h, b.px / px, x0 - x, x1 - x0);
    for (let k = top; k > top - h; k--) {
      if (r.ids[slot(k)] !== k) continue;
      const first = k;
      while (k - 1 > top - h && r.ids[slot(k - 1)] === k - 1 && slot(k - 1) === slot(k) + 1) k--;
      target.drawImage(r.canvas, 0, slot(first), w, first - k + 1, x, y + top - first, w, first - k + 1);
    }
    target.restore();
  }

  /*
   * A band of columns from u0 to u1 with more contrast: every level moves away from the
   * average around it in the same row, up or down. So a peak gets lighter and a trough
   * darker. The push is soft and never reaches the end of the scale, so nothing clips.
   */
  band(target, view, lut, u0, u1, x, y) {
    const r = this.ring, w = r.canvas.width, h = r.canvas.height, n = u1 - u0, PUSH = 112; // 14 dB
    if (n < 1 || !r.view || r.view.f0 !== view.f0 || r.view.f1 !== view.f1) return;
    if (!this.strip) this.strip = document.createElement('canvas');
    const c = this.strip;
    if (c.width !== n || c.height !== h) { c.width = n; c.height = h; }
    const ctx = c.getContext('2d'), image = ctx.createImageData(n, h), out = new Uint32Array(image.data.buffer), levels = r.levels;
    const reach = Math.round(w * 0.07), a = Math.max(0, u0 - reach), b = Math.min(w, u1 + reach), hue = new Uint32Array(n);
    if (lut.length > LUT_SIZE) for (let i = 0; i < n; i++) hue[i] = hueOf(freqAt(view, (u0 + i + 0.5) / w)) * LUT_SIZE;
    let calm = -1;
    for (let j = 0; j < h; j++) {
      const k = r.top - j, slot = h - 1 - (((k % h) + h) % h), o = slot * w;
      if (r.ids[slot] !== k) continue; // not painted yet: the plain picture shows
      let sum = 0, count = 0;
      for (let i = a; i < b; i += 3, count++) sum += levels[o + i];
      calm = calm < 0 ? sum / count : calm + (sum / count - calm) * 0.2;
      for (let i = 0; i < n; i++) {
        const v = levels[o + u0 + i], off = v - calm, push = Math.min(PUSH, (off > 0 ? LUT_SIZE - 1 - v : v) / 2);
        out[j * n + i] = lut[hue[i] + ((v + push * Math.tanh(off / 64)) | 0)];
      }
    }
    ctx.putImageData(image, 0, 0);
    target.drawImage(c, x + u0, y);
  }

  // Paints rows, given from new to old, into a ring.
  fill(r, take, view, rows, px, lut, w, slot) {
    const t0 = performance.now();
    for (let i = 0; i < rows.length;) {
      let n = 1;
      while (i + n < rows.length && rows[i + n] === rows[i] - n && slot(rows[i + n]) === slot(rows[i]) + n) n++;
      const image = r.ctx.createImageData(w, n), out = new Uint32Array(image.data.buffer), keep = r.levels.subarray(slot(rows[i]) * w, (slot(rows[i]) + n) * w);
      for (let j = n - 1; j >= 0; j--) { this.painter.paint(take, view, w, rows[i + j] * px, px, lut, out, j * w, keep); r.ids[slot(rows[i + j])] = rows[i + j]; }
      r.ctx.putImageData(image, 0, slot(rows[i]));
      i += n;
    }
    if (rows.length > 30) this.cost += ((performance.now() - t0) / rows.length - this.cost) * 0.5;
  }

  recolour(r, take, view, lut, lutKey, w, h) {
    r.lutKey = lutKey;
    const image = r.ctx.createImageData(w, h), out = new Uint32Array(image.data.buffer), levels = r.levels;
    let hue = null;
    if (lut.length > LUT_SIZE) { hue = new Uint32Array(w); for (let x = 0; x < w; x++) hue[x] = hueOf(freqAt(view, (x + 0.5) / w)) * LUT_SIZE; }
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) out[i] = lut[hue ? hue[x] + levels[i] : levels[i]];
    r.ctx.putImageData(image, 0, 0);
  }

  // Draws a ring, stretched by `scale` in time and from left over `wide` in pitch.
  show(target, r, x, y, w, h, scale, left, wide) {
    const split = h - 1 - (((r.top % h) + h) % h), n = h - split;
    target.drawImage(r.canvas, 0, split, w, n, x + left, y, wide, n * scale);
    if (split) target.drawImage(r.canvas, 0, 0, w, split, x + left, y + n * scale, wide, split * scale);
  }

  // A quick picture of pixel rows from to to, with as many rows as time allows.
  rough(target, take, view, top, px, lut, x, y, w, from, to) {
    const n = Math.max(12, Math.min(to - from, Math.floor(BUDGET / this.cost))), step = (to - from) / n, c = this.coarse;
    if (c.width !== w || c.height < n) { c.width = w; c.height = Math.max(n, 64); }
    const ctx = c.getContext('2d', { alpha: false }), image = ctx.createImageData(w, n), out = new Uint32Array(image.data.buffer);
    for (let i = n - 1; i >= 0; i--) this.painter.paint(take, view, w, (top - from - (i + 0.5) * step) * px, px, lut, out, i * w);
    ctx.putImageData(image, 0, 0);
    target.drawImage(c, 0, 0, w, n, x, y + from, w, to - from);
  }

  // The same sound analysed again: its old picture may stay until the new one is painted.
  adopt(take) { [this.ring, this.back].forEach((r) => { r.look = r.look.replace(/^\d+/, take.key); }); }

  invalidate() { this.ring.key = this.back.key = this.back.look = ''; this.ring.whole = false; }
}

/*
 * Paints a whole stretch of time into a canvas: newest at the top, or lying down,
 * which reads from left to right with the high notes at the top.
 */
export function paintBlock(canvas, take, view, t0, t1, lut, sharp, lying) {
  const w = lying ? canvas.height : canvas.width, h = lying ? canvas.width : canvas.height;
  const image = new ImageData(w, h), out = new Uint32Array(image.data.buffer), px = (t1 - t0) / h, painter = new Painter(sharp);
  for (let y = h - 1; y >= 0; y--) painter.paint(take, view, w, t0 + (h - 1 - y) * px, px, lut, out, y * w);
  const ctx = canvas.getContext('2d');
  if (!lying) { ctx.putImageData(image, 0, 0); return; }
  const turned = ctx.createImageData(h, w), to = new Uint32Array(turned.data.buffer);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) to[(w - 1 - x) * h + h - 1 - y] = out[y * w + x];
  ctx.putImageData(turned, 0, 0);
}

/* ---------- Curves ---------- */

/*
 * Level in dB for each of n positions across the view. With smoothing, the power
 * within a band of 1/octaves octave is added up, so noise does not depend on the
 * FFT size and a single tone keeps its level. Without it every bin shows as it is,
 * with a tone drawn to its true tip. `mean` takes the average of the band instead of
 * its sum: a calm line at the height of the bare one.
 */
export function curve(spectrum, view, n, octaves, mean) {
  const layout = spectrum.layout, P = spectrum.power, bins = layout.bins, out = new Float32Array(n);
  const db = (p) => (p > 1e-13 ? 10 * Math.log10(p) : -130);
  if (!octaves) {
    const { lo, hi, mix } = columns(layout, view, n);
    for (let x = 0; x < n; x++) {
      const b = lo[x];
      if (b < 0) out[x] = -130;
      else if (hi[x] >= 0) { let v = 0; for (let k = b; k <= hi[x]; k++) if (P[k] > v) v = P[k]; out[x] = db(v); } else {
        // Zoomed in: a smooth line through the bins, which finds the tip between two.
        const i = Math.max(1, Math.min(bins - 3, b)), u = Math.min(1, Math.max(0, b + mix[x] - i));
        const a = db(P[i - 1]), c = db(P[i]), d = db(P[i + 1]), e = db(P[i + 2]);
        out[x] = c + 0.5 * u * (d - a + u * (2 * a - 5 * c + 4 * d - e + u * (3 * (c - d) + e - a)));
      }
    }
    return out;
  }
  const sum = new Float64Array(bins + 1);
  for (let b = 0; b < bins; b++) sum[b + 1] = sum[b] + (mean ? P[b] : P[b] / spectrum.noise / (1 + layout.blend[b]));
  const upTo = (p) => { const q = Math.min(bins - 1e-6, Math.max(0, p + 0.5)), i = Math.floor(q); return sum[i] + (sum[i + 1] - sum[i]) * (q - i); };
  const half = Math.pow(2, 0.5 / octaves);
  for (let x = 0; x < n; x++) {
    const f = freqAt(view, (x + 0.5) / n);
    if (f > layout.rate / 2) { out[x] = -130; continue; }
    const mid = binAt(layout, f);
    const p0 = Math.min(binAt(layout, f / half), mid - 1.5), p1 = Math.max(binAt(layout, f * half), mid + 1.5);
    out[x] = db((upTo(p1) - upTo(p0)) / (mean ? p1 - p0 : 1));
  }
  return out;
}

// The running average behind the graph, for any moment of any take.
export class Response {
  constructor() { this.key = ''; this.max = null; this.turn = 0; }

  at(take, t, ms) {
    const s = take.segAt(t);
    if (!s || s.count <= s.first) return null;
    const i = Take.rowIndex(s, t), bins = s.layout.bins, a = ms > 0 ? Math.exp(-s.dt * 1000 / ms) : 0;
    const key = take.key + '/' + take.version + '/' + s.id + '/' + ms;
    let from = this.i + 1;
    if (key !== this.key || i < this.i || i - this.i > 30) {
      this.power = new Float64Array(bins);
      if (key !== this.key) this.resetMax();
      this.key = key;
      from = Math.max(s.first, i - (a ? Math.ceil(4 * ms / 1000 / s.dt) : 0));
      this.power.fill(0);
      const r = Take.row(s, from);
      for (let b = 0; b < bins; b++) this.power[b] = POWER[r[0][r[1] + b]];
    }
    const P = this.power;
    for (let k = from; k <= i; k++) {
      const r = Take.row(s, k), A = r[0], o = r[1];
      for (let b = 0; b < bins; b++) P[b] = P[b] * a + POWER[A[o + b]] * (1 - a);
      // The highest ever is taken from the raw sound, never from the calm line.
      if (!this.max) this.max = new Float64Array(bins);
      for (let b = 0; b < bins; b++) { const v = POWER[A[o + b]]; if (v > this.max[b]) { this.max[b] = v; this.turn++; } }
    }
    this.i = i;
    if (!this.bare || this.bare.length !== bins) this.bare = new Float64Array(bins);
    const r = Take.row(s, i);
    for (let b = 0; b < bins; b++) this.bare[b] = POWER[r[0][r[1] + b]];
    // power is the calm version, bare the sound of this very moment. max.turn changes with it.
    return { layout: s.layout, noise: s.noise, power: P, bare: this.bare, max: { layout: s.layout, noise: s.noise, power: this.max || this.bare, turn: this.turn } };
  }

  resetMax() { this.max = null; this.turn++; }
}

const BLOCK = 0.5;           // seconds of sound that are summed up together
const GROUP = 16;            // blocks that are summed up once more, for the long spans

/*
 * The loudest each frequency has been over the last seconds or minutes, for several
 * time spans at once. Each block of sound is looked at once, so any moment is found
 * quickly, also while looking back; what is not known yet is worked out a little per
 * frame. A level that runs out falls down instead of jumping.
 */
export class Held {
  constructor() { this.key = ''; this.kinds = new Map(); this.lines = []; }

  // Averaging in seconds that suits a span, when longer is calmer.
  static calm(span) { return span < 2 ? 0.05 : span < 5 ? 0.1 : span / 60; }

  // Returns one power spectrum for each span, in the order given. Its `turn` changes with it.
  at(take, t, spans, dt, calm, budget) {
    const s = take.segAt(t);
    if (!s || s.count <= s.first) return [];
    const i = Take.rowIndex(s, t), bins = s.layout.bins, size = Math.max(1, Math.round(BLOCK / s.dt)), now = Math.floor(i / size);
    const key = [take.key, s.id, bins, size].join('/'), wanted = spans.join() + !!calm;
    if (key !== this.key) { this.key = key; this.kinds.clear(); this.wanted = ''; }
    if (wanted !== this.wanted) {
      this.wanted = wanted;
      this.lines = spans.map((span) => ({ span: span, window: calm ? Held.calm(span) : 0, blocks: Math.round(span / s.dt / size), now: -1, turn: 0, ready: false, wait: 0,
        top: new Uint8Array(bins), shown: new Float32Array(bins), power: new Float64Array(bins) }));
      this.i = -1;
    }
    const jump = this.i < 0 || i < this.i || i - this.i > 30, until = performance.now() + (budget === undefined ? 5 : budget);
    this.i = i;
    const current = this.loudest(s, now * size, i, 0);
    return this.lines.map((h) => {
      if (h.now !== now) { h.ready = false; h.wait = 0; }
      if (!h.ready) {
        const known = this.kind(h.window >= BLOCK ? 'mean' : 'top' + h.window), from = Math.max(0, now - h.blocks);
        h.ready = true;
        for (let b = now - 1; b >= from; b--) {
          if (known.has(b) || b * size < s.first) continue;
          if (performance.now() > until) { h.ready = false; break; }
          known.set(b, this.loudest(s, b * size, (b + 1) * size - 1, h.window));
        }
        if (h.ready || h.now !== now || ++h.wait % 12 === 0) this.sum(h, known, from, now, size, s.dt);
        h.now = now;
      }
      const fall = jump ? 255 : 160 * dt; // in half dB
      for (let k = 0; k < bins; k++) {
        const v = Math.max(h.top[k], h.window ? 0 : current[k], h.shown[k] - fall);
        if (v === h.shown[k]) continue;
        h.turn++;
        h.shown[k] = v;
        h.power[k] = POWER[Math.round(v)];
      }
      return { layout: s.layout, noise: s.noise, power: h.power, turn: h.turn };
    });
  }

  kind(name) {
    if (!this.kinds.has(name)) this.kinds.set(name, new Map());
    const m = this.kinds.get(name);
    if (m.size > 2600) m.clear();
    return m;
  }

  // The loudest of blocks from to now (not included).
  sum(h, known, from, now, size, dt) {
    const top = h.top, bins = top.length, take = (L) => { for (let k = 0; k < bins; k++) if (L[k] > top[k]) top[k] = L[k]; };
    top.fill(0);
    if (h.window < BLOCK) {
      const groups = this.kind('group' + h.window);
      for (let b = from; b < now; b++) {
        if (b % GROUP === 0 && b + GROUP <= now) {
          let G = groups.get(b);
          if (!G) {
            let all = true;
            for (let j = 0; j < GROUP; j++) if (!known.has(b + j)) all = false;
            if (all) {
              G = new Uint8Array(bins);
              for (let j = 0; j < GROUP; j++) { const L = known.get(b + j); for (let k = 0; k < bins; k++) if (L[k] > G[k]) G[k] = L[k]; }
              groups.set(b, G);
            }
          }
          if (G) { take(G); b += GROUP - 1; continue; }
        }
        const L = known.get(b);
        if (L) take(L);
      }
      return;
    }
    // Calm lines: the loudest of a moving average over several blocks.
    const n = Math.max(1, Math.round(h.window / size / dt)), sum = new Float64Array(bins), best = new Float64Array(bins), run = [];
    for (let b = from; b < now; b++) {
      const L = known.get(b);
      if (!L) continue;
      run.push(L);
      const old = run.length > n ? run[run.length - 1 - n] : null;
      for (let k = 0; k < bins; k++) sum[k] += POWER[L[k]] - (old ? POWER[old[k]] : 0);
      if (run.length >= n) for (let k = 0; k < bins; k++) if (sum[k] > best[k]) best[k] = sum[k];
    }
    for (let k = 0; k < bins; k++) top[k] = best[k] > 0 ? KB.toByte(10 * Math.log10(best[k] / n)) : 0;
  }

  // The loudest of some rows, or of their averages over `window` seconds.
  loudest(s, from, to, window) {
    const out = new Uint8Array(s.layout.bins), bins = out.length;
    if (window) {
      const n = Math.min(to - from + 1, Math.max(1, Math.round(window / s.dt))), sum = new Float64Array(bins);
      for (let a = from; a + n <= to + 1; a += n) {
        if (a < s.first) continue;
        sum.fill(0);
        for (let i = a; i < a + n; i++) { const r = Take.row(s, i), A = r[0], o = r[1]; for (let k = 0; k < bins; k++) sum[k] += POWER[A[o + k]]; }
        for (let k = 0; k < bins; k++) { const v = sum[k] > 0 ? KB.toByte(10 * Math.log10(sum[k] / n)) : 0; if (v > out[k]) out[k] = v; }
      }
      return out;
    }
    for (let i = Math.max(s.first, from); i <= to; i++) {
      const r = Take.row(s, i), A = r[0], o = r[1];
      for (let k = 0; k < bins; k++) if (A[o + k] > out[k]) out[k] = A[o + k];
    }
    return out;
  }
}
