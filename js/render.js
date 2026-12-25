/* Turns analysed rows into pixels and curves. No interface code here. */
import { Take, POWER } from './take.js';
import { LUT_SIZE, hueOf } from './palettes.js';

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
   * The ridge itself keeps its level.
   */
  sharpen(a, o, bins) {
    if (this.crisp.length !== bins) this.crisp = new Float32Array(bins);
    const out = this.crisp, k = this.sharp;
    for (let b = 0; b < bins; b++) {
      const v = a[o + b];
      let m = v;
      if (b > 0 && a[o + b - 1] > m) m = a[o + b - 1];
      if (b > 1 && a[o + b - 2] > m) m = a[o + b - 2];
      if (b < bins - 1 && a[o + b + 1] > m) m = a[o + b + 1];
      if (b < bins - 2 && a[o + b + 2] > m) m = a[o + b + 2];
      const x = v - k * (m - v);
      out[b] = x > 0 ? x : 0;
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
  paint(take, view, width, t, px, lut, out, at) {
    if (this.line.length !== width) { this.line = new Float32Array(width); this.have = ''; }
    const line = this.line, s = take.segAt(t + px / 2);
    if (!s || s.count <= s.first || t + px < s.t0 + s.first * s.dt || t > s.t0 + (s.count + 1) * s.dt) {
      out.fill(lut[0], at, at + width);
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
    if (lut.length > LUT_SIZE) for (let x = 0; x < width; x++) out[at + x] = lut[hue[x] + ((line[x] * scale) | 0)];
    else for (let x = 0; x < width; x++) out[at + x] = lut[(line[x] * scale) | 0];
    return true;
  }
}

const BUDGET = 7;            // milliseconds of painting per frame while the picture changes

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
    return { canvas: canvas, ctx: canvas.getContext('2d', { alpha: false }), key: '', look: '', ids: new Float64Array(0), whole: false };
  }

  // Shows the rows up to number `top`, each lasting px seconds, newest at the top.
  draw(target, take, view, top, px, lut, lutKey, x, y, w, h, sharp) {
    this.painter.sharp = sharp || 0;
    if (w < 1 || h < 1) return;
    const look = [take.key, take.version, lutKey, sharp, view.linear, w, h].join('|'), key = [look, view.f0, view.f1, px].join('|');
    const fresh = key !== this.ring.key;
    if (fresh) {
      if (this.ring.whole) { const r = this.ring; this.ring = this.back; this.back = r; }
      const r = this.ring;
      if (r.canvas.width !== w || r.canvas.height !== h) { r.canvas.width = w; r.canvas.height = h; r.ids = new Float64Array(h); }
      r.ids.fill(NaN);
      Object.assign(r, { key: key, look: look, view: { f0: view.f0, f1: view.f1, linear: view.linear }, px: px, whole: false });
    }
    const r = this.ring, slot = (k) => h - 1 - (((k % h) + h) % h), missing = [];
    for (let k = top; k > top - h; k--) if (r.ids[slot(k)] !== k) missing.push(k);

    const all = this.back.look !== look || missing.length * this.cost < BUDGET * 1.3;
    // A picture that changes again next frame is not worth the start of a sharp one.
    const count = all ? missing.length : fresh ? 0 : Math.max(8, Math.floor(BUDGET / this.cost));
    if (count) this.fill(r, take, view, missing.slice(0, count), px, lut, w, slot);
    r.top = top;
    r.whole = count >= missing.length;
    if (r.whole) { this.show(target, r, x, y, w, h, 1, 0, w); return; }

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

  // Paints rows, given from new to old, into a ring.
  fill(r, take, view, rows, px, lut, w, slot) {
    const t0 = performance.now();
    for (let i = 0; i < rows.length;) {
      let n = 1;
      while (i + n < rows.length && rows[i + n] === rows[i] - n && slot(rows[i + n]) === slot(rows[i]) + n) n++;
      const image = r.ctx.createImageData(w, n), out = new Uint32Array(image.data.buffer);
      for (let j = n - 1; j >= 0; j--) { this.painter.paint(take, view, w, rows[i + j] * px, px, lut, out, j * w); r.ids[slot(rows[i + j])] = rows[i + j]; }
      r.ctx.putImageData(image, 0, slot(rows[i]));
      i += n;
    }
    if (rows.length > 30) this.cost += ((performance.now() - t0) / rows.length - this.cost) * 0.5;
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
    for (let x = 0; x < n; x++) {
      if (freqAt(view, x / n) > layout.rate / 2) { out[x] = -130; continue; }
      const p0 = binAt(layout, freqAt(view, x / n)), p1 = binAt(layout, freqAt(view, (x + 1) / n));
      const lo = Math.ceil(p0), hi = Math.ceil(p1) - 1;
      if (hi >= lo) { let v = 0; for (let b = lo; b <= hi; b++) if (P[b] > v) v = P[b]; out[x] = db(v); } else {
        // Zoomed in: a smooth line through the bins, which finds the tip between two.
        const m = (p0 + p1) / 2, i = Math.max(1, Math.min(bins - 3, Math.floor(m))), u = Math.min(1, Math.max(0, m - i));
        const a = db(P[i - 1]), b = db(P[i]), c = db(P[i + 1]), d = db(P[i + 2]);
        out[x] = b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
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
      // The highest ever is taken from the raw sound, never from the calm line.
      if (!this.max) this.max = new Float64Array(bins);
      for (let b = 0; b < bins; b++) { const v = POWER[A[o + b]]; if (v > this.max[b]) this.max[b] = v; }
    }
    this.i = i;
    if (!this.bare || this.bare.length !== bins) this.bare = new Float64Array(bins);
    const r = Take.row(s, i);
    for (let b = 0; b < bins; b++) this.bare[b] = POWER[r[0][r[1] + b]];
    // power is the calm version, bare the sound of this very moment.
    return { layout: s.layout, noise: s.noise, power: P, bare: this.bare, max: this.max };
  }

  resetMax() { this.max = null; }
}

/*
 * The loudest each frequency has been over the last seconds, for several time spans
 * at once. Rows are kept as the loudest per block, so any moment is found quickly,
 * also while looking back. A level that runs out falls down instead of jumping.
 */
export class Held {
  constructor() { this.key = ''; this.blocks = new Map(); this.spans = []; }

  // Returns one power spectrum for each span, in the order given.
  at(take, t, spans, dt) {
    const s = take.segAt(t);
    if (!s || s.count <= s.first) return [];
    const i = Take.rowIndex(s, t), bins = s.layout.bins, size = Math.max(1, Math.round(0.5 / s.dt)), now = Math.floor(i / size);
    const key = [take.key, take.version, s.id, spans].join('/');
    if (key !== this.key) {
      this.key = key;
      this.blocks.clear();
      this.spans = spans.map(() => ({ block: -1, top: new Uint8Array(bins), shown: new Float32Array(bins), power: new Float64Array(bins) }));
      this.i = -1;
    }
    const jump = this.i < 0 || i < this.i || i - this.i > 30;
    this.i = i;
    const current = this.loudest(s, now * size, i);
    return this.spans.map((h, n) => {
      if (h.block !== now) {
        h.block = now;
        h.top.fill(0);
        for (let b = Math.max(Math.floor(s.first / size), now - Math.round(spans[n] / s.dt / size)); b < now; b++) {
          let L = this.blocks.get(b);
          if (!L) { L = this.loudest(s, b * size, (b + 1) * size - 1); this.blocks.set(b, L); }
          for (let k = 0; k < bins; k++) if (L[k] > h.top[k]) h.top[k] = L[k];
        }
      }
      const fall = jump ? 255 : 160 * dt; // in half dB
      for (let k = 0; k < bins; k++) {
        const v = Math.max(h.top[k], current[k], h.shown[k] - fall);
        h.shown[k] = v;
        h.power[k] = POWER[Math.round(v)];
      }
      if (this.blocks.size > 900) this.blocks.clear();
      return { layout: s.layout, noise: s.noise, power: h.power };
    });
  }

  loudest(s, from, to) {
    const out = new Uint8Array(s.layout.bins);
    for (let i = Math.max(s.first, from); i <= to; i++) {
      const r = Take.row(s, i), A = r[0], o = r[1];
      for (let k = 0; k < out.length; k++) if (A[o + k] > out[k]) out[k] = A[o + k];
    }
    return out;
  }
}
