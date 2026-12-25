/* Turns analysed rows into pixels and curves. No interface code here. */
import { Take, POWER } from './take.js';
import { LUT_SIZE } from './palettes.js';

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
  c = { key: key, lo: new Int32Array(width), hi: new Int32Array(width), mix: new Float32Array(width) };
  let p0 = binAt(layout, freqAt(view, 0));
  for (let x = 0; x < width; x++) {
    const f1 = freqAt(view, (x + 1) / width), p1 = binAt(layout, f1);
    const lo = Math.ceil(p0), hi = Math.ceil(p1) - 1;
    if (freqAt(view, x / width) > layout.rate / 2) { c.lo[x] = -1; } else if (hi >= lo) { c.lo[x] = lo; c.hi[x] = hi; } else {
      const m = (p0 + p1) / 2, b = Math.min(layout.bins - 2, Math.floor(m));
      c.lo[x] = b; c.hi[x] = -1; c.mix[x] = m - b;
    }
    p0 = p1;
  }
  if (columnCache.size > 12) columnCache.clear();
  columnCache.set(key, c);
  return c;
}

/* ---------- The waterfall ---------- */

// Paints any run of pixel rows of a take. One instance keeps its own scratch space.
export class Painter {
  constructor() { this.line = new Float32Array(0); }

  // One analysed row as levels per pixel, keeping the loudest of what is there.
  addRow(s, i, c, line) {
    const r = Take.row(s, i), a = r[0], o = r[1], lo = c.lo, hi = c.hi, mix = c.mix;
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
  paint(take, view, width, t, px, lut, out, at) {
    if (this.line.length !== width) { this.line = new Float32Array(width); this.a = new Float32Array(width); this.b = new Float32Array(width); this.have = [null, -1, -1]; }
    const line = this.line, s = take.segAt(t + px / 2);
    if (!s || s.count <= s.first || t + px < s.t0 + s.first * s.dt || t > s.t0 + (s.count + 1) * s.dt) {
      out.fill(lut[0], at, at + width);
      return false;
    }
    const c = columns(s.layout, view, width);
    const from = (t - s.t0) / s.dt - 1, to = from + px / s.dt;
    const first = Math.max(s.first, Math.ceil(from)), last = Math.min(s.count - 1, Math.ceil(to) - 1);
    if (last - first >= 1 || px >= s.dt) {
      line.fill(0);
      for (let i = Math.min(first, s.count - 1); i <= Math.max(last, Math.min(first, s.count - 1)); i++) this.addRow(s, i, c, line);
    } else {
      // Several pixels per row: glide from one row to the next.
      const m = Math.min(s.count - 1, Math.max(s.first, (from + to) / 2)), i = Math.floor(m), j = Math.min(s.count - 1, i + 1), mix = m - i;
      const key = take.key + '/' + take.version + '/' + s.id + '/' + c.key;
      if (this.have[0] !== key) this.have = [key, -1, -1];
      if (this.have[1] !== i) {
        if (this.have[2] === i) { const z = this.a; this.a = this.b; this.b = z; this.have = [key, i, -1]; } else { this.a.fill(0); this.addRow(s, i, c, this.a); this.have[1] = i; }
      }
      if (this.have[2] !== j) { this.b.fill(0); this.addRow(s, j, c, this.b); this.have[2] = j; }
      for (let x = 0; x < width; x++) line[x] = this.a[x] + (this.b[x] - this.a[x]) * mix;
    }
    const scale = (LUT_SIZE - 1) / 255;
    for (let x = 0; x < width; x++) out[at + x] = lut[(line[x] * scale) | 0];
    return true;
  }
}

/*
 * The flowing picture. The canvas is used as a ring: a pixel row is painted once
 * and then only moves, until the view changes.
 */
export class Waterfall {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.painter = new Painter();
    this.key = '';
  }

