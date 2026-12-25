/* The main picture: response graph, frequency axis and waterfall, with touch. */
import { settings as S, change } from './settings.js';
import { getPalette, colourAt, css, makeLut } from './palettes.js';
import { Take } from './take.js';
import { Waterfall, Response, curve, freqAt, xAt } from './render.js';

const KB = self.KB;
const AXIS = 22;
const FONT = '-apple-system, "SF Pro Text", Roboto, "Segoe UI", system-ui, sans-serif';

export const PIN_COLOURS = ['#ffb454', '#7fd4ff', '#ff8fb8', '#b7e36b', '#c9a6ff'];

export function formatHz(f) {
  if (f >= 10000) return (f / 1000).toFixed(1) + ' kHz';
  if (f >= 1000) return (f / 1000).toFixed(2) + ' kHz';
  return (f < 100 ? f.toFixed(1) : Math.round(f)) + ' Hz';
}
export function formatCents(c) {
  const r = Math.round(c);
  return r === 0 ? 'in tune' : (r > 0 ? '+' : '−') + Math.abs(r) + ' ¢';
}
export function formatTime(t) {
  t = Math.max(0, t);
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return m + ':' + (s < 10 ? '0' : '') + s;
}

export class Stage {
  constructor(canvas, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.hooks = hooks;          // { onSelect(t0, t1), onView(), onLayout() }
    this.waterfall = new Waterfall();
    this.response = new Response();
    this.take = null;
    this.live = false;           // is this take still growing?
    this.t = 0;                  // the moment at the top of the waterfall
    this.follow = true;          // stay with the newest sound (or the playhead)
    this.playing = null;         // function giving the playhead of a file, or null
    this.pins = [];
    this.difference = false;
    this.selection = null;       // { t0, t1 }
    this.probes = [];
    this.auto = { floor: -100, top: -40, at: 0, quiet: 0 };
    this.f0 = 20; this.f1 = 20000;
    this.setPalette();
    this.gestures();
  }

  /* ---------- view ---------- */

  setTake(take, live) {
    this.take = take;
    this.live = live;
    this.follow = true;
    this.selection = null;
    this.probes = [];
    this.t = live ? take.end : 0;
    this.auto = { floor: -100, top: -40, at: 0, quiet: 0 };
    this.response = new Response();
    this.waterfall.invalidate();
    this.setRange(20, this.maxFreq());
  }

  maxFreq() {
    const half = (this.take ? this.take.rate : 48000) / 2;
    return half > 24000 ? half : Math.min(20000, half);
  }
  minFreq() { return S.scale === 'linear' ? 0 : 20; }

  get view() { return { f0: this.f0, f1: this.f1, linear: S.scale === 'linear' }; }

  setRange(f0, f1) {
    const lo = this.minFreq(), hi = this.maxFreq();
    if (S.scale === 'linear') {
      const span = Math.min(hi - lo, Math.max(60, f1 - f0));
      f0 = Math.min(hi - span, Math.max(lo, f0));
      f1 = f0 + span;
    } else {
      const span = Math.min(Math.log(hi / lo), Math.max(Math.log(2) / 3, Math.log(f1 / Math.max(1, f0))));
      f0 = Math.exp(Math.min(Math.log(hi) - span, Math.max(Math.log(lo), Math.log(Math.max(1, f0)))));
      f1 = f0 * Math.exp(span);
    }
    this.f0 = f0; this.f1 = Math.min(hi, f1);
    this.hooks.onView();
  }
  resetRange() { this.setRange(this.minFreq(), this.maxFreq()); }

  setPalette() {
    this.palette = getPalette(S.palette);
    this.ink = this.palette.light ? '18,20,40' : '255,255,255';
    this.paper = css(colourAt(this.palette, 0));
    this.halo = css(colourAt(this.palette, 0), 0.75);
    this.line = css(colourAt(this.palette, 0.78));
    this.lutKey = '';
  }

  levels() {
    if (S.range === 'auto') return { floor: this.auto.floor, top: this.auto.top };
    return { floor: S.top - S.range, top: S.top };
  }

  lut() {
    const l = this.levels(), key = [S.palette, l.floor, l.top, S.contrast].join('/');
    if (key !== this.lutKey) { this.lutKey = key; this.lutData = makeLut(this.palette, l.floor, l.top, S.contrast); }
    return this.lutData;
  }

