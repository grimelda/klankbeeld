/*
 * The main picture: response graph, frequency axis and waterfall, with touch.
 *
 * Everything is worked out as for an upright phone: u runs along the frequencies,
 * from low to high, and v through graph, axis and waterfall, away from the newest
 * sound. W and H are the sizes along u and v. On a wide screen the picture lies on
 * its side: new sound comes in at the left, beside the graph, and rolls away to the
 * right, with the high notes at the top. Shapes are drawn in u and v under turned(); text
 * is placed with spot() under flat(), so it stays upright.
 */
import { t } from './i18n.js';
import { settings as S, change } from './settings.js';
import { getPalette, colourAt, pitchColour, css, makeLut, hueOf, LUT_SIZE } from './palettes.js';
import { Take } from './take.js';
import { Waterfall, Response, Held, curve, freqAt, xAt } from './render.js';
import { dressFor, inkOf, entrance, ENTRANCE } from './dress.js';
import { longAverage, asPower, LineFinder, findShape, Steady } from './features.js';

const KB = self.KB;
const AXIS = 22, SIDE_AXIS = 36;
const SHAPE_SECONDS = 20;        // how far back broad peaks and dips are looked for
const BAND = 13;                  // width of the highlighter under the cursor
const HUM_SECONDS = [20, 120];   // steady tones: the time on screen, within these limits
const CLEAR = 13;                // pixels between the graph and a label above it
const CHIP = { w: 130, h: 30 }; // the button at the top of an upright graph, when it is there
const LEAD = 24;                  // length of the line from a mark to its number
const LASTS = 3;                  // seconds after which a note is a drone
const ROOM = 6, WIDE = 26;        // pixels that a note name keeps free around it, and that of an overtone
const AGAIN = 130;                // pixels before the same name comes back
const CORNER = { w: 288, h: 52 }; // the buttons at the bottom right of a wide screen
const FONT = '-apple-system, "SF Pro Text", Roboto, "Segoe UI", system-ui, sans-serif';
const still = self.matchMedia ? self.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

// The middle and width of the colour curve in dB. Live sound uses a fixed one, so
// that colours never jump; a file is looked at once and gets its own.
const liveLook = () => ({ mid: S.middle, width: 16 });

export const PIN_COLOURS = ['#ffb454', '#7fd4ff', '#ff8fb8', '#b7e36b', '#c9a6ff'];

