/*
 * The tuner: a popup over the far end of the waterfall, with two views. The dial shows one
 * note and how far it is off, above a scope of the sound itself
 * (see scope.js). The other has a line for each of the twelve notes, with all octaves on
 * top of each other, on which every note leaves its trace: on the high side of the line is
 * sharp, on the low side flat. Several can be tuned at once. The rest of the sound lies
 * behind them as a soft texture.
 */
import { t } from './i18n.js';
import { settings as S } from './settings.js';
import { colourAt, pitchColour, tone, css } from './palettes.js';
import { formatHz } from './stage.js';
import { Scope } from './scope.js';
import { Chroma, TEXTURE, findNotes, withVoice, NoteKeeper } from './chroma.js';

const KB = self.KB;
const FONT = '-apple-system, "SF Pro Text", Roboto, "Segoe UI", system-ui, sans-serif';
const TUNED = 3;                  // cents
const LIFT = 6;                   // dB: the long looks show noise that much fainter than the waterfall
const LOOK = 0.04;                // seconds between two looks at all notes
const SPEED = 54;                 // pixels that a second takes on the lines
const KEEP = 14;                  // seconds of traces, for when the panel is resized
const SOFT = 0.5;                 // the brightest that the texture behind the notes gets
const SWEEP = 52 * Math.PI / 180; // half of the dial
const calm = self.matchMedia ? self.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

const whole = (c) => { const r = Math.round(c); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r); };
// Within one lane the middle is magnified, because there the last cents count.
const bend = (c) => Math.sign(c) * Math.pow(Math.min(1, Math.abs(c) / 50), 0.62);