  /*
   * Automatic range: the background becomes dark and the loudest recent sound
   * bright. It moves in steps and calms down slowly, so the picture never pumps.
   */
  updateAuto(now, force) {
    if (S.range !== 'auto' || !this.live || !this.follow || (!force && now - this.auto.at < 250)) return;
    this.auto.at = now;
    const s = this.take.segAt(this.t);
    if (!s || s.count - s.first < 5) return;
    const end = Take.rowIndex(s, this.t), rows = Math.round((force ? 30 : 5) / s.dt), step = Math.max(1, Math.floor(rows / 40));
    const all = [], view = this.view, F = s.layout.freqs;
    let loud = 0;
    for (let i = end; i >= s.first && i > end - rows; i -= step) {
      const r = Take.row(s, i);
      for (let b = 0; b < F.length; b += 3) {
        const f = F[b], v = r[0][r[1] + b];
        if (f < 30 || f < view.f0 || f > view.f1) continue;
        all.push(v);
        if (v > loud) loud = v;
      }
    }
    if (all.length < 50 || loud < 20) return;
    all.sort((a, b) => a - b);
    const round = (v) => Math.round(v / 5) * 5;
    const floor = Math.max(-120, round(KB.toDb(all[Math.floor(all.length * 0.4)]) + 2));
    const top = Math.max(floor + 45, round(KB.toDb(loud) + 3));
    const a = this.auto;
    if (force || a.floor === -100 && a.top === -40) { a.floor = floor; a.top = top; return; }
    if (top > a.top) a.top = top;
    const drift = Math.abs(floor - a.floor) >= 10 || a.top - top >= 10;
    a.quiet = drift ? a.quiet + 1 : 0;
    if (a.quiet > 20) { a.floor = floor; a.top = Math.max(top, floor + 45); a.quiet = 0; }
    if (a.top < a.floor + 45) a.top = a.floor + 45;
  }

  /* ---------- layout ---------- */