// Three figures at most: 99.8 Hz, 500 Hz, 14.4 kHz. Exact is for the pointer and the tuner: 1832 Hz.
export function formatHz(f, exact) {
  if (exact) return (f < 1000 ? f.toFixed(1) : String(Math.round(f))) + ' Hz';
  return f < 999.5 ? +f.toPrecision(3) + ' Hz' : +(f / 1000).toPrecision(3) + ' kHz';
}
// Raised beside a note: how many cents sharp (+) or flat (−). Nothing when it is in tune.
export function centsMark(c) {
  const r = Math.round(c);
  return Math.abs(r) < 3 ? '' : (r > 0 ? '+' : '−') + Math.abs(r);
}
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
    this.hooks = hooks;          // { onLayout, onHold, onSeek, onRange, onTap, onGraphHold }
    this.waterfall = new Waterfall();
    this.heldPicture = document.createElement('canvas'); // the held levels, which seldom change
    this.take = null;
    this.live = false;           // is this take still growing?
    this.marksOn = 1;            // how clearly the bookmarks show
    this.covered = 0;            // how much of the far end lies under the tuner
    this.t = 0;                  // the moment at the top of the waterfall
    this.heard = 0;              // the newest moment of live sound, wherever the waterfall is; of a file, the same as t
    this.follow = true;          // keep rolling with the newest sound (or the playhead)
    this.behind = 0;             // seconds looked back, while it rolls on
    this.drag = null;            // what the pointer does to a range, repeated while the picture rolls
    this.playing = null;         // function giving the playhead of a file, or null
    this.pins = [];
    this.zero = null;            // the pin that the graph measures from
    this.selection = null;       // the range in use, one of take.ranges: { t0, t1, open }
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
    this.hums = [];              // those in the live sound: { f, db }
    this.tips = new Map();       // where each label of the graph rests
    this.places = new Map();     // where each mark and its number are now, on their way
    this.barePeak = this.bareDip = false; // no room for the Q of each
    this.bars = [];              // where the bar of each bookmark goes
    this.average = null;
    this.lookedAt = 0;
    this.lift = 0;               // how far the graph has made room above its top
  }

  /* ---------- view ---------- */

  setTake(take, live) {
    this.take = take;
    this.live = live;
    this.follow = true;
    this.behind = 0;
    this.selection = null;
    this.drag = null;
    this.t = this.heard = live ? take.end : 0;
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
    this.shades = this.palette.light ? { peak: '168,66,0', dip: '0,88,158' } : { peak: '255,186,92', dip: '112,205,255' };
    this.paper = css(colourAt(this.palette, 0));
    this.halo = css(colourAt(this.palette, 0), 0.75);
    this.line = css(colourAt(this.palette, 0.78));
    this.lutKey = '';
  }

  // Sharp and flat have the colours of above and below: those of peaks and troughs.
  centsColour(c) { return `rgb(${this.shades[c > 0 ? 'peak' : 'dip']})`; }
  // Lines take the colour of their pitch where the palette has one.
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
  spot(u, v) { return this.side ? { x: v, y: this.W - u } : { x: u, y: v }; }
  place(x, y) { return this.side ? { x: this.W - y, y: x } : { x: x, y: y }; }
  // The same for a movement.
  move(dx, dy) { return this.side ? { x: -dy, y: dx } : { x: dx, y: dy }; }
  flat(ctx) { const d = this.dpr; ctx.setTransform(d, 0, 0, d, 0, 0); }
  turned(ctx, d) {
    d = d || this.dpr;
    if (this.side) ctx.setTransform(0, -d, d, 0, 0, Math.round(this.W * this.dpr)); else ctx.setTransform(d, 0, 0, d, 0, 0);
  }

  layout() {
    if (!this.W) return;
    const overlay = !S.clean;
    this.graphH = overlay && S.graph ? Math.round(Math.min(this.H - 120, Math.max(60, this.H * S.graphSize))) : 0;
    this.axisH = overlay ? (this.side ? SIDE_AXIS : AXIS) : 0;
    this.wfTop = this.graphH + this.axisH;
    this.wfH = Math.max(1, this.H - this.wfTop);
    // Only the waterfall: it runs on under a camera or status bar, the names stay clear of that.
    this.inset = overlay ? 0 : parseFloat(getComputedStyle(document.body).getPropertyValue(this.side ? '--left' : '--top')) || 0;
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

    if (this.live) {
      const goal = take.end - 0.02;
      this.heard += dt;
      const off = goal - this.heard;
      if (Math.abs(off) > 0.4) this.heard = goal; else this.heard += off * Math.min(1, dt * 6);
      this.heard = Math.min(this.heard, take.end);
      // Looking back rolls on just the same, some seconds later.
      this.behind = Math.min(this.behind, Math.max(0, take.end - take.begins - 0.5));
      this.t = this.follow ? this.heard - this.behind : Math.max(this.t, Math.min(take.end, take.begins + 0.5));
    } else {
      if (this.follow && this.playing) this.t = Math.min(take.end, this.playing());
      this.heard = this.t;
    }

    if ((S.steady || S.hums) && now - this.lookedAt > 250) {
      this.lookedAt = now;
      const hums = this.lines.find(take, this.t, Math.min(HUM_SECONDS[1], Math.max(HUM_SECONDS[0], S.span)));
      // The shape changes slowly, and takes more work: every other time.
      if ((this.turn = !this.turn) || !this.shape) {
        this.average = S.steady && this.graphH || S.hums ? longAverage(take, this.t, SHAPE_SECONDS) : null;
        this.shape = this.average ? findShape(this.average, hums) : [];
      }
      this.steady.update(hums.concat(this.shape));
      // Further back there may be others. The tuner keeps to those of the live sound.
      if (this.heard - this.t < 1) this.hums = this.steady.list.filter((x) => x.kind === 'hum' && x.times >= 3).map((x) => ({ f: x.f, db: x.db }));
    }
    if (this.drag) this.drag();
    take.ranges.forEach((r) => { if (r.open) r.t1 = Math.max(r.t0, this.live ? take.end : this.t); });
    this.dt = dt;
    this.dress = dressFor(this.palette.light);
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
    // Only the waterfall: bookmarks come and go with the buttons.
    this.marksOn += ((S.clean && document.body.classList.contains('idle') ? 0 : 1) - this.marksOn) * Math.min(1, dt * 10);
    if (S.clean) { this.names = []; if (S.notes) this.drawNotes(ctx); this.drawSelection(ctx); return; }
    this.curveNow = null;
    if (this.graphH) this.drawGraph(ctx, dt);
    this.drawAxis(ctx);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, this.wfTop, this.W, this.wfH); ctx.clip();
    this.drawTimes(ctx);
    this.drawBreaks(ctx);
    this.drawSong(ctx);
    if (S.notes) this.drawNotes(ctx);
    if (S.hums) this.drawHums(ctx);
    this.drawSelection(ctx);
    ctx.restore();
    this.drawCursor(ctx);
  }

  // The letters of notes, chords and tempo, which a Pro look has its own for.
  face(weight, size) { return weight + ' ' + size + 'px ' + (this.dress ? this.dress.font : FONT); }

  song(ctx, s, x, y, alpha, size) {
    ctx.font = this.face(600, size);
    ctx.lineJoin = 'round'; ctx.lineWidth = 2.5; ctx.strokeStyle = this.halo;
    ctx.globalAlpha = Math.min(1, alpha * 3); ctx.strokeText(s, x, y);
    ctx.globalAlpha = alpha; ctx.fillStyle = this.dress ? inkOf(ctx, this.dress, y, size) : `rgb(${this.ink})`; ctx.fillText(s, x, y);
    ctx.globalAlpha = 1;
  }

  text(ctx, s, x, y, alpha, weight, size, colour) {
    ctx.font = (weight || 500) + ' ' + (size || 11) + 'px ' + FONT;
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.halo;
    ctx.globalAlpha = Math.min(1, alpha * 3);
    ctx.strokeText(s, x, y);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(${colour || this.ink},${alpha})`;
    ctx.fillText(s, x, y);
  }

  /*
   * A note as musicians write it: bold letter, small octave below, cents above
   * in the colour for sharp or flat. Returns the width; with alpha 0 it only measures.
   * glow is how brightly a dressed letter shines, from 0 to 1.
   */
  noteText(ctx, note, x, y, alpha, size, over, glow) {
    const mark = centsMark(note.cents), small = Math.round(size * 0.72);
    const dress = this.dress, part = (s, weight, px, at, dy, colour, own) => {
      ctx.font = own ? this.face(weight, px) : weight + ' ' + px + 'px ' + FONT;
      const w = ctx.measureText(s).width;
      if (alpha > 0) {
        if (own && dress && dress.glow && over) { ctx.lineJoin = 'round'; ctx.lineWidth = 9 + 6 * (glow || 0); ctx.strokeStyle = `rgba(${dress.glow},${0.2 + 0.4 * (glow || 0)})`; ctx.strokeText(s, at, y + dy); }
        ctx.lineJoin = 'round'; ctx.lineWidth = over ? 3.5 : 2; ctx.strokeStyle = this.halo; ctx.strokeText(s, at, y + dy);
        ctx.fillStyle = colour;
        ctx.fillText(s, at, y + dy);
      }
      return w;
    };
    ctx.save();
    ctx.globalAlpha = alpha * 0.85; // the sound stays in sight behind it
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const ink = dress && alpha > 0 ? inkOf(ctx, dress, y, size) : `rgb(${this.ink})`, letter = part(note.letter, 600, size, x, 0, ink, true) + 0.5;
    const octave = part(String(note.octave), 400, small, x + letter, size * 0.32, ink);
    const cents = mark ? part(mark, 600, small, x + letter + 1, -size * 0.38, this.centsColour(note.cents)) : 0;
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
    const shown = (v) => v > this.wfTop + room && v < this.H - (this.side ? 0 : this.covered) - (S.hums ? (this.side ? 60 : 30) : this.side ? 18 : 8);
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
  scale() { return this.zero ? { top: 24, floor: -24 } : { top: S.top + this.lift, floor: S.floor }; }
  gy(db, l) { return (l.top - db) / (l.top - l.floor) * this.graphH; }

  drawGraph(ctx, dt) {
    const H = this.graphH, W = this.W, view = this.view, diff = !!this.zero;
    // As fine as the screen can show: a note is a needle, not a hill.
    const now = this.response.at(this.take, this.t, S.graphMs), n = Math.max(2, Math.floor(W * this.dpr));
    // The raw sound of this moment is always there; smoothing only adds a line on top.
    const main = now && !diff ? curve({ layout: now.layout, noise: now.noise, power: now.bare }, view, n, 0) : null;
    const calm = main && S.graphMs ? curve(now, view, n, 0) : null;
    const spans = S.holds.split(',').filter(Boolean), timed = spans.filter((x) => x !== 'ever').map(Number);
    const held = main && timed.length ? this.held.at(this.take, this.t, timed, dt, S.holdCalm) : [];
    if (main && spans.length > timed.length) held.push(now.max);
    const key = [this.take.key, now && now.layout.key, view.f0, view.f1, view.linear, n, S.holds].concat(held.map((h) => h.turn)).join('/');
    if (key !== this.heldKey) { this.heldKey = key; this.heldLines = held.map((h) => curve(h, view, n, 0)); this.heldDrawn = ''; }
    const lines = this.heldLines;
    // The highest line of all: labels stand above it.
    const over = main && Float32Array.from(main);
    lines.forEach((c) => { for (let x = 0; x < n; x++) if (c[x] > over[x]) over[x] = c[x]; });
    this.curveNow = main;
    if (main) {
      // Nothing may leave through the top: make room at once, give it back slowly.
      let loud = -200;
      [main].concat(lines).forEach((c) => { for (let x = 0; x < n; x++) if (c[x] > loud) loud = c[x]; });
      // Room for a label above it too.
      const room = Math.min(H * 0.3, this.side ? 84 : 44), need = Math.max(0, (loud * H - room * S.floor) / (H - room) - S.top);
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

    const path = (c, on) => {
      const g = on || ctx;
      g.beginPath();
      for (let x = 0; x < n; x++) { const y = Math.min(H + 4, Math.max(-4, this.gy(c[x], scale))); if (x) g.lineTo((x + 0.5) / n * W, y); else g.moveTo(0, y); }
    };
    const stroke = (colour, width, on) => { const g = on || ctx; g.strokeStyle = colour; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); };
    // The pins, brought to one loudness so that their shapes can be compared.
    const shown = this.pins.filter((p) => p.line && p !== this.zero), base = this.zero || shown[0], pinned = (p) => curve(p.average, view, n, diff ? 12 : 0, true);
    const curves = shown.map((p) => { const c = pinned(p), by = base.loudness - p.loudness; return { colour: p.colour, label: '#' + p.item.n, c: c.map((v) => v + by) }; });
    const drawPin = (p, i) => {
      path(p.c); stroke(p.colour, 1.25);
      // Which pin this is, on its line.
      const u = W * (0.3 + 0.12 * i), q = this.spot(u, Math.max(10, this.gy(p.c[Math.floor(u / W * n)], scale) - 9));
      this.flat(ctx);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 11px ' + FONT; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = this.halo; ctx.strokeText(p.label, q.x, q.y);
      ctx.fillStyle = p.colour; ctx.fillText(p.label, q.x, q.y);
      this.turned(ctx);
    };

    if (diff) {
      // One pin is the level line, and the rest is what lies above or below it.
      const level = pinned(base);
      if (!curves.length && now) { const c = curve(now, view, n, 12, true), by = base.loudness - loudness(now); curves.push({ colour: this.line, c: c.map((v) => v + by), label: '' }); }
      curves.forEach((p, i) => { p.c = p.c.map((v, x) => v - level[x]); drawPin(p, i + 1); });
      drawPin({ colour: base.colour, label: '#' + base.item.n, c: new Float32Array(n) }, 0);
      ctx.restore();
      return;
    }

    if (main) {
      path(main);
      ctx.lineTo(W, H + 4); ctx.lineTo(0, H + 4); ctx.closePath();
      ctx.fillStyle = `rgba(${this.ink},0.045)`;
      ctx.fill();
      const bright = this.lineStyle(ctx, this.palette.byPitch ? 0.82 : 0.92);
      this.drawHeld(ctx, lines, scale, path, stroke);
      curves.forEach(drawPin);
      path(main); ctx.globalAlpha = calm ? 0.45 : 1; stroke(bright, 1); ctx.globalAlpha = 1;
      if (calm) { path(calm); stroke(this.lineStyle(ctx, 0.95), 1.75); }
      this.drawTones(ctx, over, scale);
      if (S.steady && this.average && this.steady.list.length) {
        const slow = curve(asPower(this.average), view, n, 12, true);
        this.drawSteady(ctx, (x, item) => {
          const at = Math.min(n - 1, Math.max(0, Math.floor(x / W * n)));
          if (item.kind === 'dip') return this.gy(slow[at] - 9, scale);
          // The bare line dances around its average; the label rests above its highest.
          const wide = Math.round(16 * this.dpr), tip = Math.max.apply(null, over.subarray(Math.max(0, at - wide), at + wide + 1));
          return Math.min(this.gy(slow[at] + 8, scale), this.gy(tip, scale));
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

  // The held levels, from a picture that is only made again when they have changed.
  drawHeld(ctx, lines, scale, path, stroke) {
    const c = this.heldPicture, d = this.dpr, w = Math.round(this.W * d), h = Math.round(this.graphH * d), key = [w, h, scale.top, scale.floor, S.palette].join('/');
    if (key !== this.heldDrawn) {
      this.heldDrawn = key;
      c.width = w; c.height = h;
      const g = c.getContext('2d'), soft = this.lineStyle(g, this.palette.byPitch ? 0.6 : 0.78);
      g.setTransform(d, 0, 0, d, 0, 0);
      for (let i = lines.length - 1; i >= 0; i--) { path(lines[i], g); g.globalAlpha = Math.max(0.17, 0.6 * Math.pow(0.6, i)); stroke(soft, 1, g); }
    }
    this.turned(ctx, 1);
    ctx.drawImage(c, 0, 0);
    this.turned(ctx);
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

  // Glides on from where the mark or number `id` was to `goal`, a set of values. A place
  // that has not been shown for a moment starts afresh and fades in.
  glide(id, goal) {
    const now = this.last, old = this.places.get(id), p = old && now - old.now < 600 ? old : Object.assign({ show: 0 }, goal);
    const part = 1 - Math.exp(-this.dt / 0.9);
    Object.keys(goal).forEach((k) => { p[k] += (goal[k] - p[k]) * part; });
    p.show += ((goal.hide ? 0 : 1) - p.show) * part;
    p.now = now;
    this.places.set(id, p);
    if (this.places.size > 100) this.places.forEach((v, k) => { if (now - v.now > 600) this.places.delete(k); });
    return p;
  }
  // The number itself changes once in two seconds at most.
  steadyText(x) {
    if (!x.text || this.last - x.textAt > 2000) { x.textAt = this.last; x.text = { s: shortHz(x.f), q: x.kind === 'hum' ? '' : 'Q' + (x.q < 9.95 ? +x.q.toFixed(1) : Math.round(x.q)) }; }
    return x.text;
  }

  /*
   * Puts labels side by side along the frequencies, each as close to its own place as
   * the others allow. items: [{ at, half, rank }], from lo to hi. Sets `mid` and returns
   * those that fit; when there are too many, the lowest rank goes first.
   */
  spread(items, lo, hi) {
    const list = items.slice().sort((a, b) => b.rank - a.rank);
    while (list.length && list.reduce((sum, x) => sum + 2 * x.half, 0) > hi - lo) list.pop();
    list.sort((a, b) => a.at - b.at);
    // Labels that would touch form a group, which is centred on what its members want.
    const groups = [];
    list.forEach((x) => {
      let g = { items: [x], size: 2 * x.half, want: x.at - x.half, n: 1 };
      const place = (q) => { q.from = Math.max(lo, Math.min(hi - q.size, q.want / q.n)); };
      place(g);
      while (groups.length && groups[groups.length - 1].from + groups[groups.length - 1].size > g.from) {
        const b = groups.pop();
        g = { items: b.items.concat(g.items), size: b.size + g.size, want: b.want + g.want - g.n * b.size, n: b.n + g.n };
        place(g);
      }
      groups.push(g);
    });
    groups.forEach((g) => { let u = g.from; g.items.forEach((x) => { x.mid = u + x.half; u += 2 * x.half; }); });
    return list;
  }

  // What stays, on the graph: a mark that follows the curve at the exact place, with the
  // frequency beside it, and the Q for a peak or trough. Fainter when less certain.
  drawSteady(ctx, yAt) {
    const side = this.side, end = this.graphH, a = Math.min(1, S.strength * 1.7);
    ['peak', 'dip'].forEach((kind) => {
      const down = kind === 'dip', items = [];
      this.standing().forEach((x, i) => {
        const at = xAt(this.view, x.f) * this.W;
        if ((x.kind === 'dip') !== down || at < 5 || at > this.W - 5) return;
        // Above the line, what sounds now goes before the broad shape.
        const hide = !down && (this.tones || []).some((u) => at + (side ? 6 : 14) > u[0] && at - (side ? 6 : 14) < u[1]);
        const text = this.steadyText(x), s = text.s, q = text.q;
        ctx.font = '600 10px ' + FONT;
        const first = ctx.measureText(s).width;
        ctx.font = '500 9px ' + FONT;
        items.push({ x: x, at: at, hide: hide, s: s, q: q, first: first, all: first + (q ? 4 + ctx.measureText(q).width : 0), rank: 100 - i });
      });
      // Without room for every Q, the frequencies alone.
      const need = side ? 0 : items.reduce((sum, i) => sum + i.all + 10, 0) - this.W + 60, key = down ? 'bareDip' : 'barePeak';
      const bare = this[key] = this[key] ? need > -50 : need > 0;
      items.forEach((i) => { i.wide = bare ? i.first : i.all; i.half = side ? 7 : i.wide / 2 + 5; });
      this.spread(items, side ? 4 : down ? 4 : 44, this.W - 4).forEach((i) => {
        const long = side ? i.wide : 12, x = i.x, y0 = yAt(i.at, x), far = long + LEAD + 5, chip = !side && this.chip && i.mid + i.half > this.W - CHIP.w ? CHIP.h : 0;
        const within = (v) => (down ? Math.min(end - far - 1, v) : Math.max(far + 1 + chip, v)), goal = within(down ? y0 + 6 : y0 - CLEAR + 3), g = this.glide(kind + x.kind + x.id, { v: goal, aside: i.mid - i.at, hide: i.hide ? 1 : 0 });
        const v = within(g.v), y = v + (down ? 1 : -1) * (long / 2 + LEAD), alpha = g.show * x.alpha * a * (x.kind === 'hum' ? 0.9 : 0.45 + 0.55 * x.sure), mid = i.at + g.aside, p = this.spot(mid, y), left = p.x - i.wide / 2;
        if (alpha < 0.02) return;
        this.points.push({ x: i.at, item: x });
        this.mark(ctx, x.kind, i.at, v, alpha);
        this.lead(ctx, x.kind, i.at, v + (down ? 5 : -5), mid, y - (down ? 1 : -1) * (long / 2 + 2), alpha);
        this.flat(ctx);
        ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        this.text(ctx, i.s, left, p.y, alpha, 600, 10, this.shades[x.kind]);
        if (!bare && i.q) this.text(ctx, i.q, left + i.first + 4, p.y + 0.5, alpha * 0.75, 500, 9);
        this.turned(ctx);
      });
    });
  }

  // A thin curve in the colour of its kind, from a mark to its number.
  lead(ctx, kind, u0, v0, u1, v1, alpha) {
    const half = (v0 + v1) / 2;
    ctx.strokeStyle = `rgba(${this.shades[kind] || this.ink},${alpha * 0.7})`;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(u0, v0); ctx.bezierCurveTo(u0, half, u1, half, u1, v1); ctx.stroke();
  }

  // A line for a steady tone, ^ for a peak and the inverse for a trough, each in its colour.
  mark(ctx, kind, u, v, alpha) {
    const d = kind === 'dip' ? 1 : -1, line = () => {
      ctx.beginPath();
      if (kind === 'hum') { ctx.moveTo(u, v - 4); ctx.lineTo(u, v + 4); } else { ctx.moveTo(u - 4, v - 2.2 * d); ctx.lineTo(u, v + 2.2 * d); ctx.lineTo(u + 4, v - 2.2 * d); }
      ctx.stroke();
    };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.globalAlpha = Math.min(1, alpha * 2);
    ctx.strokeStyle = this.halo; ctx.lineWidth = 4; line();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = kind === 'hum' ? `rgba(${this.ink},${alpha})` : `rgba(${this.shades[kind]},${alpha})`;
    ctx.lineWidth = kind === 'hum' ? 1 : 1.7; line();
    ctx.lineCap = 'butt';
  }

  /*
   * What stays, along the far edge of the waterfall: steady tones, and the broad peaks and
   * troughs. The numbers stand side by side in one row; each mark is at the exact place.
   */
  drawHums(ctx) {
    const side = this.side, a = Math.min(1, S.strength * 1.7), items = [];
    this.standing().forEach((x, i) => {
      const at = xAt(this.view, x.f) * this.W;
      if (at < 2 || at > this.W - 2) return;
      ctx.font = '600 11px ' + FONT;
      const s = this.steadyText(x).s, w = ctx.measureText(s).width;
      items.push({ x: x, at: at, s: s, half: side ? 7.5 : w / 2 + 4, rank: 100 - i });
    });
    // On a wide screen the buttons have the corner of the lowest notes.
    const long = side ? 26 : 12, edge = this.H - 4 - this.covered;
    if (edge < this.wfTop + 60) return;
    this.spread(items, side ? CORNER.h + 4 : 2, this.W - 2).forEach((i) => {
      const x = i.x, g = this.glide('edge' + x.kind + x.id, { aside: i.mid - i.at }), mid = i.at + g.aside, alpha = g.show * x.alpha * a, p = this.spot(mid, edge - long / 2), v = edge - long - LEAD;
      this.points.push({ x: i.at, item: x, edge: true });
      this.lead(ctx, x.kind, i.at, v + 5, mid, edge - long, alpha);
      this.mark(ctx, x.kind, i.at, v, alpha);
      this.flat(ctx);
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      this.text(ctx, i.s, p.x, p.y, alpha, 600, 11, this.shades[x.kind]);
      this.turned(ctx);
    });
  }

  // The shapes that are shown, and up to eight steady tones, the most important first.
  standing() {
    const seen = this.steady.list.filter((x) => x.alpha > 0.02), hums = seen.filter((x) => x.kind === 'hum').sort((p, q) => q.gain - p.gain).slice(0, 8);
    const shapes = seen.filter((x) => x.kind !== 'hum' && !hums.some((h) => Math.abs(Math.log2(h.f / x.f)) < 0.04)).sort((p, q) => q.rank - p.rank);
    return hums.slice(0, 3).concat(shapes, hums.slice(3));
  }

  // The same from low to high, for the list.
  steadyList() {
    return this.standing().filter((x) => x.kind !== 'hum' || x.times >= 3).sort((a, b) => a.f - b.f).map((x) => ({ kind: x.kind, f: x.f, gain: x.gain, q: x.q, cents: KB.note(x.f, S.a4).cents }));
  }

  // Part of what always sounds, and not a note played over it.
  isHum(f, db) { return this.isIn(this.steady.list.filter((x) => x.kind === 'hum' && x.times >= 3), f, db); }
  isLiveHum(f, db) { return this.isIn(this.hums, f, db); }
  isIn(hums, f, db) { return S.hums && hums.some((x) => db < x.db + 12 && Math.abs(x.f / f - 1) < 0.02); }

  // The frequency of each tone that sounds now, beside the tip of its needle, and its
  // note after it for who wants that.
  drawTones(ctx, c, scale) {
    const p = this.take.peaksAt(this.t);
    this.tones = [];
    if (!p) return;
    const list = [];
    for (let i = 0; i < p.length; i += KB.PEAK_FIELDS) list.push({ id: p[i], f: p[i + 1], db: p[i + 2], n: p[i + 5] });
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    const used = [], boxes = [];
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
        left = p.x - CLEAR - all; top = p.y;
        if (left < 5) { left = 5; top = Math.max(14, p.y - 15); }
      } else if (top < 11) { top = 11; left = p.x + 12 + all > this.W ? p.x - 12 - all : p.x + 12; }
      // Never over another label: then the note alone, or nothing.
      const free = (from) => !boxes.some((b) => from < b[1] && left + all + 5 > b[0] && Math.abs(top - b[2]) < 17), full = free(left);
      const from = full || !note ? left : left + w + 7;
      if (!full && (!note || !free(from))) return;
      boxes.push([from, left + all + 5, top]);
      this.tones.push(this.side ? [x - 14, x + 18] : [Math.min(x, left) - 6, Math.max(x, left + all) + 6]);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      if (full) this.text(ctx, hz, left, top, alpha, 600, 12);
      if (note) this.noteText(ctx, note, left + w + 7, top, alpha, 14);
      this.turned(ctx);
    });
  }

  // The chords stand along the time axis, each where it begins, and the tempo at the front.
  drawSong(ctx) {
    const song = this.take.song, side = this.side, a = Math.min(1, S.strength * 1.6), from = this.timeAt(this.H), known = this.take.end - 1.2;
    this.names = []; // where the notes keep away from
    ctx.textBaseline = 'middle';
    if (S.chords) {
      // Shorter than half a second is not meant; around that the same chord goes on.
      const list = [];
      song.filter((x) => x.kind === 'chord' && x.t <= this.t).forEach((x, i, all) => {
        const end = i + 1 < all.length ? all[i + 1].t : Math.min(this.t, known), last = list[list.length - 1];
        if (end - x.t < 0.5) return;
        if (last && last.value === x.value && x.t - last.end < 0.6) last.end = end; else list.push({ value: x.value, t: x.t, end: end });
      });
      list.forEach((x, i) => {
        const end = x.end;
        if (!x.value || end < from) return;
        ctx.font = this.face(600, 13);
        const w = ctx.measureText(x.value).width, long = side ? w : 14, v = this.yOf(x.t), next = i + 1 < list.length ? this.yOf(end) : this.wfTop;
        // It reads from where it begins, and stays in sight as long as it sounds.
        const at = Math.max(next + long + 5, Math.min(v - 4, this.H - 6 - (side ? 0 : this.covered)));
        if (at > v + 3 && i + 1 < list.length) return;
        ctx.fillStyle = `rgba(${this.ink},${a * 0.6})`;
        // On a wide screen just above the buttons, so none is hidden behind them.
        ctx.fillRect(side ? CORNER.h + 5 : 34, Math.round(v), 14, 1);
        const p = this.spot(side ? CORNER.h + 12 : 40, side ? at : at - 7);
        this.flat(ctx);
        ctx.textAlign = side ? 'right' : 'left';
        this.song(ctx, x.value, p.x, p.y, a, 13);
        this.names.push(side ? [p.x - w, p.y - 9, p.x, p.y + 9] : [p.x, p.y - 9, p.x + w, p.y + 9]);
        this.turned(ctx);
      });
    }
    const bpm = S.tempo && this.take.songAt('tempo', this.t);
    if (bpm) {
      const p = side ? this.spot(this.W - 14, this.wfTop + 8) : this.spot(this.W - 8, this.wfTop + 14);
      this.flat(ctx);
      ctx.textAlign = side ? 'left' : 'right';
      this.song(ctx, bpm + ' BPM', p.x, p.y, a, 12);
      this.turned(ctx);
    }
  }

  /*
   * Beside the later part of each note, where it has settled. A label keeps room around it
   * and is not repeated soon, so the names spread over the picture and zooming in shows
   * more of them. Overtones out of a mix come last, and fainter. The name of a drone stays
   * at the front for as long as it sounds.
   */
  drawNotes(ctx) {
    const from = this.timeAt(this.H), marks = this.take.marks, boxes = this.names.slice(), list = [], drones = [];
    for (let i = marks.length - 1; i >= 0; i--) {
      const m = marks[i];
      if (m.t < from || m.n !== 1 && !m.mix || m.f > 8500) continue;
      // Mains hum lies between two notes; for that the frequency says enough.
      if (m.long) { if (this.t - m.from >= LASTS && Math.abs(KB.note(m.f, S.a4).cents) <= 30) drones.push(m); } else if (m.t <= this.t) list.push(m);
    }
    const near = (m, o) => Math.abs(Math.log2(m.f / o.f)) < 0.06, hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    // What stands there already stays: a label never makes way for a later one.
    const rank = (m) => (m.shown ? 0 : m.mix ? m.n : 0.5);
    list.sort((a, b) => rank(a) - rank(b) || (a.shown || 0) - (b.shown || 0) || a.t - b.t);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    drones.sort((a, b) => a.f - b.f).concat(list).forEach((m) => {
      const u = xAt(this.view, m.f) * this.W;
      if (u < 0 || u > this.W) return;
      if (m.long && m.t > this.t - 1.2) { this.nameDrone(ctx, m, u, boxes); return; }
      // Named already, by the quick tracker or as a drone.
      if (!m.long && (m.mix ? list.some((o) => !o.mix && near(m, o) && o.t > m.from - 0.3 && o.t < m.t + 1) : this.isHum(m.f, m.db)) || !m.long && drones.some((o) => near(m, o) && m.t > o.from && m.t < o.t + 1)) return;
      // While a note sounds its mark moves along; glide with it.
      m.at = m.at === undefined || Math.abs(m.t - m.at) > 1 ? m.t : m.at + (m.t - m.at) * Math.min(1, this.dt * 8);
      const y = this.yOf(m.at), room = m.n === 1 ? ROOM : WIDE, again = boxes.some((b) => b.note && near(m, b.note) && Math.abs(b.y - y) < AGAIN);
      const p = this.spot(u, y), n = KB.note(m.f, S.a4), w = this.noteText(ctx, n, 0, 0, 0, 13);
      // Beside the note, or on the other side where that is taken. Lying down a note is a
      // line from left to right, so there above or below it comes first.
      const right = p.x + 8, before = p.x - 8 - w, end = this.side ? this.H : this.W;
      const beside = [right, before].map((x) => [x, p.y]), over = [[p.x - w / 2, p.y - 17], [p.x - w / 2, p.y + 17]];
      const free = again ? [] : (this.side ? over.concat(beside) : beside.concat(over))
        .map((q) => [q[0] - room, q[1] - 9 - room, q[0] + w + room, q[1] + 9 + room])
        .filter((box) => box[0] >= -room && box[2] <= end + room && !boxes.some((b) => hit(box, b)));
      if (!free.length) { m.shown = 0; return; }
      const box = free[0];
      box.note = m; box.y = y;
      boxes.push(box);
      if (!m.shown) {
        m.shown = this.shown = (this.shown || 0) + 1;
        if (m.born === undefined) m.born = this.live && this.t - m.t < 1 && !still.matches ? performance.now() : 0;
      }
      this.flat(ctx);
      this.enter(ctx, m, n, box[0] + room, box[1] + 9 + room, w, Math.min(1, S.strength * (m.n === 1 ? 1.4 : 0.9)), 13);
      this.turned(ctx);
    });
  }

  // A name on the waterfall. In a Pro look it makes an entrance when the note is recognised.
  enter(ctx, m, note, x, y, w, alpha, size) {
    const k = this.dress && m.born ? (performance.now() - m.born) / ENTRANCE : 1;
    if (k >= 1) { this.noteText(ctx, note, x, y, alpha, size, true); return; }
    const mid = x + w / 2, by = entrance(ctx, this.dress, mid, y, w, Math.max(0, k));
    ctx.save();
    ctx.translate(mid, y); ctx.scale(by.size, by.size); ctx.translate(-mid, -y);
    this.noteText(ctx, note, x, y, Math.min(1, alpha + (1 - alpha) * (1 - k)), size, true, by.glow);
    ctx.restore();
  }

  // At the front of the waterfall, beside its line.
  nameDrone(ctx, m, u, boxes) {
    const n = KB.note(m.f, S.a4), w = this.noteText(ctx, n, 0, 0, 0, 14), p = this.spot(u, this.wfTop + this.inset + (this.side ? 8 : 14));
    const x = this.side ? p.x : p.x + 9 + w > this.W ? p.x - 9 - w : p.x + 9, y = this.side ? Math.max(10, p.y - 13) : p.y, box = [x - 3, y - 9, x + w + 3, y + 9];
    if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) return;
    boxes.push(box);
    this.flat(ctx);
    this.noteText(ctx, n, x, y, Math.min(1, S.strength * 1.7), 14, true);
    this.turned(ctx);
  }

  // Bookmarked ranges: they belong to their moment and roll along with it.
  drawSelection(ctx) {
    this.bars = [];
    this.take.ranges.forEach((r) => {
      const a = this.yOf(r.t1), b = this.yOf(r.t0), on = r === this.selection;
      if (b < this.wfTop || a > this.H) return;
      // One that runs stays in sight, faintly.
      ctx.globalAlpha = Math.max(this.marksOn, r.open ? 0.4 : 0);
      const top = Math.max(a, this.wfTop), low = Math.min(b, this.H), line = `rgba(${this.ink},${on ? 0.9 : 0.45})`;
      // A light veil and a bracket on both sides; the sound itself keeps its colours.
      ctx.fillStyle = `rgba(${this.ink},${on ? 0.07 : 0.03})`;
      ctx.fillRect(0, top, this.W, low - top);
      ctx.fillStyle = line;
      if (!r.open) ctx.fillRect(0, a, this.W, 1);
      ctx.fillRect(0, b, this.W, 1);
      ctx.fillRect(0, top, on ? 3 : 2, low - top);
      ctx.fillRect(this.W - (on ? 3 : 2), top, on ? 3 : 2, low - top);
      // Its label: at the left, or on a wide screen at the top, from its edge.
      const p = this.side ? this.spot(this.W - 8, Math.max(top, this.wfTop + this.inset)) : this.spot(34, Math.max(this.wfTop + this.inset + 18, Math.min(this.H - 58, (top + low) / 2)));
      this.bars.push({ r: r, x: p.x, y: p.y, on: on, size: low - top });
      if (!on) return;
      // A grip on each edge, to drag it.
      (r.open ? [b] : [a, b]).forEach((v) => { ctx.beginPath(); ctx.arc(this.W / 2, v, 6, 0, 7); ctx.fill(); });
    });
    ctx.globalAlpha = 1;
  }

  // Starts a bookmark at time t. It grows with the sound until it is ended.
  startRange(t) {
    const take = this.take;
    if (!take.segs.length || t < take.begins) return null;
    this.endRange();
    const r = { t0: Math.min(t, take.end), t1: Math.min(t, take.end), open: true };
    take.ranges.push(r);
    this.selection = r;
    this.hooks.onRange(r);
    return r;
  }
  get openRange() { return this.take && this.take.ranges.find((r) => r.open); }
  endRange(t) {
    const r = this.openRange;
    if (!r) return;
    r.open = false;
    if (t !== undefined) this.setRangeTo(r, r.t0, t);
    if (r.t1 - r.t0 < 0.15) this.dropRange(r); else this.hooks.onRange(r);
  }
  dropRange(r) {
    this.take.ranges = this.take.ranges.filter((x) => x !== r);
    if (this.selection === r) this.selection = null;
    this.drag = null;
    this.hooks.onRange(r, true);
  }
  setRangeTo(r, a, b) {
    const lo = this.take.begins, hi = this.take.end, in_ = (x) => Math.max(lo, Math.min(hi, x));
    r.t0 = in_(Math.min(a, b)); r.t1 = in_(Math.max(a, b));
  }

  // The range at v and which part of it: an edge, or all of it.
  grip(v, touch) {
    if (this.marksOn < 0.5) return null; // not what cannot be seen
    const near = touch ? 20 : 9, list = this.take.ranges.slice().sort((a, b) => (b === this.selection) - (a === this.selection));
    const edge = (r) => { const a = r.open ? -1e9 : this.yOf(r.t1), b = this.yOf(r.t0); return Math.min(Math.abs(v - a), Math.abs(v - b)) < near ? (Math.abs(v - a) < Math.abs(v - b) ? 't1' : 't0') : ''; };
    const r = list.find(edge) || list.find((x) => v > this.yOf(x.t1) && v < this.yOf(x.t0));
    return r ? { r: r, part: edge(r) || 'all' } : null;
  }

  /* ----- the cursor ----- */

  // What is under the cursor: { hz, note, db, more }.
  readout() {
    const c = this.cursor, f = freqAt(this.view, c.x / this.W);
    const out = { hz: formatHz(f, true).replace('.0 ', ' '), note: f > 16 && f < 12600 ? KB.note(f, S.a4) : null, db: '', more: '' };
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
      out.more = i.kind === 'hum' ? t('Steady tone at {0}, {1}', formatHz(i.f), formatDb(i.gain, true))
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

  // The strongest held note in the live sound, for the tuner. clear: only one that has lasted and stands
  // out from everything else. open: a loud tone that never stops counts too, such as a
  // tuning tone.
  tunerNote(clear, open) {
    const p = this.take && this.take.peaksAt(this.heard);
    if (!p) return null;
    const power = {}, roots = {};
    for (let i = 0; i < p.length; i += KB.PEAK_FIELDS) {
      power[p[i + 4]] = (power[p[i + 4]] || 0) + Math.pow(10, p[i + 2] / 10);
      if (p[i + 5] === 1 && p[i + 3] >= (clear ? 2 : 1) && (open && p[i + 2] > -60 || !this.isLiveHum(p[i + 1], p[i + 2]))) roots[p[i]] = p[i + 1];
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
    let mode = '', start = null, timer = 0, pinch = null, lastTap = { at: 0 };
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
      if (points.size === 2) { this.drag = null; beginPinch(); return; }
      if (points.size > 2) return;
      mode = 'press';
      const old = this.cursor, g = p.y > this.wfTop ? this.grip(p.y, touch) : null;
      start = { x: p.x, y: p.y, f0: this.f0, f1: this.f1, t: this.t, at: this.timeAt(p.y), top: S.top, floor: S.floor, touch: touch, grip: g, hidden: this.marksOn < 0.5, end: this.take.end,
        same: touch && old && Math.hypot(old.x - p.x, old.y - p.y) < 14 };
      if (touch) this.cursor = { x: p.x, y: p.y, touch: true };
      // Held still: on the graph its averaging, on the waterfall the start of a bookmark, or
      // the end of the one that runs.
      if (p.y > this.wfTop || p.y < this.graphH) timer = setTimeout(() => {
        if (mode !== 'press') return;
        mode = 'done';
        this.cursor = null;
        if (navigator.vibrate) navigator.vibrate(12);
        if (p.y < this.graphH) this.hooks.onGraphHold();
        else if (this.openRange) this.endRange(this.live ? this.take.end : start.at);
        else if (g) this.selection = g.r;
        else if (this.startRange(start.at)) mode = 'held';
      }, 450);
    });

    // Let go, a bookmark that was just started runs on. Dragged, it covers that stretch.
    // All of this holds on to moments in time, so it goes on while the picture rolls.
    const select = () => {
      const from = start.at, r = this.openRange;
      if (!r) { mode = 'done'; return; }
      mode = 'range';
      r.open = false;
      this.selection = r;
      this.drag = () => this.setRangeTo(r, from, this.timeAt(points.size ? Array.from(points.values())[0].y : start.y));
    };
    const move = () => {
      const r = start.grip.r, part = start.grip.part, long = r.t1 - r.t0, off0 = r.t0 - start.at;
      mode = 'range';
      this.cursor = null;
      this.selection = r;
      this.drag = () => {
        if (!points.size) return;
        const t = this.timeAt(Array.from(points.values())[0].y), lo = this.take.begins, hi = this.take.end;
        if (part === 't0') r.t0 = Math.max(lo, Math.min(r.t1 - 0.15, t));
        else if (part === 't1') r.t1 = Math.min(hi, Math.max(r.t0 + 0.15, t));
        else { r.t0 = Math.max(lo, Math.min(hi - long, t + off0)); r.t1 = r.t0 + long; }
      };
    };

    el.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (e.pointerType === 'mouse') {
        const g = !mode && this.take && p.y > this.wfTop ? this.grip(p.y) : null;
        if (mode !== 'range') el.style.cursor = !g ? '' : g.part === 'all' ? (g.r.open ? '' : 'grab') : this.side ? 'ew-resize' : 'ns-resize';
        if (mode !== 'range') this.cursor = { x: p.x, y: p.y };
      }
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
      if (mode === 'held' && Math.abs(dy) > 12) select();
      if (mode === 'press' && Math.hypot(dx, dy) > 8) {
        clearTimeout(timer);
        const g = start.grip, across = Math.abs(dx) > Math.abs(dy);
        if (across) mode = start.touch ? 'cursor' : 'pan';
        else if (start.y < this.graphH) mode = 'level';
        else if (start.y <= this.wfTop) mode = 'pan';
        else if (g && (g.part !== 'all' || !start.touch && !g.r.open)) move();
        else mode = 'rewind'; // it scrolls, as everywhere
        start.t = this.t;
      }
      if (start.touch && ['range', 'pinch', 'done', 'held'].indexOf(mode) < 0) this.cursor = mode === 'rewind' || mode === 'level' ? null : { x: p.x, y: p.y, touch: true };
      if (mode === 'pan') this.panFrom(start, -dx / this.W);
      else if (mode === 'rewind') this.lookBack(start.t + dy * this.dpr * this.px + (this.live && this.follow ? this.take.end - start.end : 0));
      else if (mode === 'level') this.shiftLevels(start, dy);
    });

    const end = (e) => {
      if (!points.has(e.pointerId)) return;
      if (mode === 'range' && this.drag) this.drag();
      points.delete(e.pointerId);
      clearTimeout(timer);
      if (mode === 'press' && e.type === 'pointerup') tap();
      else if (mode === 'range') {
        const r = this.selection;
        this.drag = null;
        if (r) { if (r.t1 - r.t0 < 0.15) this.dropRange(r); else this.hooks.onRange(r); }
      }
      if (points.size === 0) mode = '';
      else if (mode === 'pinch') mode = 'done';
    };

    // A tap makes nothing: it picks a bookmark that is there. Twice shows all frequencies.
    const tap = () => {
      const now = performance.now(), below = start.y > this.wfTop, twice = now - lastTap.at < 340 && below === lastTap.below;
      if (start.same) this.cursor = null; // tapping the cursor puts it away
      if (twice) { lastTap = { at: 0 }; this.resetRange(); if (start.touch) this.cursor = null; return; }
      lastTap = { at: now, below: below };
      if (!below || start.hidden) return; // that tap brought the buttons
      const g = start.grip;
      if (g) this.selection = this.selection === g.r && !g.r.open ? null : g.r;
      else { this.selection = this.openRange || null; this.hooks.onTap(); }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !points.size) this.cursor = null; });
    el.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!this.take || e.pointerType === 'touch') return;
      const p = at(e), g = p.y > this.wfTop ? this.grip(p.y) : null;
      if (g) this.selection = g.r;
    });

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
        else if (p.y > this.wfTop) this.lookBack(this.t - back * this.dpr * this.px);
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

  // Back in time by hand. Live sound keeps rolling; only the freeze button stops it.
  lookBack(t) {
    if (!this.live || !this.follow) { this.hold(); this.seek(t); return; }
    this.behind = Math.max(0, this.take.end - 0.02 - t);
    if (this.behind < 0.12) this.behind = 0;
    this.t = Math.max(this.take.begins, this.take.end - 0.02 - this.behind);
    this.hooks.onHold();
  }
  hold() {
    if (!this.follow) return;
    this.follow = false;
    this.hooks.onHold();
  }
  seek(t) {
    const lo = this.live ? this.take.begins + Math.min(0.5, this.take.end - this.take.begins) : 0;
    this.t = Math.max(lo, Math.min(this.take.end, t));
    this.hooks.onSeek(this.t);
  }
}

// Overall level of a spectrum in dB, for comparing sections at equal loudness.
export function loudness(a) {
  let sum = 0;
  for (let b = 0; b < a.power.length; b++) if (a.layout.freqs[b] > 30) sum += a.power[b] / a.noise / (1 + a.layout.blend[b]);
  return 10 * Math.log10(sum + 1e-13);
}
