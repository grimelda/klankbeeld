/*
 * The main picture: response graph, frequency axis and waterfall, with touch.
 *
 * Everything is worked out as for an upright phone: u runs along the frequencies,
 * from low to high, and v through graph, axis and waterfall, away from the newest
 * sound. W and H are the sizes along u and v. On a wide screen the picture lies on
 * its side: new sound comes in at the left, beside the graph, and rolls away to the
 * right, with the high notes at the top. NEWEST_LEFT turns that around. Shapes are drawn in u and v under
 * turned(); text is placed with spot() under flat(), so it stays upright.
 */
import { t } from './i18n.js';
import { settings as S, change } from './settings.js';
import { getPalette, colourAt, pitchColour, css, makeLut, hueOf, LUT_SIZE } from './palettes.js';
import { Take } from './take.js';
import { Waterfall, Response, Held, curve, freqAt, xAt } from './render.js';
import { longAverage, asPower, LineFinder, findShape, Steady } from './features.js';

const KB = self.KB;
const NEWEST_LEFT = true;
const AXIS = 22, SIDE_AXIS = 36;
const SHAPE_SECONDS = 20;        // how far back broad peaks and dips are looked for
const BAND = 13;                  // width of the highlighter under the cursor
const HUM_SECONDS = [20, 120];   // steady tones: the time on screen, within these limits
const CLEAR = 13;                // pixels between the graph and a label above it
const CORNER = { w: 288, h: 52 }; // the buttons at the bottom right
const FONT = '-apple-system, "SF Pro Text", Roboto, "Segoe UI", system-ui, sans-serif';

// The middle and width of the colour curve in dB. Live sound uses a fixed one, so
// that colours never jump; a file is looked at once and gets its own.
const liveLook = () => ({ mid: S.middle, width: 16 });

export const PIN_COLOURS = ['#ffb454', '#7fd4ff', '#ff8fb8', '#b7e36b', '#c9a6ff'];