  resize() {
    const box = this.canvas.getBoundingClientRect();
    this.W = Math.max(1, Math.round(box.width));
    this.H = Math.max(1, Math.round(box.height));
    this.dpr = Math.min(2, self.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.layout();
  }
  layout() {
    if (!this.W) return;
    const overlay = !S.clean;
    this.graphH = overlay && S.graph ? Math.round(Math.min(this.H - 120, Math.max(60, this.H * S.graphSize))) : 0;
    this.axisH = overlay ? AXIS : 0;
    this.wfTop = this.graphH + this.axisH;
    this.wfH = Math.max(1, this.H - this.wfTop);
    this.hooks.onLayout();
  }

  // Whole device pixels keep the waterfall sharp while it moves.
  get px() { return S.span / Math.round(this.wfH * this.dpr); }
  yOf(t) { return this.wfTop + (this.t - t) / this.px / this.dpr; }
  timeAt(y) { return this.t - (y - this.wfTop) * this.dpr * this.px; }

  /* ---------- drawing ---------- */

  frame(now) {
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    if (!this.W) return;
    const ctx = this.ctx, take = this.take, d = this.dpr;
    if (!take) { ctx.fillStyle = this.paper; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); return; }

    if (this.follow) {
      if (this.live) {
        const goal = take.end - 0.02;
        this.t += dt;
        const off = goal - this.t;
        if (Math.abs(off) > 0.4) this.t = goal; else this.t += off * Math.min(1, dt * 6);
        this.t = Math.min(this.t, take.end);
      } else if (this.playing) this.t = Math.min(take.end, this.playing());
    } else if (this.live) this.t = Math.max(this.t, Math.min(take.end, take.begins + 0.5));
    this.updateAuto(now);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const px = this.px, lut = this.lut();
    const top = Math.min(Math.floor(this.t / px), Math.floor(take.end / px) - 1);
    const y0 = Math.round(this.wfTop * d);
    this.waterfall.draw(ctx, take, this.view, top, px, lut, this.lutKey, 0, y0, this.canvas.width, this.canvas.height - y0);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (S.clean) return;
    if (this.graphH) this.drawGraph(ctx);
    this.drawAxis(ctx);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, this.wfTop, this.W, this.wfH); ctx.clip();
    this.drawTimes(ctx);
    this.drawMarks(ctx);
    this.drawSelection(ctx);
    ctx.restore();
  }

  text(ctx, s, x, y, alpha, weight, size) {
    ctx.font = (weight || 500) + ' ' + (size || 11) + 'px ' + FONT;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.halo;
    ctx.strokeText(s, x, y);
    ctx.fillStyle = `rgba(${this.ink},${alpha})`;
    ctx.fillText(s, x, y);
  }

  ticks() {
    const v = this.view, out = [];
    if (S.scale === 'notes') {
      const wide = Math.log2(v.f1 / v.f0), a = KB.note(v.f0, S.a4).midi, b = KB.note(v.f1, S.a4).midi;
      const names = wide < 1.7 ? null : wide < 3.5 ? [0, 4, 7] : [0];
      for (let m = a; m <= b; m++) {
        const f = S.a4 * Math.pow(2, (m - 69) / 12), n = KB.note(f, S.a4, S.flats);
        if (!names || names.indexOf(m % 12) >= 0) out.push({ f: f, s: n.name, strong: m % 12 === 0 });
      }
      return out;
    }
    const label = (f) => (f >= 1000 ? +(f / 1000).toFixed(2) + 'k' : String(+f.toFixed(1)));
    if (v.linear || v.f1 / v.f0 < 4) {
      const raw = (v.f1 - v.f0) / Math.max(3, this.W / 80), p = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 5, 10].map((k) => k * p).find((k) => k >= raw);
      for (let f = Math.ceil(v.f0 / step) * step; f <= v.f1; f += step) out.push({ f: f, s: label(f), strong: true });
      return out;
    }
    for (let p = 10; p < v.f1; p *= 10) [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach((k) => {
      if (k * p >= v.f0 && k * p <= v.f1) out.push({ f: k * p, s: label(k * p), strong: k === 1 || k === 2 || k === 5 });
    });
    return out;
  }

  drawAxis(ctx) {
    const y = this.graphH;
    ctx.fillStyle = this.paper;
    ctx.fillRect(0, y, this.W, AXIS);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    let used = -100;
    const list = this.ticks();
    list.forEach((k) => {
      const x = xAt(this.view, k.f) * this.W;
      ctx.fillStyle = `rgba(${this.ink},${k.strong ? 0.4 : 0.18})`;
      ctx.fillRect(Math.round(x), y, 1, k.strong ? 4 : 3);
      ctx.font = '500 11px ' + FONT;
      const half = ctx.measureText(k.s).width / 2;
      if (!k.strong && list.length > 12 || x - half < used + 8 || x - half < 2 || x + half > this.W - 2) return;
      ctx.fillStyle = `rgba(${this.ink},0.72)`;
      ctx.fillText(k.s, x, y + AXIS / 2 + 2);
      used = x + half;
    });
  }

  drawTimes(ctx) {
    const step = [0.5, 1, 2, 5, 10, 20].find((s) => S.span / s <= 7) || 20;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const live = this.live, ref = live ? this.take.end : 0;
    // Live: seconds ago. A file: its own clock.
    const from = this.timeAt(this.H), to = this.t;
    if (live) {
      const ago = ref - this.t;
      for (let a = Math.ceil((ago + 0.01) / step) * step; a <= ref - from; a += step) {
        const y = this.yOf(ref - a);
        if (y > this.wfTop + 14 && y < this.H - 8 && ref - a >= 0) this.tick(ctx, y, a >= 60 ? formatTime(a) + ' ago' : +a.toFixed(1) + ' s');
      }
    } else {
      for (let t = Math.max(0, Math.ceil(from / step) * step); t <= to; t += step) {
        const y = this.yOf(t);
        if (y > this.wfTop + 14 && y < this.H - 8) this.tick(ctx, y, formatTime(t) + (step < 1 ? '.' + Math.round(t % 1 * 10) : ''));
      }
    }
  }
  tick(ctx, y, s) {
    ctx.fillStyle = `rgba(${this.ink},0.35)`;
    ctx.fillRect(0, Math.round(y), 5, 1);
    this.text(ctx, s, 9, y, 0.6);
  }

  gy(db, l) { return (l.top - db) / (l.top - l.floor) * this.graphH; }

  drawGraph(ctx) {
    const H = this.graphH, W = this.W, view = this.view, l = this.levels();
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    ctx.fillStyle = this.paper;
    ctx.fillRect(0, 0, W, H);

    const diff = this.difference && this.pins.length > 0;
    const scale = diff ? { top: 24, floor: -24 } : l;
    const step = H / ((scale.top - scale.floor) / 10) > 24 ? 10 : 20;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (let db = Math.floor(scale.top / step) * step; db > scale.floor; db -= step) {
      const y = this.gy(db, scale);
      ctx.fillStyle = `rgba(${this.ink},${diff && db === 0 ? 0.35 : 0.08})`;
      ctx.fillRect(0, Math.round(y), W, 1);
      if (y > 8 && y < H - 6) this.text(ctx, (diff && db > 0 ? '+' : '') + String(db).replace('-', '−') + (y < 40 ? ' dB' : ''), 9, y, 0.55);
    }
    this.ticks().forEach((k) => {
      if (!k.strong) return;
      ctx.fillStyle = `rgba(${this.ink},0.06)`;
      ctx.fillRect(Math.round(xAt(view, k.f) * W), 0, 1, H);
    });

    const now = this.response.at(this.take, this.t, S.graphMs);
    const n = Math.max(2, Math.floor(W));
    const path = (c, to) => {
      ctx.beginPath();
      for (let x = 0; x < n; x++) { const y = Math.min(H + 4, Math.max(-4, this.gy(c[x] + (to || 0), scale))); if (x) ctx.lineTo(x + 0.5, y); else ctx.moveTo(0, y); }
    };
    const stroke = (colour, width) => { ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke(); };
    const curves = this.pins.map((p) => ({ colour: p.colour, c: curve(p.average, view, n, S.octaves), shift: 0, even: p.loudness }));
    if (S.evenOut && curves.length) {
      const ref = curves[0].even;
      curves.forEach((c) => { c.shift = ref - c.even; });
    }

    if (diff) {
      // Two pinned sections: the second minus the first. One: the live sound minus it.
      const a = curves[0];
      let b = curves[1];
      if (!b && now) b = { colour: this.line, c: curve(now, view, n, S.octaves), shift: S.evenOut ? a.even - loudness(now) : 0 };
      if (b) {
        const c = b.c.map((v, i) => v + b.shift - a.c[i] - a.shift);
        path(c); stroke(b.colour, 1.75);
      }
      ctx.restore();
      return;
    }

    if (now) {
      const c = curve(now, view, n, S.octaves);
      path(c);
      ctx.lineTo(W, H + 4); ctx.lineTo(0, H + 4); ctx.closePath();
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, css(colourAt(this.palette, 0.8), 0.45));
      g.addColorStop(1, css(colourAt(this.palette, 0.35), 0.1));
      ctx.fillStyle = g;
      ctx.fill();
      path(c); stroke(this.line, 1.5);
      if (S.maxHold && now.max) { path(curve({ layout: now.layout, noise: now.noise, power: now.max }, view, n, S.octaves)); stroke(`rgba(${this.ink},0.4)`, 1); }
      curves.forEach((p) => { path(p.c, p.shift); stroke(p.colour, 1.5); });
      if (S.circles) this.drawPeaks(ctx, c);
    }
    ctx.restore();
  }

  drawPeaks(ctx, c) {
    const p = this.take.peaksAt(this.t);
    if (!p) return;
    const list = [];
    for (let i = 0; i < p.length; i += KB.PEAK_FIELDS) list.push({ f: p[i + 1], db: p[i + 2], held: !!p[i + 3], root: p[i + 4], n: p[i + 5] });
    this.place(ctx, list.sort((a, b) => rank(b) - rank(a)).map((m) => {
      const x = xAt(this.view, m.f) * this.W;
      return { m: m, x: x, y: Math.max(9, this.gy(c[Math.min(c.length - 1, Math.max(0, Math.floor(x)))], this.levels())) };
    }));
  }

  drawMarks(ctx) {
    const from = this.timeAt(this.H) - 0.2, marks = this.take.marks, list = [];
    // Marks are nearly in order of time; the margin covers the exceptions.
    if (S.circles) for (let i = marks.length - 1; i >= 0 && marks[i].t > from - 5; i--) if (marks[i].t <= this.t && marks[i].t >= from) list.push(marks[i]);
    this.probes.forEach((m) => { if (m.t <= this.t && m.t >= from) list.push(m); });
    list.sort((a, b) => rank(b) - rank(a) || a.t - b.t);
    this.shown = this.place(ctx, list.map((m) => ({ m: m, x: xAt(this.view, m.f) * this.W, y: this.yOf(m.t) })));
  }

  // Draws all circles, then every label that finds a free spot beside its circle.
  place(ctx, items) {
    items = items.filter((i) => i.x >= 0 && i.x <= this.W && (S.harmonics || i.m.open || !(i.m.held && i.m.n > 1)));
    const labels = [], circles = items.map((i) => { const r = this.circle(ctx, i.m, i.x, i.y); return [i.x - r, i.y - r, i.x + r, i.y + r]; });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    items.forEach((i, at) => {
      const m = i.m, main = m.open || m.held && m.n === 1, size = main ? 13 : 11, weight = main ? 650 : 500, s = this.label(m);
      ctx.font = weight + ' ' + size + 'px ' + FONT;
      const w = ctx.measureText(s).width, gap = circles[at][2] - i.x + 5, y = i.y - size / 2;
      const free = (x, strict) => x > 0 && x + w < this.W - 2 &&
        !labels.some((b) => x < b[2] + 5 && x + w > b[0] - 5 && y < b[3] + 1 && y + size > b[1] - 1) &&
        (!strict || !circles.some((b, j) => j !== at && x < b[2] + 2 && x + w > b[0] - 2 && y < b[3] && y + size > b[1]));
      const x = free(i.x + gap, true) ? i.x + gap : free(i.x - gap - w, true) ? i.x - gap - w : main && free(i.x + gap) ? i.x + gap : m.open ? Math.max(2, Math.min(this.W - w - 2, i.x + gap)) : NaN;
      if (isNaN(x)) return;
      labels.push([x, y, x + w, y + size]);
      this.text(ctx, s, x, i.y + 0.5, main ? 1 : m.held ? 0.55 : 0.75, weight, size);
    });
    return items;
  }

  label(m) {
    const n = KB.note(m.f, S.a4, S.flats);
    if (m.open) return n.name + ' ' + formatCents(n.cents) + '  ' + formatHz(m.f) + '  ' + String(Math.round(m.db)).replace('-', '−') + ' dB';
    if (!m.held || !S.notes || m.f > 8500) return formatHz(m.f);
    return m.n > 1 ? n.name : n.name + (Math.abs(n.cents) >= 3 ? ' ' + formatCents(n.cents) : '');
  }

  // Bright for a held note, dimmer for its harmonics and for passing frequencies.
  circle(ctx, m, x, y) {
    const main = m.open || m.held && m.n === 1, r = main ? 5.5 : m.held ? 3.5 : 4;
    ctx.beginPath();
    if (m.probe) { ctx.moveTo(x - 5, y); ctx.lineTo(x + 5, y); ctx.moveTo(x, y - 5); ctx.lineTo(x, y + 5); } else ctx.arc(x, y, r, 0, 2 * Math.PI);
    ctx.strokeStyle = this.halo; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = `rgba(${this.ink},${main ? 1 : m.held ? 0.55 : 0.75})`;
    ctx.lineWidth = main ? 1.75 : 1.25; ctx.stroke();
    return r;
  }

  drawSelection(ctx) {
    const s = this.selection;
    if (!s) return;
    const a = this.yOf(Math.max(s.t0, s.t1)), b = this.yOf(Math.min(s.t0, s.t1));
    ctx.fillStyle = `rgba(${this.ink},0.14)`;
    ctx.fillRect(0, a, this.W, b - a);
    ctx.fillStyle = `rgba(${this.ink},0.95)`;
    ctx.fillRect(0, a - 1, this.W, 2);
    ctx.fillRect(0, b - 1, this.W, 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (b - a > 20) this.text(ctx, Math.abs(s.t1 - s.t0).toFixed(1) + ' s', this.W / 2, (a + b) / 2, 1, 650, 14);
  }

  // The strongest held note, for the tuner.
  tunerNote() {
    const p = this.take && this.take.peaksAt(this.t);
    if (!p) return null;
    const power = {}, roots = {};
    for (let i = 0; i < p.length; i += KB.PEAK_FIELDS) {
      if (!p[i + 3]) continue;
      power[p[i + 4]] = (power[p[i + 4]] || 0) + Math.pow(10, p[i + 2] / 10);
      if (p[i + 5] === 1) roots[p[i]] = p[i + 1];
    }
    let best = null;
    Object.keys(roots).forEach((id) => { if (best === null || power[id] > power[best]) best = id; });
    return best === null ? null : Object.assign({ f: roots[best] }, KB.note(roots[best], S.a4, S.flats));
  }

  // Level at a moment and frequency, for a tap on an empty spot.
  levelAt(t, f) {
    const s = this.take.segAt(t);
    if (!s) return -127;
    const r = Take.row(s, Take.rowIndex(s, t)), F = s.layout.freqs;
    let b = 0;
    while (b < F.length - 1 && F[b + 1] <= f) b++;
    return KB.toDb(Math.max(r[0][r[1] + b], r[0][r[1] + Math.min(F.length - 1, b + 1)]));
  }

  /* ---------- touch and mouse ---------- */

  gestures() {
    const el = this.canvas, points = new Map();
    let mode = '', start = null, timer = 0, pinch = null, lastTap = 0, tapped = null;
    const at = (e) => { const b = el.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    const u = (x) => freqAt(this.view, x / this.W);

    const beginPinch = () => {
      const p = Array.from(points.values());
      const a = Math.min(p[0].x, p[1].x), b = Math.max(p[0].x, p[1].x);
      pinch = { fa: u(a), fb: u(b), wide: b - a > 24 };
      mode = 'pinch';
    };
    // Choose the range so that frequency fa sits at a, and fb at b (in pixels).
    const place = (fa, a, fb, b) => {
      if (S.scale === 'linear') { const k = (fb - fa) / (b - a); this.setRange(fa - a * k, fa + (this.W - a) * k); } else {
        const k = Math.log(fb / fa) / (b - a);
        this.setRange(fa * Math.exp(-a * k), fa * Math.exp((this.W - a) * k));
      }
    };

    el.addEventListener('pointerdown', (e) => {
      if (!this.take || e.button > 0) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is already gone */ }
      const p = at(e);
      points.set(e.pointerId, p);
      clearTimeout(timer);
      if (points.size === 2) { beginPinch(); return; }
      if (points.size > 2) return;
      mode = 'press';
      start = { x: p.x, y: p.y, f0: this.f0, f1: this.f1, t: this.t, top: this.levels().top };
      if (p.y > this.wfTop && !S.clean) timer = setTimeout(() => {
        if (mode !== 'press') return;
        mode = 'select';
        this.hold();
        const t = this.timeAt(start.y);
        this.selection = { t0: t, t1: t };
        this.hooks.onSelect(null);
        if (navigator.vibrate) navigator.vibrate(12);
      }, 420);
    });

    el.addEventListener('pointermove', (e) => {
      if (!points.has(e.pointerId)) return;
      const p = at(e);
      points.set(e.pointerId, p);
      if (mode === 'pinch' && points.size === 2) {
        const q = Array.from(points.values()), a = Math.min(q[0].x, q[1].x), b = Math.max(q[0].x, q[1].x);
        if (pinch.wide && b - a > 12) place(pinch.fa, a, pinch.fb, b);
        return;
      }
      const dx = p.x - start.x, dy = p.y - start.y;
      if (mode === 'press' && Math.hypot(dx, dy) > 8) {
        clearTimeout(timer);
        mode = Math.abs(dx) > Math.abs(dy) ? 'pan' : start.y < this.graphH ? 'level' : start.y > this.wfTop ? 'rewind' : 'pan';
        if (mode === 'rewind') { this.hold(); start.t = this.t; }
      }
      if (mode === 'pan') {
        if (S.scale === 'linear') { const k = (start.f1 - start.f0) / this.W; this.setRange(start.f0 - dx * k, start.f1 - dx * k); } else {
          const k = Math.pow(start.f1 / start.f0, -dx / this.W);
          const lo = this.minFreq(), hi = this.maxFreq(), m = Math.min(hi / start.f1, Math.max(lo / start.f0, k));
          this.setRange(start.f0 * m, start.f1 * m);
        }
      } else if (mode === 'rewind') this.seek(start.t + dy * this.dpr * this.px);
      else if (mode === 'level') {
        const l = this.levels(), span = l.top - l.floor, top = Math.round((start.top + dy / this.graphH * span) / 5) * 5;
        if (top !== l.top) change({ range: S.range === 'auto' ? (span <= 60 ? 60 : span <= 90 ? 90 : 120) : S.range, top: Math.min(10, Math.max(-80, top)) });
      } else if (mode === 'select') this.selection.t1 = Math.max(this.take.begins, Math.min(this.t, this.timeAt(p.y)));
    });

    const end = (e) => {
      if (!points.has(e.pointerId)) return;
      points.delete(e.pointerId);
      clearTimeout(timer);
      if (mode === 'press' && e.type === 'pointerup') {
        const now = performance.now();
        if (now - lastTap < 320) { if (tapped) tapped(); this.resetRange(); lastTap = 0; } else { tapped = this.tap(start.x, start.y); lastTap = now; }
      } else if (mode === 'select') {
        const s = this.selection, a = Math.min(s.t0, s.t1), b = Math.max(s.t0, s.t1);
        if (b - a < 0.15) { this.selection = null; this.hooks.onSelect(null); } else { this.selection = { t0: a, t1: b }; this.hooks.onSelect(this.selection); }
      }
      if (points.size === 0) mode = '';
      else if (mode === 'pinch') mode = 'done';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('wheel', (e) => {
      if (!this.take) return;
      e.preventDefault();
      const p = at(e);
      if (e.ctrlKey || e.metaKey) {
        const k = Math.exp(e.deltaY * 0.01), f = u(p.x);
        if (S.scale === 'linear') this.setRange(f - (f - this.f0) * k, f + (this.f1 - f) * k);
        else this.setRange(f * Math.pow(this.f0 / f, k), f * Math.pow(this.f1 / f, k));
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const s = e.deltaX / this.W, a = freqAt(this.view, s), b = freqAt(this.view, 1 + s);
        if (a >= this.minFreq() * 0.999 && b <= this.maxFreq() * 1.001) this.setRange(a, b);
      } else if (p.y > this.wfTop) { this.hold(); this.seek(this.t - e.deltaY * this.dpr * this.px); }
    }, { passive: false });
  }

  // Tap: open the label of the nearest peak, or read the spot. Returns an undo.
  tap(x, y) {
    if (S.clean) return null;
    if (this.selection) { this.selection = null; this.hooks.onSelect(null); return null; }
    if (y < this.wfTop) return null;
    let best = null, dist = 26;
    (this.shown || []).forEach((s) => { const d = Math.hypot(s.x - x, s.y - y); if (d < dist) { dist = d; best = s.m; } });
    if (best) {
      if (best.probe) { this.probes = this.probes.filter((p) => p !== best); return null; }
      best.open = !best.open;
      return () => { best.open = !best.open; };
    }
    const t = this.timeAt(y), f = freqAt(this.view, x / this.W);
    if (t > this.take.end || t < this.take.begins) return null;
    const m = { probe: true, open: true, held: false, n: 1, t: t, f: f, db: this.levelAt(t, f) };
    this.probes.push(m);
    if (this.probes.length > 8) this.probes.shift();
    return () => { this.probes = this.probes.filter((p) => p !== m); };
  }

  hold() {
    if (!this.follow) return;
    this.follow = false;
    this.hooks.onHold();
  }
  seek(t) {
    const lo = this.live ? this.take.begins + Math.min(0.5, this.take.end - this.take.begins) : 0;
    this.t = Math.max(lo, Math.min(this.take.end, t));
    if (this.live && this.t >= this.take.end - 0.05) { this.hooks.onLive(); return; }
    this.hooks.onSeek(this.t);
  }
}

const rank = (m) => (m.open ? 200 : 0) + (m.held ? (m.n > 1 ? 0 : 100) : 50);

// Overall level of a spectrum in dB, for comparing sections at equal loudness.
export function loudness(a) {
  let sum = 0;
  for (let b = 0; b < a.power.length; b++) if (a.layout.freqs[b] > 30) sum += a.power[b] / a.noise / (1 + a.layout.blend[b]);
  return 10 * Math.log10(sum + 1e-13);
}