export class Tuner {
  constructor(canvas, stage) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.stage = stage;
    this.roll = document.createElement('canvas');
    this.reset();
  }

  reset() {
    this.note = null;             // on the dial: { midi, letter, octave, cents, f }
    this.seen = -1e9;
    this.angle = 0; this.scope = null; this.rows = 0; this.strip = null; this.level = 0; this.good = 0;
    this.keeper = new NoteKeeper();
    this.chroma = null;
    this.looks = [];              // { t, list }: what each look found
    this.painted = 0;             // looks that are on the roll
    this.key = '';
  }

  // now: milliseconds. sound: { rate, read(from, count) } of what is on screen, or null.
  frame(now, sound) {
    const dt = Math.min(0.1, Math.max(0, (now - (this.last || now)) / 1000)), box = this.canvas, d = Math.min(2, self.devicePixelRatio || 1);
    this.last = now;
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    if (box.width !== Math.round(w * d) || box.height !== Math.round(h * d)) { box.width = Math.round(w * d); box.height = Math.round(h * d); }
    const ctx = this.ctx;
    this.w = w; this.h = h; this.d = d;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = this.stage.paper;
    ctx.fillRect(0, 0, w, h);
    this.green = this.stage.palette.light ? '14,122,66' : '88,214,150';
    if (S.tunerView === 'notes') this.drawNotes(ctx, now, sound); else this.drawDial(ctx, now, dt, sound);
  }

  text(s, x, y, size, weight, colour, align) {
    const ctx = this.ctx;
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colour;
    ctx.fillText(s, x, y);
    return ctx.measureText(s).width;
  }
  ink(alpha) { return `rgba(${this.stage.ink},${alpha})`; }
  // Green when it is in tune, or else the colour for sharp or flat.
  shade(c, alpha) { return `rgba(${Math.abs(c) < TUNED ? this.green : this.stage.shades[c > 0 ? 'peak' : 'dip']},${alpha})`; }

  /* ---------- the dial ---------- */

  drawDial(ctx, now, dt, sound) {
    const n = this.stage.tunerNote(false, true), glide = calm.matches ? 1 : Math.min(1, dt * 11);
    if (n) {
      if (!this.note || this.note.midi !== n.midi) this.good = 0;
      if (!this.note || now - this.seen > 600) this.shown = n.cents;
      this.note = n;
      this.seen = now;
      this.shown += (n.cents - this.shown) * Math.min(1, dt * 14);
      this.good = Math.abs(this.shown) < (this.good ? TUNED + 1 : TUNED) ? this.good + dt : 0;
    }
    const live = now - this.seen < 300, note = this.note;
    this.level += ((live ? 1 : 0.38) - this.level) * Math.min(1, dt * 7);
    if (note) this.angle += (Math.max(-50, Math.min(50, this.shown)) / 50 * SWEEP - this.angle) * glide;
    const a = note ? this.level : 1, tuned = note && live && this.good > 0.1;

    // As large as fits: the arc across, the note under its top.
    const w = this.w, low = Math.round(Math.max(64, Math.min(230, this.h * 0.31, this.h - 125))), h = this.h - low, pad = 25;
    this.drawScope(ctx, dt, sound, live ? n || note : null, tuned, h, low);
    const r = Math.max(60, Math.min((w / 2 - 28) / Math.sin(SWEEP) - 8, (h - pad - 10) / 1.07, 420)), cx = w / 2;
    const cy = pad + r + Math.max(0, (h - pad - 10 - r * 1.07) / 2);
    const at = (angle, q) => [cx + Math.sin(angle) * q, cy - Math.cos(angle) * q];
    const stroke = (angle, q0, q1, wide, colour) => {
      ctx.beginPath(); ctx.moveTo(...at(angle, q0)); ctx.lineTo(...at(angle, q1));
      ctx.lineWidth = wide; ctx.strokeStyle = colour; ctx.stroke();
    };
    ctx.lineCap = 'round';
    const long = Math.max(9, r * 0.085);
    // Where it is in tune.
    ctx.beginPath(); ctx.arc(cx, cy, r - long / 2, -Math.PI / 2 - SWEEP * TUNED / 50, -Math.PI / 2 + SWEEP * TUNED / 50);
    ctx.lineWidth = long + 8; ctx.lineCap = 'butt'; ctx.strokeStyle = `rgba(${this.green},${tuned ? 0.5 : 0.2})`; ctx.stroke();
    ctx.lineCap = 'round';
    const small = Math.max(10, Math.min(15, r * 0.075));
    for (let c = -50; c <= 50; c += 2) {
      const ten = c % 10 === 0, angle = c / 50 * SWEEP;
      if (!ten && (r < 130 || c % 2)) continue;
      stroke(angle, r - (ten ? long : long * 0.5), r, ten ? 2 : 1, this.ink(c === 0 ? 0.95 : ten ? 0.6 : 0.28));
      if (ten && (c % 20 === 0 || r > 170 || Math.abs(c) === 50 && r > 120)) { const p = at(angle, r + 13); this.text(whole(c), p[0], p[1], small, c ? 500 : 600, this.ink(c ? 0.55 : 0.9), 'center'); }
    }

    const q = r - long * 1.5;
    if (!note) {
      this.text(t('Play or sing a note'), cx, cy - r * 0.42, Math.max(14, Math.min(20, r * 0.1)), 500, this.ink(0.6), 'center');
      return;
    }

    // The needle: a slim wedge that points at the scale.
    ctx.globalAlpha = a;
    const tip = at(this.angle, r + 3), foot = q - r * 0.055, side = Math.max(2.5, r * 0.017) / foot, b0 = at(this.angle - side, foot), b1 = at(this.angle + side, foot);
    ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(...b0); ctx.lineTo(...b1); ctx.closePath();
    ctx.fillStyle = ctx.strokeStyle = tuned ? `rgb(${this.green})` : this.ink(1); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke();

    // The note, with the octave low beside it, and what to do.
    const size = Math.min(170, r * 0.4), y = cy - r * 0.43, main = tuned ? `rgb(${this.green})` : this.ink(0.95);
    ctx.font = '600 ' + size + 'px ' + FONT;
    const wide = ctx.measureText(note.letter).width;
    this.text(note.letter, cx - wide / 2, y, size, 600, main);
    this.text(String(note.octave), cx + wide / 2 + size * 0.05, y + size * 0.3, size * 0.36, 500, this.ink(0.7));
    const line = Math.max(14, Math.min(30, r * 0.12)), y1 = y + size * 0.5 + line * 0.75;
    this.text(tuned ? t('In tune') : Math.abs(this.shown) < 1 ? '0' : whole(this.shown) + ' ' + t('cents'), cx, y1, line, 600, this.shade(tuned ? 0 : this.shown, 1), 'center');
    if (y1 + line * 1.5 < h) this.text(formatHz(note.f, true), cx, y1 + line * 1.12, Math.max(11.5, line * 0.62), 500, this.ink(0.62), 'center');
    ctx.globalAlpha = 1;
  }

  /*
   * Below the dial the sound itself, as a line, and under it the same line again and
   * again as a small waterfall. Upright stripes are in tune, and they lean the way the
   * note is off.
   */
  drawScope(ctx, dt, sound, note, tuned, top, high) {
    const w = this.w, line = Math.round(high * 0.42), y0 = top + line * 0.5, flow = top + line + 2, fh = high - line - 2;
    ctx.fillStyle = this.ink(0.14);
    ctx.fillRect(0, y0 - 0.5, w, 1);
    if (!sound) return;
    if (!this.scope) this.scope = new Scope(360);
    const scope = this.scope, end = Math.round(this.stage.t * sound.rate), still = end === this.heard;
    this.heard = end;
    // Frozen, it rests; otherwise it shows what comes in.
    if (!still || !this.wave) this.wave = scope.update(dt, sound, end, note);
    const y = this.wave, n = y.length, p = this.stage.palette, f = note ? note.f : 0, z = scope.zoom;

    const key = [S.palette, tuned && 1, note ? note.midi : 0].join('/');
    if (key !== this.tint || !this.shades) {
      this.tint = key;
      this.shades = [];
      for (let i = 0; i < 64; i++) this.shades.push(p.byPitch ? pitchColour(p, f || 220, i / 63 * 0.92) : colourAt(p, i / 63 * 0.92));
    }
    const strip = this.strip || (this.strip = document.createElement('canvas')), sh = Math.max(1, Math.round(fh * this.d));
    if (strip.width !== n || strip.height !== sh || this.stripOf !== S.palette) { strip.width = n; strip.height = sh; this.stripOf = S.palette; this.row = 0; this.rest = 0; const c = strip.getContext('2d'); c.fillStyle = this.stage.paper; c.fillRect(0, 0, n, sh); }
    if (!still) {
      this.rest += dt * 80 * this.d;
      const more = Math.min(sh, Math.floor(this.rest));
      this.rest -= Math.floor(this.rest);
      if (more) {
        const c = strip.getContext('2d'), image = c.createImageData(n, 1), px = image.data;
        for (let i = 0; i < n; i++) {
          const v = Math.max(0, y[i]), c3 = this.shades[Math.round(63 * Math.min(1, Math.pow(v, 0.8) * (0.7 + 0.3 * z)))];
          px[4 * i] = c3[0]; px[4 * i + 1] = c3[1]; px[4 * i + 2] = c3[2]; px[4 * i + 3] = 255;
        }
        for (let k = 0; k < more; k++) { this.row = (this.row - 1 + sh) % sh; c.putImageData(image, 0, this.row); }
      }
    }
    const first = sh - this.row, d = this.d;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(strip, 0, this.row, n, first, 0, flow, w, first / d);
    if (this.row) ctx.drawImage(strip, 0, 0, n, this.row, 0, flow + first / d, w, this.row / d);

    ctx.beginPath();
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * w, v = y0 - y[i] * line * 0.44; if (i) ctx.lineTo(x, v); else ctx.moveTo(x, v); }
    ctx.lineJoin = 'round';
    ctx.lineWidth = 1 + 0.8 * z;
    ctx.strokeStyle = tuned ? `rgb(${this.green})` : p.byPitch && note ? css(pitchColour(p, f, 0.86)) : this.ink(0.5 + 0.4 * z);
    ctx.stroke();
  }

  /* ---------- all twelve notes ---------- */

  hear(sound) {
    const now = this.stage.t, last = this.looks.length ? this.looks[this.looks.length - 1].t : -1e9;
    if (now < last - 0.02 || now > last + 0.6) { this.looks = []; this.painted = 0; this.key = ''; this.keeper = new NoteKeeper(); }
    if (!sound || this.looks.length && now < last + LOOK) return;
    if (!this.chroma || this.chroma.rate !== sound.rate) this.chroma = new Chroma(sound.rate);
    this.chroma.hear(sound.read, Math.round(now * sound.rate));
    const list = this.chroma.partials(), lead = this.stage.tunerNote(false, true), hum = (f, db) => this.stage.isHum(f, db) && db < -60;
    this.keeper.update(now, withVoice(findNotes(list), list, lead && lead.f), S.a4, hum);
    let top = -200;
    list.forEach((p) => { top = Math.max(top, p.db); });
    const traces = [];
    list.map((p) => {
      const m = 69 + 12 * Math.log2(p.f / S.a4), k = Math.round(m), octave = p.of >= 0 && (p.n & (p.n - 1)) === 0;
      // How bright: by its level, the quiet ones as far as they stand out. An overtone that
      // falls on the line of another note is fainter.
      const loud = Math.max(0, Math.min(1, (p.db + 88) / 58)) * Math.max(0, Math.min(1, (p.db - top + 46) / 34));
      return { lane: ((k % 12) + 12) % 12, cents: (m - k) * 100, x: loud * (octave ? 1 : p.of >= 0 ? 0.5 : 0.75) };
    }).sort((p, q) => q.x - p.x).forEach((p) => {
      // Octaves of one note lie on top of each other, so they make one trace.
      const o = p.x > 0.05 && traces.find((q) => q.lane === p.lane && Math.abs(q.cents - p.cents) < 14);
      if (o) { o.cents += (p.cents - o.cents) * p.x * p.x / (o.weight += p.x * p.x); } else if (p.x > 0.05) traces.push({ lane: p.lane, cents: p.cents, x: p.x, weight: p.x * p.x });
    });
    // Two octaves that differ a little take turns, which would make a steady note tremble.
    const before = this.looks.length ? this.looks[this.looks.length - 1].list : [];
    traces.forEach((p) => {
      let was = null;
      before.forEach((q) => { const far = Math.abs(q.cents - p.cents); if (q.lane === p.lane && far < 12 && (!was || far < Math.abs(was.cents - p.cents))) was = q; });
      if (was) p.cents = was.cents + (p.cents - was.cents) * 0.35;
    });
    this.looks.push({ t: now, list: traces.reverse(), texture: this.chroma.texture(S.a4) });
    while (this.looks[0].t < now - KEEP) { this.looks.shift(); this.painted--; }
  }

  // Each lane has its own hue where the palette has hues.
  hue(lane, x) { const p = this.stage.palette; return p.byPitch ? pitchColour(p, 45 * Math.pow(2, lane * 0.66), 0.3 + 0.55 * x) : colourAt(p, 0.34 + 0.6 * x); }

  // The texture between two looks, as columns of the roll from x0 + 1 to x1.
  paintTexture(g, a, b, x0, x1, place, rc, lying) {
    if (!this.steps || this.steps.length !== rc) {
      // Which step of the texture each pixel shows: the inverse of bend().
      this.steps = Float32Array.from({ length: rc }, (_, i) => {
        const at = (i + 0.5) / rc * 12, k = Math.floor(at), u = 2 * (at - k) - 1;
        return Math.max(0, Math.min(TEXTURE - 1.01, (k + 0.5 + 0.5 * Math.sign(u) * Math.pow(Math.abs(u), 1 / 0.62)) * TEXTURE / 12 - 0.5));
      });
    }
    if (!this.softs) this.softs = Array.from({ length: 12 * 32 }, (_, i) => this.hue(i >> 5, (i & 31) / 31 * SOFT));
    const look = this.stage.look(), light = (tex) => tex.map((db) => tone(Math.max(-127, Math.min(0, db + LIFT)), look)), p = light(a.texture), q = light(b.texture);
    const image = lying ? g.createImageData(1, rc) : g.createImageData(rc, 1), px = image.data;
    for (let x = x0 + 1; x <= x1; x++) {
      const u = (x - x0) / (x1 - x0);
      for (let i = 0; i < rc; i++) {
        const s = this.steps[i], k = Math.floor(s), r = s - k, v0 = p[k] + (p[k + 1] - p[k]) * r, v1 = q[k] + (q[k + 1] - q[k]) * r, v = v0 + (v1 - v0) * u;
        const c = this.softs[Math.floor(i / rc * 12) * 32 + Math.min(31, Math.round(v * 31))], o = 4 * (lying ? rc - 1 - i : i);
        px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255 * Math.min(0.62, v * 0.85);
      }
      g.putImageData(image, lying ? place(x) : 0, lying ? 0 : place(x));
    }
  }

  /*
   * The traces run the way the waterfall does: to the right on a wide screen, with C at the
   * bottom, and down on an upright one, with C at the left. Here `a` goes along with time
   * and `c` across the notes, from low to high.
   */
  drawNotes(ctx, now, sound) {
    this.hear(sound);
    const lying = this.stage.side, d = this.d, long = lying ? this.w : this.h, wide = lying ? this.h : this.w, lane = wide / 12;
    const size = Math.max(10, Math.min(24, lane * (lying ? 0.62 : 0.42))), head = Math.round(lying ? size * 5.1 + 14 : size * 2.9 + 16);
    const across = (k, cents) => (k + 0.5 + 0.5 * bend(cents)) * lane;
    // A box from a to b along time and from c to e across.
    const box = (g, a, b, c, e) => { if (lying) g.fillRect(a, wide - e, b - a, e - c); else g.fillRect(c, a, e - c, b - a); };
    const lanes = this.keeper.lanes(this.stage.t);

    // The traces are painted once and then moved along, like the waterfall.
    const roll = this.roll, rl = Math.max(1, Math.round((long - head) * d)), rc = Math.round(wide * d), key = [rl, rc, lying, S.palette].join('/'), px = SPEED * d;
    const g = roll.getContext('2d');
    if (key !== this.key) { this.key = key; this.softs = this.steps = null; roll.width = lying ? rl : rc; roll.height = lying ? rc : rl; this.painted = 0; }
    // The newest comes first, so time runs backwards on the roll.
    const place = (x) => ((-x % rl) + rl) % rl;
    for (this.painted = Math.max(1, this.painted); this.painted < this.looks.length; this.painted++) {
      const a = this.looks[this.painted - 1], b = this.looks[this.painted], x0 = Math.floor(a.t * px), x1 = Math.floor(b.t * px), n = x1 - x0;
      if (b.t < this.stage.t - (long - head) / SPEED - 0.2 || n <= 0) continue;
      this.paintTexture(g, a, b, x0, x1, place, rc, lying);
      b.list.forEach((p) => {
        // Joined to where the same partial was a moment ago.
        let was = null;
        a.list.forEach((q) => { if (q.lane === p.lane && Math.abs(q.cents - p.cents) < (was ? Math.abs(was.cents - p.cents) : 30)) was = q; });
        was = was || { cents: p.cents, x: 0 };
        g.fillStyle = css(this.hue(p.lane, p.x));
        const thick = Math.max(1, lane * d * 0.24 * p.x);
        for (let i = 1; i <= n; i++) {
          const u = i / n, at = place(x0 + i), c = across(p.lane, was.cents + (p.cents - was.cents) * u) * d - thick / 2;
          g.globalAlpha = Math.min(1, (was.x + (p.x - was.x) * u) * 1.5);
          if (lying) g.fillRect(at, rc - c - thick, 1, thick); else g.fillRect(c, at, thick, 1);
        }
      });
      g.globalAlpha = 1;
    }

    for (let k = 0; k < 12; k++) {
      const o = lanes[k], tuned = o && o.now && Math.abs(o.cents) < TUNED, mid = Math.round(across(k, 0) * d) / d, half = tuned ? 0.75 : 0.5;
      if (k % 2) { ctx.fillStyle = this.ink(0.025); box(ctx, 0, long, k * lane, (k + 1) * lane); }
      ctx.fillStyle = tuned ? `rgba(${this.green},0.95)` : this.ink(o && o.now ? 0.5 : 0.2);
      box(ctx, head, long, mid - half, mid + half);
    }
    if (this.looks.length > 1) {
      // One look behind, so that new pieces come in from outside the edge.
      const newest = Math.floor(this.looks[this.looks.length - 1].t * px), begin = place(newest), shift = Math.round(Math.min(newest, (this.stage.t - LOOK) * px) - newest);
      ctx.save();
      ctx.beginPath(); if (lying) ctx.rect(head, 0, long - head, wide); else ctx.rect(0, head, wide, long - head); ctx.clip();
      ctx.setTransform(1, 0, 0, 1, lying ? head * d + shift : 0, lying ? 0 : head * d + shift);
      if (this.stage.palette.light) ctx.globalCompositeOperation = 'multiply';
      const part = (from, n, to) => { if (n < 1) return; if (lying) ctx.drawImage(roll, from, 0, n, rc, to, 0, n, rc); else ctx.drawImage(roll, 0, from, rc, n, 0, to, rc, n); };
      part(begin, rl - begin, 0);
      part(0, begin, rl - begin);
      ctx.restore();
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }

    for (let k = 0; k < 12; k++) {
      const o = lanes[k], c = across(k, 0), fade = !o ? 0 : o.now ? 1 : Math.max(0, 0.6 * (1 - o.age / 3)), on = o && o.now;
      const letter = KB.note(S.a4 * Math.pow(2, (k - 9) / 12), S.a4).letter, weight = on ? 700 : 500;
      ctx.font = weight + ' ' + size + 'px ' + FONT;
      const w = ctx.measureText(letter).width, x = lying ? 9 : c - w / 2 - (o && fade > 0 ? size * 0.18 : 0), y = lying ? wide - c : size * 0.5 + 7;
      this.text(letter, x, y, size, weight, on ? this.ink(1) : this.ink(0.42 + 0.3 * fade));
      if (!o || fade <= 0) continue;
      ctx.globalAlpha = fade;
      this.text(String(o.octave), x + w + 1, y + size * 0.28, size * 0.66, 500, this.ink(0.75));
      if (lying) this.text(whole(o.cents), head - 13, y, size, 600, this.shade(o.cents, 1), 'right');
      else this.text(whole(o.cents), c, y + size * 1.25, Math.min(size, 13), 600, this.shade(o.cents, 1), 'center');
      // Where it is now, at the start of its line.
      const at = across(k, o.cents), dot = Math.max(2, Math.min(4.5, lane * 0.12));
      ctx.fillStyle = this.shade(o.cents, 1);
      ctx.beginPath(); if (lying) ctx.arc(head - 3, wide - at, dot, 0, 7); else ctx.arc(at, head - 3, dot, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!this.looks.length) this.text(t('Play or sing a note'), this.w / 2, this.h / 2, 14, 500, this.ink(0.6), 'center');
  }
}