  // Shows the rows up to number `top`, each lasting px seconds, newest at the top.
  draw(target, take, view, top, px, lut, lutKey, x, y, w, h) {
    if (w < 1 || h < 1) return;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
      this.ids = new Float64Array(h);
      this.key = '';
    }
    const key = [take.key, take.version, view.f0, view.f1, view.linear, px, lutKey].join('|');
    if (key !== this.key) { this.ids.fill(NaN); this.key = key; }
    const slot = (k) => h - 1 - (((k % h) + h) % h);
    let run = [];
    const flush = () => {
      if (!run.length) return;
      const image = this.ctx.createImageData(w, run.length), out = new Uint32Array(image.data.buffer);
      const start = slot(run[0]) - (run.length - 1);
      run.forEach((k, i) => { this.painter.paint(take, view, w, k * px, px, lut, out, (run.length - 1 - i) * w); this.ids[slot(k)] = k; });
      this.ctx.putImageData(image, 0, start);
      run = [];
    };
    for (let k = top - h + 1; k <= top; k++) {
      if (this.ids[slot(k)] === k) { flush(); continue; }
      if (run.length && slot(k) !== slot(run[run.length - 1]) - 1) flush();
      run.push(k);
    }
    flush();
    const split = slot(top);
    target.drawImage(this.canvas, 0, split, w, h - split, x, y, w, h - split);
    if (split) target.drawImage(this.canvas, 0, 0, w, split, x, y + h - split, w, split);
  }

  invalidate() { this.key = ''; }
}

// Paints a whole stretch of time into a new or given canvas, newest at the top.
export function paintBlock(canvas, take, view, t0, t1, lut) {
  const w = canvas.width, h = canvas.height, ctx = canvas.getContext('2d');
  const image = ctx.createImageData(w, h), out = new Uint32Array(image.data.buffer), px = (t1 - t0) / h, painter = new Painter();
  for (let y = h - 1; y >= 0; y--) painter.paint(take, view, w, t0 + (h - 1 - y) * px, px, lut, out, y * w);
  ctx.putImageData(image, 0, 0);
}

/* ---------- Curves ---------- */

/*
 * Level in dB for each of n positions across the view. With smoothing, the power
 * within a band of 1/octaves octave is added up, so noise does not depend on the
 * FFT size and a single tone keeps its level.
 */
export function curve(spectrum, view, n, octaves) {
  const layout = spectrum.layout, P = spectrum.power, bins = layout.bins, out = new Float32Array(n);
  const db = (p) => (p > 1e-13 ? 10 * Math.log10(p) : -130);
  if (!octaves) {
    for (let x = 0; x < n; x++) {
      const p0 = binAt(layout, freqAt(view, x / n)), p1 = binAt(layout, freqAt(view, (x + 1) / n));
      const lo = Math.ceil(p0), hi = Math.ceil(p1) - 1;
      if (hi >= lo) { let v = 0; for (let b = lo; b <= hi; b++) if (P[b] > v) v = P[b]; out[x] = db(v); } else {
        const m = (p0 + p1) / 2, b = Math.min(bins - 2, Math.floor(m));
        out[x] = db(P[b]) + (db(P[b + 1]) - db(P[b])) * (m - b);
      }
    }
    return out;
  }
  const sum = new Float64Array(bins + 1);
  for (let b = 0; b < bins; b++) sum[b + 1] = sum[b] + P[b] / spectrum.noise / (1 + layout.blend[b]);
  const upTo = (p) => { const q = Math.min(bins - 1e-6, Math.max(0, p + 0.5)), i = Math.floor(q); return sum[i] + (sum[i + 1] - sum[i]) * (q - i); };
  const half = Math.pow(2, 0.5 / octaves);
  for (let x = 0; x < n; x++) {
    const f = freqAt(view, (x + 0.5) / n), mid = binAt(layout, f);
    const p0 = Math.min(binAt(layout, f / half), mid - 1.5), p1 = Math.max(binAt(layout, f * half), mid + 1.5);
    out[x] = db(upTo(p1) - upTo(p0));
  }
  return out;
}

// The running average behind the graph, for any moment of any take.
export class Response {
  constructor() { this.key = ''; this.max = null; }

  at(take, t, ms) {
    const s = take.segAt(t);
    if (!s || s.count <= s.first) return null;
    const i = Take.rowIndex(s, t), bins = s.layout.bins, a = ms > 0 ? Math.exp(-s.dt * 1000 / ms) : 0;
    const key = take.key + '/' + take.version + '/' + s.id + '/' + ms;
    let from = this.i + 1;
    if (key !== this.key || i < this.i || i - this.i > 30) {
      this.power = new Float64Array(bins);
      if (key !== this.key) this.max = null;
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
      if (!this.max) this.max = Float64Array.from(P); else for (let b = 0; b < bins; b++) if (P[b] > this.max[b]) this.max[b] = P[b];
    }
    this.i = i;
    return { layout: s.layout, noise: s.noise, power: P, max: this.max };
  }

  resetMax() { this.max = null; }
}