// To the hertz, everywhere: 99.8 Hz, 253 Hz, 1832 Hz.
export function formatHz(f, exact) {
  return (f < 100 || exact && f < 1000 ? f.toFixed(1) : String(Math.round(f))) + ' Hz';
}
// Raised beside a note: how many cents flat or sharp. Nothing when it is in tune.
export function centsMark(c) {
  const r = Math.round(c);
  return Math.abs(r) < 3 ? '' : (r > 0 ? '♯' : '♭') + Math.abs(r);
}
// How full a note is drawn: solid in tune, only its outline halfway to the next one.
export const inTune = (c) => (Math.abs(c) < 3 ? 1 : Math.pow(1 - Math.min(1, Math.abs(c) / 50), 1.3));
// Two or three figures are enough to find a place: 98, 311, 5.6k, 12k.
export function shortHz(f) {
  return f < 999.5 ? String(Math.round(f)) : +(f / 1000).toFixed(f < 9950 ? 1 : 0) + 'k';
}
export function formatDb(v, sign) {
  const r = Math.round(v);
  return (r < 0 ? '−' : sign && r > 0 ? '+' : '') + Math.abs(r) + ' dB';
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
    this.hooks = hooks;          // { onSelect, onLayout, onHold, onLive, onSeek }
    this.waterfall = new Waterfall();
    this.take = null;
    this.live = false;           // is this take still growing?
    this.t = 0;                  // the moment at the top of the waterfall
    this.follow = true;          // stay with the newest sound (or the playhead)
    this.playing = null;         // function giving the playhead of a file, or null
    this.pins = [];
    this.difference = false;
    this.selection = null;       // { t0, t1 }
    this.cursor = null;          // { x, y, touch }
    this.base = null;            // the look of a file; null means the live one
    this.f0 = S.low; this.f1 = S.high;
    this.fresh();
    this.setPalette();
    this.gestures();
  }

  fresh() {
    this.response = new Response();
    this.held = new Held();
    this.steady = new Steady();
    this.lines = new LineFinder();
    this.tips = new Map();       // where each label of the graph rests
    this.average = null;
    this.lookedAt = 0;
    this.lift = 0;               // how far the graph has made room above its top
  }

  /* ---------- view ---------- */

  setTake(take, live) {
    this.take = take;
    this.live = live;
    this.follow = true;
    this.selection = null;
    this.t = live ? take.end : 0;
    this.base = null;            // the look of a file; null means the live one
    this.fresh();
    this.waterfall.invalidate();
    this.setRange(this.f0, this.f1);
  }

  // The limits come from the settings. Dragging an end of the axis goes past them, down
  // to 1 Hz and up to 30 kHz, until the next reset.
  maxFreq() { return Math.max(S.high, this.reach ? this.reach.high : 0); }
  minFreq() {
    const lo = Math.min(S.low, this.reach ? this.reach.low : 1e9);
    return S.scale === 'linear' && lo <= 20 ? 0 : lo;
  }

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
  }
  resetRange() { this.reach = null; this.setRange(this.minFreq(), this.maxFreq()); }

  // Moves the view by a part of its width without changing the zoom.
  panFrom(start, part) {
    const lo = this.minFreq(), hi = this.maxFreq();
    if (S.scale === 'linear') { const d = part * (start.f1 - start.f0); this.setRange(start.f0 + d, start.f1 + d); } else {
      const k = Math.min(hi / start.f1, Math.max(lo / start.f0, Math.pow(start.f1 / start.f0, part)));
      this.setRange(start.f0 * k, start.f1 * k);
    }
  }
  /*
   * Dragging the axis itself: the frequency that was grabbed stays under the pointer.
   * The middle moves the axis, the outer fifths stretch that end. Where the axis can
   * go no further it stretches too, so a drag always does something.
   */
  dragAxis(start, from, to) {
    const linear = S.scale === 'linear', u = linear ? (f) => f : Math.log, f = linear ? (v) => v : Math.exp;
    const now = this.reach || { low: S.low, high: S.high }, half = this.take ? this.take.rate / 2 : 24000;
    if (from < 0.2) this.reach = { low: 1, high: now.high };
    if (from > 0.8) this.reach = { low: now.low, high: Math.max(30000, half, S.high) };
    const lo = u(this.minFreq()), hi = u(this.maxFreq());
    let a = u(Math.max(this.minFreq(), start.f0)), b = u(start.f1);
    const g = a + (b - a) * from, x = Math.min(0.98, Math.max(0.02, to));
    const upper = () => { b = a + (g - a) / x; }, lower = () => { a = b - (b - g) / (1 - x); };
    if (from > 0.8) upper(); else if (from < 0.2) lower(); else {
      const d = (b - a) * (from - x);
      a += d; b += d;
      if (a < lo) { a = lo; upper(); } else if (b > hi) { b = hi; lower(); }
    }
    this.setRange(f(Math.max(lo, a)), f(Math.min(hi, b)));
    // Only as far as it was dragged.
    if (from < 0.2) this.reach = { low: Math.max(1, Math.min(now.low, this.f0)), high: now.high };
    if (from > 0.8) this.reach = { low: now.low, high: Math.max(now.high, this.f1) };
  }
  // Zooms by k (above 1 is out) around position x, from 0 to 1.
  zoomFrom(start, x, k) {
    const f = freqAt({ f0: start.f0, f1: start.f1, linear: S.scale === 'linear' }, x);
    if (S.scale === 'linear') this.setRange(f - (f - start.f0) * k, f + (start.f1 - f) * k);
    else this.setRange(f * Math.pow(start.f0 / f, k), f * Math.pow(start.f1 / f, k));
  }

  setPalette() {
    this.palette = getPalette(S.palette);
    this.ink = this.palette.light ? '18,20,40' : '255,255,255';
    this.paper = css(colourAt(this.palette, 0));
    this.halo = css(colourAt(this.palette, 0), 0.75);
    this.line = css(colourAt(this.palette, 0.78));
    this.lutKey = '';
  }

  // Names and lines take the colour of their pitch where the palette has one.
  noteColour(f, x, alpha) {
    if (this.palette.byPitch) return css(pitchColour(this.palette, f, x || 0.86), alpha);
    return alpha === undefined ? this.palette.note : this.palette.note + ('0' + Math.round(alpha * 255).toString(16)).slice(-2);
  }
  lineStyle(ctx, x) {
    if (!this.palette.byPitch) return css(colourAt(this.palette, x));
    const g = ctx.createLinearGradient(0, 0, this.W, 0);
    for (let i = 0; i <= 24; i++) g.addColorStop(i / 24, css(pitchColour(this.palette, freqAt(this.view, i / 24), x)));
    return g;
  }

  look() { const b = this.base || liveLook(); return { mid: b.mid - S.brightness, width: b.width / S.contrast }; }

  lut() {
    const l = this.look(), key = [S.palette, l.mid, l.width].join('/');
    if (key !== this.lutKey) { this.lutKey = key; this.lutData = makeLut(this.palette, l); }
    return this.lutData;
  }

  /* ---------- layout ---------- */

  resize() {
    const box = this.canvas.getBoundingClientRect();
    const wide = Math.max(1, Math.round(box.width)), high = Math.max(1, Math.round(box.height));
    // The pinned pieces share the space, but do not turn the picture.
    const field = this.canvas.parentNode.parentNode.getBoundingClientRect();
    this.side = field.width > field.height * 1.15;
    this.W = this.side ? high : wide;
    this.H = this.side ? wide : high;
    this.dpr = Math.min(2, self.devicePixelRatio || 1);
    this.canvas.width = Math.round(wide * this.dpr);
    this.canvas.height = Math.round(high * this.dpr);
    this.layout();
  }

  // From u and v to a place on the screen, and back.
  spot(u, v) { return this.side ? { x: NEWEST_LEFT ? v : this.H - v, y: this.W - u } : { x: u, y: v }; }
  place(x, y) { return this.side ? { x: this.W - y, y: NEWEST_LEFT ? x : this.H - x } : { x: x, y: y }; }
  // The same for a movement.
  move(dx, dy) { return this.side ? { x: -dy, y: NEWEST_LEFT ? dx : -dx } : { x: dx, y: dy }; }
  flat(ctx) { const d = this.dpr; ctx.setTransform(d, 0, 0, d, 0, 0); }
  turned(ctx, d) {
    d = d || this.dpr;
    const w = Math.round(this.W * this.dpr), h = Math.round(this.H * this.dpr);
    if (!this.side) ctx.setTransform(d, 0, 0, d, 0, 0);
    else if (NEWEST_LEFT) ctx.setTransform(0, -d, d, 0, 0, w); else ctx.setTransform(0, -d, -d, 0, h, w);
  }

  layout() {
    if (!this.W) return;
    const overlay = !S.clean;
    this.graphH = overlay && S.graph ? Math.round(Math.min(this.H - 120, Math.max(60, this.H * S.graphSize))) : 0;
    this.axisH = overlay ? (this.side ? SIDE_AXIS : AXIS) : 0;
    this.wfTop = this.graphH + this.axisH;
    this.wfH = Math.max(1, this.H - this.wfTop);
    this.hooks.onLayout();
  }

  // Seconds per device pixel.
  get px() { return S.span / Math.round(this.wfH * this.dpr); }
  yOf(t) { return this.wfTop + (this.t - t) / this.px / this.dpr; }
  timeAt(y) { return this.t - (y - this.wfTop) * this.dpr * this.px; }

  /* ---------- drawing ---------- */

  frame(now) {
    const dt = Math.max(0, Math.min(0.1, (now - (this.last || now)) / 1000));
    this.last = now;
    const ctx = this.ctx, take = this.take, d = this.dpr;
    if (!this.W || !take) return;

    if (this.follow) {
      if (this.live) {
        const goal = take.end - 0.02;
        this.t += dt;
        const off = goal - this.t;
        if (Math.abs(off) > 0.4) this.t = goal; else this.t += off * Math.min(1, dt * 6);
        this.t = Math.min(this.t, take.end);
      } else if (this.playing) this.t = Math.min(take.end, this.playing());
    } else if (this.live) this.t = Math.max(this.t, Math.min(take.end, take.begins + 0.5));

    if ((S.steady || S.hums) && now - this.lookedAt > 250) {
      this.lookedAt = now;
      const hums = this.lines.find(take, this.t, Math.min(HUM_SECONDS[1], Math.max(HUM_SECONDS[0], S.span)));
      // The shape changes slowly, and takes more work: every other time.
      if ((this.turn = !this.turn) || !this.shape) {
        this.average = S.steady && this.graphH || S.hums ? longAverage(take, this.t, SHAPE_SECONDS) : null;
        this.shape = this.average ? findShape(this.average, hums) : [];
      }
      this.steady.update(hums.concat(this.shape));
    }
    this.dt = dt;
    this.points = [];
    this.steady.fade(dt);

    const px = this.px, lut = this.lut();
    const top = Math.min(Math.floor(this.t / px), Math.floor(take.end / px) - 1);
    const y0 = Math.round(this.wfTop * d), w = Math.round(this.W * d), h = Math.round(this.H * d);
    this.turned(ctx, 1);
    ctx.imageSmoothingEnabled = false;
    this.waterfall.draw(ctx, take, this.view, top, px, lut, this.lutKey, 0, y0, w, h - y0, S.sharpness);
    if (this.cursor && !S.clean) {
      const at = Math.round(this.cursor.x * d), half = Math.round(BAND / 2 * d);
      this.waterfall.band(ctx, this.view, lut, Math.max(0, at - half), Math.min(w, at + half), 0, y0);
    }
    this.turned(ctx);
    if (S.clean) return;
    this.curveNow = null;
    if (this.graphH) this.drawGraph(ctx, dt);
    this.drawAxis(ctx);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, this.wfTop, this.W, this.wfH); ctx.clip();
    this.drawTimes(ctx);
    this.drawBreaks(ctx);
    if (S.notes) this.drawNotes(ctx);
    if (S.hums) this.drawHums(ctx);
    this.drawSelection(ctx);
    ctx.restore();
    this.drawCursor(ctx);
  }

  text(ctx, s, x, y, alpha, weight, size) {
    ctx.font = (weight || 500) + ' ' + (size || 11) + 'px ' + FONT;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.halo;
    ctx.globalAlpha = Math.min(1, alpha * 3);
    ctx.strokeText(s, x, y);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(${this.ink},${alpha})`;
    ctx.fillText(s, x, y);
  }

  /*
   * A note as musicians write it: bold letter, small octave below, cents above. The
   * letter is an outline that fills with colour the closer it is to being in tune. Returns the width; with alpha 0 it only measures.
   */
  noteText(ctx, note, x, y, alpha, size, over) {
    const colour = alpha > 0 ? this.noteColour(S.a4 * Math.pow(2, (note.midi - 69) / 12), over ? 0.95 : 0.86) : '';
    const mark = centsMark(note.cents), small = Math.round(size * 0.72);
    const part = (s, weight, px, at, dy, fill) => {
      ctx.font = weight + ' ' + px + 'px ' + FONT;
      const w = ctx.measureText(s).width;
      if (alpha > 0) {
        ctx.lineJoin = 'round'; ctx.lineWidth = over ? 3.5 : 2; ctx.strokeStyle = this.halo; ctx.strokeText(s, at, y + dy);
        ctx.fillStyle = ctx.strokeStyle = colour;
        if (fill < 1) { ctx.lineWidth = 0.9; ctx.strokeText(s, at, y + dy); ctx.globalAlpha = alpha * fill; }
        ctx.fillText(s, at, y + dy);
        ctx.globalAlpha = alpha;
      }
      return w;
    };
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const letter = part(note.letter, 700, size, x, 0, inTune(note.cents)) + 0.5;
    const octave = part(String(note.octave), 400, small, x + letter, size * 0.32, 1);
    const cents = mark ? part(mark, 400, small, x + letter + 1, -size * 0.38, 1) : 0;
    ctx.restore();
    return letter + Math.max(octave, cents + 1);
  }

  ticks() {
    const v = this.view, out = [];
    if (S.scale === 'notes') {
      const wide = Math.log2(v.f1 / v.f0), a = KB.note(v.f0, S.a4).midi, b = KB.note(v.f1, S.a4).midi;
      const names = wide < 1.7 ? null : wide < 3.5 ? [0, 4, 7] : [0];
      for (let m = a; m <= b; m++) {
        const f = S.a4 * Math.pow(2, (m - 69) / 12);
        if (!names || names.indexOf(m % 12) >= 0) out.push({ f: f, s: KB.note(f, S.a4).name, strong: m % 12 === 0 });
      }
      return out;
    }
    const label = (f) => (f >= 1000 ? +(f / 1000).toFixed(2) + 'k' : String(+f.toFixed(1)));
    if (v.linear || v.f1 / v.f0 < 4) {
      const raw = (v.f1 - v.f0) / Math.max(3, this.W / (this.side ? 40 : 80)), p = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 5, 10].map((k) => k * p).find((k) => k >= raw);
      for (let f = Math.ceil(v.f0 / step) * step; f <= v.f1; f += step) out.push({ f: f, s: label(f), strong: true });
      return out;
    }
    for (let p = 1; p < v.f1; p *= 10) [1, 2, 3, 4, 5, 6, 7, 8, 9].forEach((k) => {
      if (k * p >= v.f0 && k * p <= v.f1) out.push({ f: k * p, s: label(k * p), strong: k === 1 || k === 2 || k === 5 });
    });
    return out;
  }

  drawAxis(ctx) {
    const y = this.graphH, side = this.side;
    this.turned(ctx);
    ctx.fillStyle = this.paper;
    ctx.fillRect(0, y, this.W, this.axisH);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    let used = -100;
    const list = this.ticks();
    list.forEach((k) => {
      const x = xAt(this.view, k.f) * this.W;
      this.turned(ctx);
      ctx.fillStyle = `rgba(${this.ink},${k.strong ? 0.4 : 0.18})`;
      ctx.fillRect(Math.round(x), y, 1, k.strong ? 4 : 3);
      ctx.font = '500 11px ' + FONT;
      const half = side ? 6 : ctx.measureText(k.s).width / 2;
      if (!k.strong && list.length > 12 || x - half < used + (side ? 3 : 8) || x - half < 2 || x + half > this.W - 2) return;
      const p = this.spot(x, y + this.axisH / 2 + 2);
      this.flat(ctx);
      ctx.fillStyle = `rgba(${this.ink},0.72)`;
      ctx.fillText(k.s, p.x, p.y);
      used = x + half;
    });
    this.turned(ctx);
  }

  drawTimes(ctx) {
    const step = [0.5, 1, 2, 5, 10, 20, 30].find((s) => S.span / s <= (this.side ? 10 : 6)) || 30;
    const from = this.timeAt(this.H), to = this.t, room = this.side ? 26 : 14;
    const shown = (v) => v > this.wfTop + room && v < this.H - (S.hums ? (this.side ? 60 : 30) : this.side ? 18 : 8);
    if (this.live) {
      // Live: seconds ago. A file: its own clock.
      const now = this.take.end;
      for (let a = Math.ceil((now - this.t + 0.01) / step) * step; a <= now - from; a += step) {
        const y = this.yOf(now - a);
        if (shown(y) && now - a >= 0) this.tick(ctx, y, a >= 60 ? formatTime(a) : +a.toFixed(1) + ' s');
      }
    } else {
      for (let t = Math.max(0, Math.ceil(from / step) * step); t <= to; t += step) {
        const y = this.yOf(t);
        if (shown(y)) this.tick(ctx, y, formatTime(t) + (step < 1 ? '.' + Math.round(t % 1 * 10) : ''));
      }
    }
  }
  // Where the microphone changed: a thin line, with the name of the one that follows.
  drawBreaks(ctx) {
    this.take.breaks.forEach((b) => {
      const y = this.yOf((b.t0 + b.t1) / 2);
      if (y < this.wfTop || y > this.H) return;
      ctx.fillStyle = `rgba(${this.ink},0.5)`;
      ctx.fillRect(0, Math.round(y), this.W, 1);
      const p = this.side ? this.spot(this.W - 12, y) : this.spot(8, y - 9);
      this.flat(ctx);
      ctx.textBaseline = 'middle'; ctx.textAlign = this.side ? 'right' : 'left';
      this.text(ctx, b.name, p.x - (this.side ? 6 : 0), p.y, 0.8);
      this.turned(ctx);
    });
  }
  tick(ctx, y, s) {
    ctx.fillStyle = `rgba(${this.ink},0.35)`;
    ctx.fillRect(0, Math.round(y), 5, 1);
    const p = this.spot(this.side ? 13 : 9, y);
    this.flat(ctx);
    ctx.textAlign = this.side ? 'center' : 'left';
    ctx.textBaseline = 'middle';
    this.text(ctx, s, p.x, p.y, 0.55);
    this.turned(ctx);
  }

  /* ----- the graph ----- */

  // The levels at the bottom and top edge. The top gives way to loud sound.
  scale() { return this.difference && this.pins.length ? { top: 24, floor: -24 } : { top: S.top + this.lift, floor: S.floor }; }
  gy(db, l) { return (l.top - db) / (l.top - l.floor) * this.graphH; }

  drawGraph(ctx, dt) {
    const H = this.graphH, W = this.W, view = this.view, diff = this.difference && this.pins.length > 0;
    // As fine as the screen can show: a note is a needle, not a hill.
    const now = this.response.at(this.take, this.t, S.graphMs), n = Math.max(2, Math.floor(W * this.dpr));
    // The raw sound of this moment is always there; smoothing only adds a line on top.
    const main = now && !diff ? curve({ layout: now.layout, noise: now.noise, power: now.bare }, view, n, 0) : null;
    const calm = main && S.graphMs ? curve(now, view, n, 0) : null;
    const spans = S.holds.split(',').filter(Boolean), timed = spans.filter((x) => x !== 'ever').map(Number);
    const held = main && timed.length ? this.held.at(this.take, this.t, timed, dt, S.holdCalm) : [];
    if (main && spans.length > timed.length && now.max) held.push({ layout: now.layout, noise: now.noise, power: now.max });
    const lines = held.map((h) => curve(h, view, n, 0));
    // The highest line of all: labels stand above it.
    const over = main && Float32Array.from(main);
    lines.forEach((c) => { for (let x = 0; x < n; x++) if (c[x] > over[x]) over[x] = c[x]; });
    this.curveNow = main;
    if (main) {
      // Nothing may leave through the top: make room at once, give it back slowly.
      let loud = -200;
      [main].concat(lines).forEach((c) => { for (let x = 0; x < n; x++) if (c[x] > loud) loud = c[x]; });
      // Room for a label above it too.
      const room = Math.min(H * 0.3, this.side ? 70 : 32), need = Math.max(0, (loud * H - room * S.floor) / (H - room) - S.top);
      this.lift = need > this.lift ? need : Math.max(need, this.lift - dt * 6);
    }
    const scale = this.scale(), lut = this.lut();

    ctx.save();
    this.turned(ctx);
    ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    ctx.fillStyle = this.paper;
    ctx.fillRect(0, 0, W, H);

    this.ticks().forEach((k) => {
      if (!k.strong) return;
      ctx.fillStyle = `rgba(${this.ink},0.06)`;
      ctx.fillRect(Math.round(xAt(view, k.f) * W), 0, 1, H);
    });
    const step = [5, 10, 20, 40].find((s) => H * s / (scale.top - scale.floor) > (this.side ? 34 : 22)) || 40;
    for (let db = Math.floor(scale.top / step) * step; db > scale.floor; db -= step) {
      const y = this.gy(db, scale);
      ctx.fillStyle = `rgba(${this.ink},${diff && db === 0 ? 0.35 : 0.07})`;
      ctx.fillRect(0, Math.round(y), W, 1);
      if (y < (this.side ? 16 : 8) || y > H - (this.side ? 16 : 6)) continue;
      const p = this.spot(this.side ? 13 : 9, y);
      this.flat(ctx);
      ctx.textAlign = this.side ? 'center' : 'left'; ctx.textBaseline = 'middle';
      this.text(ctx, (diff && db > 0 ? '+' : '') + String(db).replace('-', '−'), p.x, p.y, 0.5);
      this.turned(ctx);
    }

    const path = (c, to) => {
      ctx.beginPath();
      for (let x = 0; x < n; x++) { const y = Math.min(H + 4, Math.max(-4, this.gy(c[x] + (to || 0), scale))); if (x) ctx.lineTo((x + 0.5) / n * W, y); else ctx.moveTo(0, y); }
    };
    const stroke = (colour, width) => { ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.stroke(); };
    const curves = this.pins.map((p) => ({ colour: p.colour, c: curve(p.average, view, n, diff ? 12 : 0, true), shift: this.pins[0].loudness - p.loudness }));

    if (diff) {
      // Two pinned sections: the second minus the first. One: the live sound minus it.
      const a = curves[0];
      let b = curves[1];
      if (!b && now) b = { colour: this.line, c: curve(now, view, n, 12, true), shift: this.pins[0].loudness - loudness(now) };
      if (b) { path(b.c.map((v, i) => v + b.shift - a.c[i])); stroke(b.colour, 1.5); }
      ctx.restore();
      return;
    }

    if (main) {
      path(main);
      ctx.lineTo(W, H + 4); ctx.lineTo(0, H + 4); ctx.closePath();
      ctx.fillStyle = `rgba(${this.ink},0.045)`;
      ctx.fill();
      const soft = this.lineStyle(ctx, this.palette.byPitch ? 0.6 : 0.78), bright = this.lineStyle(ctx, this.palette.byPitch ? 0.82 : 0.92);
      for (let i = lines.length - 1; i >= 0; i--) { path(lines[i]); ctx.globalAlpha = Math.max(0.17, 0.6 * Math.pow(0.6, i)); stroke(soft, 1); }
      ctx.globalAlpha = 1;
      curves.forEach((p) => { path(p.c, p.shift); stroke(p.colour, 1.25); });
      path(main); ctx.globalAlpha = calm ? 0.45 : 1; stroke(bright, 1); ctx.globalAlpha = 1;
      if (calm) { path(calm); stroke(this.lineStyle(ctx, 0.95), 1.75); }
      this.drawTones(ctx, over, scale);
      if (S.steady && this.average && this.steady.list.length) {
        const slow = curve(asPower(this.average), view, n, 12, true);
        this.drawSteady(ctx, (x, item) => {
          const at = Math.min(n - 1, Math.max(0, Math.floor(x / W * n)));
          if (item.kind === 'dip') return this.gy(slow[at] - 16, scale);
          // The bare line dances around its average; the label rests above its highest.
          const wide = Math.round(16 * this.dpr), tip = Math.max.apply(null, over.subarray(Math.max(0, at - wide), at + wide + 1));
          return Math.min(this.gy(slow[at] + 8, scale), this.rest(item, this.gy(tip, scale)));
        });
      }
    }
    // Which colour each level has in the waterfall.
    const hue = this.palette.byPitch ? hueOf(this.cursor ? freqAt(view, this.cursor.x / W) : 200) * LUT_SIZE : 0;
    for (let y = 0; y < H; y++) {
      const v = lut[hue + Math.max(0, Math.min(LUT_SIZE - 1, Math.round((scale.top - (y + 0.5) / H * (scale.top - scale.floor) + 127.5) / 127.5 * (LUT_SIZE - 1))))];
      ctx.fillStyle = `rgb(${v & 255},${v >> 8 & 255},${v >> 16 & 255})`;
      ctx.fillRect(0, y, 3, 1);
    }
    ctx.restore();
  }

  // Where a label above the graph rests: it gives way at once and comes back slowly,
  // so it neither touches the line nor dances along with it.
  rest(id, y) {
    const old = this.tips.get(id), now = this.last;
    const at = !old || now - old.now > 400 ? y : Math.min(y, old.y + 45 * this.dt);
    this.tips.set(id, { y: at, now: now });
    if (this.tips.size > 200) this.tips.forEach((v, k) => { if (now - v.now > 400) this.tips.delete(k); });
    return at;
  }

  // Broad peaks and troughs on the slow average, fainter when less certain: a triangle, the frequency and the Q.
  drawSteady(ctx, yAt) {
    const boxes = [], a = S.strength, end = this.graphH;
    this.steady.list.filter((x) => x.kind !== 'hum').sort((p, q) => Math.abs(q.gain) - Math.abs(p.gain)).forEach((x) => {
      if (x.alpha < 0.02) return;
      const at = xAt(this.view, x.f) * this.W;
      if (at < 14 || at > this.W - 14) return;
      // What sounds now goes before the broad shape.
      if ((this.tones || []).some((u) => at + (this.side ? 6 : 14) > u[0] && at - (this.side ? 6 : 14) < u[1])) return;
      const down = x.kind === 'dip', s = shortHz(x.f), q = 'Q' + (x.q < 9.95 ? +x.q.toFixed(1) : Math.round(x.q));
      ctx.font = '500 9px ' + FONT;
      const small = ctx.measureText(q).width;
      ctx.font = '500 10px ' + FONT;
      const first = ctx.measureText(s).width;
      // Half the size of the label along u and v.
      const w = (first + 4 + small) / 2, hu = this.side ? 6 : w, hv = this.side ? w : 6, y0 = yAt(at, x), dot = y0 + (down ? 5 : 4 - CLEAR);
      const y = Math.max(hv + 2, Math.min(end - hv - 1, dot + (down ? hv + 6 : -hv - 5)));
      const mid = Math.max(hu + 2, Math.min(this.W - hu - 2, at)), box = [mid - hu - 3, y - hv, mid + hu + 3, y + hv];
      if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return;
      boxes.push(box);
      this.points.push({ x: at, item: x });
      const alpha = x.alpha * a * (0.55 + 0.6 * x.sure), p = this.spot(mid, y);
      this.flat(ctx);
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      this.text(ctx, s, p.x - w, p.y, alpha, 500, 10);
      this.text(ctx, q, p.x - w + first + 4, p.y + 0.5, alpha * 0.65, 500, 9);
      this.turned(ctx);
      this.mark(ctx, x.kind, at, dot, alpha, x.gain);
    });
  }

  // A line for a steady tone, a triangle up for a peak, an open one down for a trough.
  // The triangle grows with the gain.
  mark(ctx, kind, u, v, alpha, gain) {
    ctx.fillStyle = ctx.strokeStyle = `rgba(${this.ink},${alpha})`;
    if (kind === 'hum') { ctx.fillRect(u - 0.5, v - 4, 1, 8); return; }
    const k = 0.75 + Math.min(12, Math.abs(gain)) / 20, d = kind === 'dip' ? k : -k;
    ctx.beginPath(); ctx.moveTo(u - 3.5 * k, v - 2.5 * d); ctx.lineTo(u + 3.5 * k, v - 2.5 * d); ctx.lineTo(u, v + 3 * d); ctx.closePath();
    if (kind === 'dip') { ctx.lineWidth = 1; ctx.stroke(); } else ctx.fill();
  }

  /*
   * What stays, along the far edge of the waterfall: steady tones, and the clearest broad
   * peaks and troughs. Where they crowd, the clearest stay at the edge and the others
   * stack behind them.
   */
  drawHums(ctx) {
    const boxes = [], side = this.side, wide = side ? this.H : this.W, high = side ? this.W : this.H;
    this.standing().forEach((x) => {
      const at = xAt(this.view, x.f) * this.W;
      if (at < 2 || at > this.W - 2) return;
      const s = shortHz(x.f), weight = x.kind === 'hum' ? 600 : 500;
      ctx.font = weight + ' 11px ' + FONT;
      const w = ctx.measureText(s).width / 2, hu = side ? 6.5 : w + 1, hv = side ? w + 1 : 7, mid = Math.max(hu + 3, Math.min(this.W - hu - 3, at));
      for (let row = 0; row < 3; row++) {
        let v = this.H - 5 - hv - row * (side ? 46 : 24);
        const p = this.spot(mid, v);
        if (p.x + (side ? hv : hu) > wide - CORNER.w && p.y + 7 > high - CORNER.h) v -= side ? CORNER.w : CORNER.h - 4;
        const box = [mid - hu - 2, v - hv - 11, mid + hu + 2, v + hv + 1];
        if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        boxes.push(box);
        this.points.push({ x: at, item: x, edge: true });
        const alpha = x.alpha * Math.min(1, S.strength * 1.7), q = this.spot(mid, v);
        this.flat(ctx);
        ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
        this.text(ctx, s, q.x, q.y, alpha, weight, 11);
        this.turned(ctx);
        this.mark(ctx, x.kind, at, v - hv - 6, alpha * 0.85, x.gain);
        break;
      }
    });
  }

  // The clearest of what stays, clearest first: up to 10 tones, 4 peaks and 4 troughs.
  standing() {
    const seen = this.steady.list.filter((x) => x.alpha > 0.02).sort((p, q) => Math.abs(q.gain) * (q.sure || 1) - Math.abs(p.gain) * (p.sure || 1)), hums = seen.filter((x) => x.kind === 'hum').slice(0, 10);
    const broad = (kind) => seen.filter((x) => x.kind === kind && Math.abs(x.gain) >= 4 && x.sure > 0.4 && !hums.some((h) => Math.abs(Math.log2(h.f / x.f)) < 0.08)).slice(0, 4);
    return hums.concat(broad('dip'), broad('peak'));
  }

  // The same from low to high, for the list.
  hums() {
    return this.standing().filter((x) => x.times >= 3).sort((a, b) => a.f - b.f).map((x) => ({ kind: x.kind, f: x.f, gain: x.gain, q: x.q, cents: KB.note(x.f, S.a4).cents }));
  }

  // Part of what always sounds, and not a note played over it.
  isHum(f, db) { return S.hums && this.steady.list.some((x) => x.kind === 'hum' && x.times >= 3 && db < x.db + 12 && Math.abs(x.f / f - 1) < 0.02); }

  // The frequency of each tone that sounds now, beside the tip of its needle, and its
  // note after it for who wants that.
  drawTones(ctx, c, scale) {
    const p = this.take.peaksAt(this.t);
    this.tones = [];
    if (!p) return;
    const list = [];
    for (let i = 0; i < p.length; i += KB.PEAK_FIELDS) list.push({ id: p[i], f: p[i + 1], db: p[i + 2], n: p[i + 5] });
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const used = [];
    list.sort((a, b) => a.n - b.n || a.f - b.f).forEach((m) => {
      const x = xAt(this.view, m.f) * this.W;
      if (x < 0 || x > this.W || m.f > 8500 || this.isHum(m.f, m.db)) return;
      // The tip itself; the needle is left free of any mark.
      const at = Math.round(x / this.W * c.length), tip = Math.max.apply(null, c.subarray(Math.max(0, at - 4), at + 5));
      const y = this.rest(m.id, this.gy(tip, scale));
      if (m.n > 1) this.tones.push([x - 14, x + 14]);
      if (m.n > 1 || used.some((u) => Math.abs(u - x) < 34)) return; // overtones speak for themselves
      used.push(x);
      const p = this.spot(x, y), alpha = Math.min(1, S.strength * 1.4), hz = m.f < 999.5 ? Math.round(m.f) + ' Hz' : +(m.f / 1000).toFixed(2) + 'k';
      this.flat(ctx);
      ctx.font = '600 12px ' + FONT;
      const w = ctx.measureText(hz).width, note = S.graphNotes ? KB.note(m.f, S.a4) : null, all = w + (note ? 7 + this.noteText(ctx, note, 0, 0, 0, 14) : 0);
      // Clear of the tip: above an upright needle, before a lying one. Without room
      // there it stands beside the needle.
      let left = Math.max(4, Math.min(this.W - all - 4, p.x - all / 2)), top = p.y - CLEAR - 5;
      if (this.side) {
        left = NEWEST_LEFT ? p.x - CLEAR - all : p.x + CLEAR; top = p.y;
        if (left < 5 || left + all > this.H - 2) { left = NEWEST_LEFT ? 5 : this.H - 2 - all; top = Math.max(14, p.y - 15); }
      } else if (top < 11) { top = 11; left = p.x + 12 + all > this.W ? p.x - 12 - all : p.x + 12; }
      this.tones.push(this.side ? [x - 14, x + 18] : [Math.min(x, left) - 6, Math.max(x, left + all) + 6]);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      this.text(ctx, hz, left, top, alpha, 600, 12);
      if (note) this.noteText(ctx, note, left + w + 7, top, alpha, 14);
      this.turned(ctx);
    });
  }

  // Beside the later part of each note, where it has settled. Overtones stay unlabelled.
  drawNotes(ctx) {
    const from = this.timeAt(this.H), marks = this.take.marks, boxes = [], list = [];
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i];
      if (m.t <= this.t && m.t >= from && m.n === 1 && m.f < 8500) list.push(m);
    }
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    list.sort((a, b) => a.t - b.t).forEach((m) => {
      const u = xAt(this.view, m.f) * this.W;
      if (u < 0 || u > this.W || this.isHum(m.f, m.db)) return;
      // While a note sounds its mark moves along; glide with it.
      m.at = m.at === undefined || Math.abs(m.t - m.at) > 1 ? m.t : m.at + (m.t - m.at) * Math.min(1, this.dt * 8);
      const p = this.spot(u, this.yOf(m.at)), n = KB.note(m.f, S.a4), w = this.noteText(ctx, n, 0, 0, 0, 13);
      // Beside the note on one side, or on the other where that is taken.
      const right = p.x + 8, before = p.x - 8 - w, end = this.side ? this.H : this.W;
      const free = (this.side && !NEWEST_LEFT ? [before, right] : [right, before]).map((x) => [x - 3, p.y - 9, x + w + 3, p.y + 9])
        .filter((box) => box[0] >= 0 && box[2] <= end + 3 && !boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]));
      if (!free.length) return;
      const box = free[0], left = box[0] + 3;
      boxes.push(box);
      this.flat(ctx);
      this.noteText(ctx, n, left, p.y, Math.min(1, S.strength * 1.4), 13, true);
      this.turned(ctx);
    });
  }

  drawSelection(ctx) {
    const s = this.selection;
    if (!s) return;
    const a = this.yOf(Math.max(s.t0, s.t1)), b = this.yOf(Math.min(s.t0, s.t1));
    // What is outside it steps back; the piece itself keeps its own colours.
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = this.paper;
    ctx.fillRect(0, this.wfTop, this.W, a - this.wfTop);
    ctx.fillRect(0, b, this.W, this.H - b);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(${this.ink},0.9)`;
    ctx.fillRect(0, a, this.W, 1);
    ctx.fillRect(0, b, this.W, 1);
    // A grip on each edge, to drag it.
    [a, b].forEach((v) => { ctx.beginPath(); ctx.arc(this.W / 2, v, 6, 0, 7); ctx.fill(); });
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (b - a < (this.side ? 36 : 20)) return;
    const p = this.spot(this.W / 2, (a + b) / 2);
    this.flat(ctx);
    this.text(ctx, Math.abs(s.t1 - s.t0).toFixed(1) + ' s', p.x, p.y, 1, 600, 13);
    this.turned(ctx);
  }

  // Puts a selection in the middle of what is on screen, ready to be dragged.
  selectPiece() {
    if (!this.take || !this.take.segs.length) return false;
    this.hold();
    const from = Math.max(this.take.begins, this.timeAt(this.H)), long = this.t - from;
    if (long < 0.5) return false;
    this.selection = { t0: this.t - long * 0.45, t1: this.t - long * 0.2 };
    this.cursor = null;
    this.hooks.onSelect(this.selection);
    return true;
  }
  // Which part of the selection is at v: an edge, the inside, or nothing.
  grip(v, touch) {
    const s = this.selection;
    if (!s) return '';
    const a = this.yOf(s.t1), b = this.yOf(s.t0), near = touch ? 22 : 10;
    if (Math.min(Math.abs(v - a), Math.abs(v - b)) < near) return Math.abs(v - a) < Math.abs(v - b) ? 't1' : 't0';
    return v > a && v < b ? 'all' : '';
  }

  /* ----- the cursor ----- */

  // What is under the cursor: { hz, note, db, more }.
  readout() {
    const c = this.cursor, f = freqAt(this.view, c.x / this.W);
    const out = { hz: formatHz(f, true), note: f > 16 && f < 12600 ? KB.note(f, S.a4) : null, db: '', more: '' };
    let near = null;
    if (c.y < this.graphH) {
      const v = this.curveNow && this.curveNow[Math.min(this.curveNow.length - 1, Math.max(0, Math.floor(c.x / this.W * this.curveNow.length)))];
      if (v > -128) out.db = formatDb(v);
      near = this.points.filter((p) => !p.edge && Math.abs(p.x - c.x) < 9).sort((a, b) => Math.abs(a.x - c.x) - Math.abs(b.x - c.x))[0];
    } else {
      const when = this.timeAt(c.y);
      if (when >= this.take.begins && when <= this.take.end && this.take.segs.length) out.db = formatDb(this.levelAt(when, f));
    }
    if (!near) near = this.points.filter((p) => p.edge && Math.abs(p.x - c.x) < 5)[0];
    if (near) {
      const i = near.item, q = i.q < 10 ? i.q.toFixed(1) : Math.round(i.q);
      out.more = i.kind === 'hum' ? t('Steady tone at {0}, {1}', formatHz(i.f, true), formatDb(i.gain, true))
        : i.kind === 'dip' ? t('Trough at {0}, {1}, Q {2}', formatHz(i.f), formatDb(i.gain, true), q) : t('Peak at {0}, {1}, Q {2}', formatHz(i.f), formatDb(i.gain, true), q);
    }
    return out;
  }

  drawCursor(ctx) {
    const c = this.cursor;
    if (!c || c.x < 0 || c.x > this.W || c.y < 0 || c.y > this.H) return;
    // The waterfall has more contrast under the band; faint edges keep it in sight anywhere.
    const u = Math.round(c.x);
    ctx.fillStyle = `rgba(${this.ink},0.07)`;
    ctx.fillRect(u - BAND / 2, 0, BAND, this.graphH);
    ctx.fillStyle = `rgba(${this.ink},0.3)`;
    ctx.fillRect(u - BAND / 2 - 0.5, 0, 0.5, this.H);
    ctx.fillRect(u + BAND / 2, 0, 0.5, this.H);
    // The exact place, only on the axis.
    ctx.fillStyle = `rgba(${this.ink},0.9)`;
    if (this.axisH) ctx.fillRect(u, this.graphH, 1, 5);
    this.flat(ctx);
    const p = this.spot(c.x, c.y), right = this.side ? this.H : this.W;
    const r = this.readout(), wide = (s) => ctx.measureText(s).width;
    // Fixed columns, so that the numbers do not dance while the cursor moves.
    ctx.font = '600 12px ' + FONT;
    const noteAt = Math.max(54, wide(r.hz) + 10), dbAt = noteAt + (r.note ? 40 : 0);
    const first = r.db ? dbAt + Math.max(44, wide(r.db)) : dbAt;
    ctx.font = '500 12px ' + FONT;
    const w = Math.max(first, r.more ? wide(r.more) : 0) + 16, h = r.more ? 42 : 25;
    let x = p.x + 12, y = p.y - h - 10;
    if (c.touch) { x = p.x - w / 2; y = p.y - h - 44; }
    if (x + w > right - 4) x = c.touch ? right - 4 - w : p.x - 12 - w;
    x = Math.max(4, x);
    y = Math.max(4, y);
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = this.paper;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const put = (s, at, dy, weight, alpha) => { ctx.font = weight + ' 12px ' + FONT; ctx.fillStyle = `rgba(${this.ink},${alpha})`; ctx.fillText(s, x + 8 + at, y + dy); };
    put(r.hz, 0, 13, 600, 1);
    if (r.note) this.noteText(ctx, r.note, x + 8 + noteAt, y + 13, 1, 13);
    if (r.db) put(r.db, dbAt, 13, 500, 0.85);
    if (r.more) put(r.more, 0, 31, 500, 0.75);
  }

  // Level at a moment and frequency, straight from the analysis.
  levelAt(t, f) {
    const s = this.take.segAt(t);
    if (!s || !s.count) return -127;
    const r = Take.row(s, Take.rowIndex(s, t)), F = s.layout.freqs;
    let lo = 0, hi = F.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (F[m] <= f) lo = m; else hi = m; }
    return KB.toDb(Math.max(r[0][r[1] + lo], r[0][r[1] + hi]));
  }

  // The strongest held note, for the tuner.
  tunerNote() {
    const p = this.take && this.take.peaksAt(this.t);
    if (!p) return null;
    const power = {}, roots = {};
    for (let i = 0; i < p.length; i += KB.PEAK_FIELDS) {
      power[p[i + 4]] = (power[p[i + 4]] || 0) + Math.pow(10, p[i + 2] / 10);
      // Only what has lasted, and stands out from everything else.
      if (p[i + 5] === 1 && p[i + 3] === 2 && !this.isHum(p[i + 1], p[i + 2])) roots[p[i]] = p[i + 1];
    }
    let best = null;
    Object.keys(roots).forEach((id) => { if (best === null || power[id] > power[best]) best = id; });
    return best === null ? null : Object.assign({ f: roots[best] }, KB.note(roots[best], S.a4));
  }

  /* ---------- touch and mouse ---------- */

  /*
   * Mouse: moving shows the cursor, dragging moves the picture. Touch: a finger
   * sets the cursor and slides it along the pitch; two fingers move and zoom.
   * All in u and v, so it works the same on a wide screen.
   */
  gestures() {
    const el = this.canvas, points = new Map();
    let mode = '', start = null, timer = 0, pinch = null, lastTap = 0;
    const at = (e) => { const b = el.getBoundingClientRect(); return this.place(e.clientX - b.left, e.clientY - b.top); };

    const beginPinch = () => {
      const p = Array.from(points.values());
      pinch = { mid: (p[0].x + p[1].x) / 2, gap: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), f0: this.f0, f1: this.f1 };
      mode = 'pinch';
      this.cursor = null;
    };

    el.addEventListener('pointerdown', (e) => {
      if (!this.take || e.button > 0) return;
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is already gone */ }
      const p = at(e), touch = e.pointerType !== 'mouse';
      points.set(e.pointerId, p);
      clearTimeout(timer);
      if (points.size === 2) { beginPinch(); return; }
      if (points.size > 2) return;
      const part = p.y > this.wfTop ? this.grip(p.y, touch) : '';
      if (part) {
        mode = 'grip'; this.cursor = null;
        start = { x: p.x, y: p.y, part: part, t0: this.selection.t0, t1: this.selection.t1 };
        return;
      }
      mode = 'press';
      const old = this.cursor;
      start = { x: p.x, y: p.y, f0: this.f0, f1: this.f1, t: this.t, top: S.top, floor: S.floor, touch: touch,
        same: touch && old && Math.hypot(old.x - p.x, old.y - p.y) < 14 };
      if (touch) this.cursor = { x: p.x, y: p.y, touch: true };
      if (p.y > this.wfTop && !S.clean) timer = setTimeout(() => {
        if (mode !== 'press') return;
        mode = 'select';
        this.cursor = null;
        this.hold();
        const t = this.timeAt(start.y);
        this.selection = { t0: t, t1: t };
        this.hooks.onSelect(null);
        if (navigator.vibrate) navigator.vibrate(12);
      }, 420);
    });

    el.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (e.pointerType === 'mouse') { const g = !mode && p.y > this.wfTop ? this.grip(p.y) : ''; el.style.cursor = mode === 'grip' ? el.style.cursor : g === 'all' ? 'grab' : g ? (this.side ? 'ew-resize' : 'ns-resize') : ''; }
      if (e.pointerType === 'mouse' && mode !== 'select' && mode !== 'grip') this.cursor = { x: p.x, y: p.y };
      if (!points.has(e.pointerId)) return;
      points.set(e.pointerId, p);
      if (mode === 'pinch' && points.size === 2) {
        const q = Array.from(points.values()), gap = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y), mid = (q[0].x + q[1].x) / 2;
        // First move along with the fingers, then zoom around the point between them.
        this.panFrom(pinch, (pinch.mid - mid) / this.W);
        if (pinch.gap > 24 && gap > 12) this.zoomFrom({ f0: this.f0, f1: this.f1 }, mid / this.W, pinch.gap / gap);
        return;
      }
      const dx = p.x - start.x, dy = p.y - start.y;
      if (mode === 'grip') {
        const s = this.selection, lo = this.take.begins, hi = this.t, by = -dy * this.dpr * this.px;
        if (!s) return;
        if (start.part === 't0') s.t0 = Math.max(lo, Math.min(s.t1 - 0.15, start.t0 + by));
        else if (start.part === 't1') s.t1 = Math.min(hi, Math.max(s.t0 + 0.15, start.t1 + by));
        else { const d = Math.max(lo - start.t0, Math.min(hi - start.t1, by)); s.t0 = start.t0 + d; s.t1 = start.t1 + d; }
        return;
      }
      if (mode === 'press' && Math.hypot(dx, dy) > 8) {
        clearTimeout(timer);
        mode = Math.abs(dx) > Math.abs(dy) ? (start.touch ? 'cursor' : 'pan') : start.y < this.graphH ? 'level' : start.y > this.wfTop ? 'rewind' : 'pan';
        if (mode === 'rewind') { this.hold(); start.t = this.t; }
      }
      if (start.touch && mode !== 'select' && mode !== 'pinch' && mode !== 'done') this.cursor = mode === 'rewind' || mode === 'level' ? null : { x: p.x, y: p.y, touch: true };
      if (mode === 'pan') this.panFrom(start, -dx / this.W);
      else if (mode === 'rewind') this.seek(start.t + dy * this.dpr * this.px);
      else if (mode === 'level') this.shiftLevels(start, dy);
      else if (mode === 'select') this.selection.t1 = Math.max(this.take.begins, Math.min(this.t, this.timeAt(p.y)));
    });

    const end = (e) => {
      if (!points.has(e.pointerId)) return;
      points.delete(e.pointerId);
      clearTimeout(timer);
      if (mode === 'press' && e.type === 'pointerup') {
        const now = performance.now();
        if (now - lastTap < 320) { this.resetRange(); this.cursor = start.touch ? null : this.cursor; lastTap = 0; } else {
          lastTap = now;
          if (this.selection) { this.selection = null; this.hooks.onSelect(null); }
          if (start.same) this.cursor = null; // tapping the cursor puts it away
        }
      } else if (mode === 'select') {
        const s = this.selection, a = Math.min(s.t0, s.t1), b = Math.max(s.t0, s.t1);
        if (b - a < 0.15) { this.selection = null; this.hooks.onSelect(null); } else { this.selection = { t0: a, t1: b }; this.hooks.onSelect(this.selection); }
      }
      if (points.size === 0) mode = '';
      else if (mode === 'pinch') mode = 'done';
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !points.size) this.cursor = null; });
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('wheel', (e) => {
      if (!this.take) return;
      e.preventDefault();
      const p = at(e), start = { f0: this.f0, f1: this.f1 };
      if (e.ctrlKey || e.metaKey) this.zoomFrom(start, p.x / this.W, Math.exp(e.deltaY * 0.01));
      else {
        // Along the frequencies moves the pitch, along time looks back. A plain wheel
        // on a wide screen looks back too, unless the pitch is zoomed in.
        const m = this.move(e.deltaX, e.deltaY), all = this.f0 <= this.minFreq() * 1.02 && this.f1 >= this.maxFreq() * 0.98;
        const along = Math.abs(m.x) > Math.abs(m.y) && !(this.side && all) ? m.x : 0, back = along ? 0 : m.y || -m.x;
        if (along) this.panFrom(start, along / this.W);
        else if (p.y > this.wfTop) { this.hold(); this.seek(this.t - back * this.dpr * this.px); }
      }
    }, { passive: false });
  }

  // Moves both ends of the level axis along with the pointer.
  shiftLevels(start, dy) {
    const d = dy / Math.max(1, this.graphH) * (start.top - start.floor), move = Math.min(12 - start.top, Math.max(-128 - start.floor, d));
    change({ top: Math.round(start.top + move), floor: Math.round(start.floor + move) });
  }
  // Moves one end; the other stays where it is.
  stretchLevels(start, dy, upper) {
    const d = dy / Math.max(1, this.graphH) * (start.top - start.floor);
    if (upper) change({ top: Math.round(Math.min(12, Math.max(start.floor + 20, start.top + d))) });
    else change({ floor: Math.round(Math.max(-128, Math.min(start.top - 20, start.floor + d))) });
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

// Overall level of a spectrum in dB, for comparing sections at equal loudness.
export function loudness(a) {
  let sum = 0;
  for (let b = 0; b < a.power.length; b++) if (a.layout.freqs[b] > 30) sum += a.power[b] / a.noise / (1 + a.layout.blend[b]);
  return 10 * Math.log10(sum + 1e-13);
}
