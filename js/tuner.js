/*
 * The tuner: a popup over the far end of the waterfall, with two views. The dial shows one
 * note and how far it is off, with a scope of the sound itself behind it (see scope.js).
 * The other is a waterfall of all sound with the octaves on top of each other, in twelve
 * strips: on the high side of the middle is sharp, on the low side flat. The picture is what
 * was measured; what is recognised as a note only lights up in it. Both keep to the live
 * sound, also when the waterfall is frozen or shows an earlier moment.
 */
import { t } from './i18n.js';
import { settings as S } from './settings.js';
import { colourAt, pitchColour, css, tone } from './palettes.js';
import { formatHz } from './stage.js';
import { inkOf } from './dress.js';
import { Scope } from './scope.js';
import { Chroma, FOLDED, findNotes, withVoice, NoteKeeper } from './chroma.js';

const KB = self.KB;
const FONT = '-apple-system, "SF Pro Text", Roboto, "Segoe UI", system-ui, sans-serif';
const TUNED = 3;                  // cents
const LIFT = -3;                  // dB: octaves add up here, which this takes off again
const LOOK = 0.04;                // seconds between two looks at all notes
const REST = 0.7;                 // brightness of the sound itself, which leaves room for the notes in it
const THIN = 6;                   // cents: half the width of the light on a note
const BRIGHT = 0.74;              // the most light it gets, short of white
const EASE = 0.34;                // how much it comes up or goes with each look
const SPEED = 54;                 // pixels that a second takes on the strips
const FLOW = 60;                  // pixels that a second takes behind the dial
const KEEP = 14;                  // seconds of traces, for when the panel is resized
const POINTS = 300;               // of the scope, across
const SIDE = 15;                  // pixels between the words and the edge
const SWEEP = 52 * Math.PI / 180; // half of the dial
const calm = self.matchMedia ? self.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

const whole = (c) => { const r = Math.round(c); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r); };

/*
 * A picture that rolls. Each line of pixels is painted once, and from then on only moves.
 * Line n takes the place of the one that has just left. New ones come in at the left when
 * it is lying, or else at the top.
 */
class Roll {
  constructor() { this.canvas = document.createElement('canvas'); this.g = this.canvas.getContext('2d'); this.key = ''; }

  // long: lines of time. Empties it, and returns true, when anything about it has changed.
  fit(long, wide, lying, more) {
    const key = [long, wide, lying, more].join('/');
    if (key === this.key) return false;
    Object.assign(this, { key: key, long: long, wide: wide, lying: lying, image: lying ? this.g.createImageData(1, wide) : this.g.createImageData(wide, 1) });
    this.canvas.width = lying ? long : wide;
    this.canvas.height = lying ? wide : long;
    return true;
  }
  place(n) { return ((-n % this.long) + this.long) % this.long; }
  // Pixel i across the line that is being painted, from low to high.
  set(i, r, g, b, a) { const o = 4 * (this.lying ? this.wide - 1 - i : i), px = this.image.data; px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = a; }
  put(n) { this.g.putImageData(this.image, this.lying ? this.place(n) : 0, this.lying ? 0 : this.place(n)); }

  // Draws it with line n at `at`, each `thick` pixels of the screen, over `across` pixels.
  show(ctx, n, at, thick, across) {
    const first = this.place(n), part = (from, count, to) => {
      if (count < 1) return;
      if (this.lying) ctx.drawImage(this.canvas, from, 0, count, this.wide, at + to * thick, 0, count * thick, across);
      else ctx.drawImage(this.canvas, 0, from, this.wide, count, 0, at + to * thick, across, count * thick);
    };
    part(first, this.long - first, 0);
    part(0, first, this.long - first);
  }
}

export class Tuner {
  constructor(canvas, stage) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.stage = stage;
    this.roll = new Roll();
    this.trace = new Roll();      // behind the dial
    this.pick = -1;               // the strip that is pointed at
    this.reset();
  }

  reset() {
    this.note = null;             // on the dial: { midi, letter, octave, cents, f }
    this.seen = -1e9;
    this.angle = 0; this.scope = null; this.level = 0; this.good = 0;
    this.keeper = new NoteKeeper();
    this.chroma = null;
    this.looks = [];              // { t, sound, tones }: see hear()
    this.painted = 0;             // looks that are on the roll
    this.roll.key = this.trace.key = '';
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
    this.halo = S.tunerView !== 'notes'; // the dial stands on the picture of the sound
    if (S.tunerView === 'notes') this.drawNotes(ctx, now, sound); else this.drawDial(ctx, now, dt, sound);
  }

  // own: a letter of a note, which a Pro look has its own shape and colour for.
  text(s, x, y, size, weight, colour, align, own) {
    const ctx = this.ctx, dress = own && this.stage.dress;
    ctx.font = dress ? this.stage.face(weight, size) : weight + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    if (this.halo) { ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = this.stage.halo; ctx.strokeText(s, x, y); }
    // Green, for in tune, goes before the colour of the look.
    ctx.fillStyle = dress && colour ? colour : dress ? inkOf(ctx, dress, y, size * 0.8) : colour || this.ink(0.95);
    if (dress && dress.glow) { ctx.shadowColor = colour || `rgba(${dress.glow},0.8)`; ctx.shadowBlur = Math.min(40, size * 0.35) * this.d; }
    ctx.fillText(s, x, y);
    ctx.shadowBlur = 0;
    return ctx.measureText(s).width;
  }
  // Cents, which hang on their sign: it stays where it is, and so does each digit.
  value(cents, x, y, size, colour) {
    const s = whole(cents), signed = isNaN(+s[0]), digits = signed ? s.slice(1) : s;
    this.ctx.font = '600 ' + size + 'px ' + FONT;
    const cell = this.ctx.measureText('0').width;
    if (signed) this.text(s[0], x - cell * 1.08, y, size, 600, colour, 'right');
    for (let i = 0; i < digits.length; i++) this.text(digits[i], x + (i - 0.5) * cell, y, size, 600, colour, 'center');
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

    // As large as fits: the arc across, the note inside it. The dial faces the edge where new
    // sound comes in: up on an upright screen, and on a wide one to the left, with sharp at the top.
    const lying = this.stage.side, w = lying ? this.h : this.w, h = lying ? this.w : this.h, pad = lying ? 36 : 28;
    const r = Math.max(60, Math.min((w / 2 - 28) / Math.sin(SWEEP) - 8, (h - pad - 10) / 1.07, 420)), across = w / 2;
    this.drawScope(ctx, dt, sound, live ? { f: (n || note).f, midi: note.midi, cents: this.angle / SWEEP * 50 } : null, r, tuned);
    const along = pad + r + Math.max(0, (h - pad - 10 - r * 1.07) / (lying ? 4 : 2));
    const at = (angle, q) => (lying ? [along - Math.cos(angle) * q, across - Math.sin(angle) * q] : [across + Math.sin(angle) * q, along - Math.cos(angle) * q]);
    // The middle of the words.
    const cx = lying ? along - r * 0.2 : across, cy = lying ? across + r * 0.38 : along;
    const stroke = (angle, q0, q1, wide, colour) => {
      ctx.beginPath(); ctx.moveTo(...at(angle, q0)); ctx.lineTo(...at(angle, q1));
      ctx.lineWidth = wide; ctx.strokeStyle = colour; ctx.stroke();
    };
    ctx.lineCap = 'round';
    const long = Math.max(9, r * 0.085);
    // Where it is in tune.
    ctx.beginPath(); ctx.arc(lying ? along : across, lying ? across : along, r - long / 2, (lying ? -Math.PI : -Math.PI / 2) - SWEEP * TUNED / 50, (lying ? -Math.PI : -Math.PI / 2) + SWEEP * TUNED / 50);
    ctx.lineWidth = long + 8; ctx.lineCap = 'butt'; ctx.strokeStyle = `rgba(${this.green},${tuned ? 0.5 : 0.2})`; ctx.stroke();
    ctx.lineCap = 'round';
    const small = Math.max(10, Math.min(15, r * 0.075));
    for (let c = -50; c <= 50; c += 2) {
      const ten = c % 10 === 0, angle = c / 50 * SWEEP;
      if (!ten && (r < 130 || c % 2)) continue;
      stroke(angle, r - (ten ? long : long * 0.5), r, ten ? 2 : 1, this.ink(c === 0 ? 0.95 : ten ? 0.6 : 0.28));
      if (ten && (c % 20 === 0 || r > 170 || Math.abs(c) === 50 && r > 120)) { const p = at(angle, r + (lying ? 18 : 13)); this.text(whole(c), p[0], p[1], small, c ? 500 : 600, this.ink(c ? 0.55 : 0.9), 'center'); }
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
    ctx.fillStyle = ctx.strokeStyle = tuned ? `rgb(${this.green})` : this.stage.dress ? `rgb(${this.stage.dress.line})` : this.ink(1); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke();

    // The note, with the octave low beside it, and what to do.
    const size = Math.min(170, r * 0.4), y = cy - r * 0.43, main = tuned ? `rgb(${this.green})` : '';
    // Each part has its own place, so nothing moves when another part gets wider.
    ctx.font = this.stage.face(600, size);
    const edge = cx + ctx.measureText('G').width / 2 + size * 0.05;
    this.text(note.letter[0], cx, y, size, 600, main, 'center', true);
    if (note.letter[1]) this.text(note.letter[1], edge, y - size * 0.24, size * 0.5, 600, main, 'left', true);
    this.text(String(note.octave), edge, y + size * 0.3, size * 0.36, 500, this.ink(0.7));
    const line = Math.max(16, Math.min(38, r * 0.15)), y1 = y + size * 0.5 + line * 0.72;
    this.value(this.shown, cx + line * 0.3, y1, line, this.shade(tuned ? 0 : this.shown, 1));
    if (y1 + line * 1.4 < this.h) {
      const hz = formatHz(note.f, true), cut = hz.search(/[. ]/), small = Math.max(11.5, line * 0.5);
      this.text(hz.slice(0, cut), cx, y1 + line * 1.05, small, 500, this.ink(0.62), 'right');
      this.text(hz.slice(cut), cx, y1 + line * 1.05, small, 500, this.ink(0.62));
    }
    ctx.globalAlpha = 1;
  }

  // The sound itself, behind the whole dial. It runs the way the waterfall does.
  // The middle is the perfect note; each row lies as far off it as the needle did.
  drawScope(ctx, dt, sound, note, r, tuned) {
    if (!sound) return;
    const lying = this.stage.side, w = lying ? this.h : this.w, h = lying ? this.w : this.h, d = this.d, N = POINTS, scope = this.scope || (this.scope = new Scope(N)), end = Math.round(this.stage.heard * sound.rate);
    scope.part = Math.min(0.42, 300 / w);
    // It rests when nothing new comes in.
    if (end !== this.heard) { this.heard = end; scope.update(dt, sound, end, note); }
    const thick = Math.round(1.5 * d), flow = FLOW * d, trace = this.trace, long = Math.ceil(h * d / thick) + 1, rows = scope.rows, now = scope.time * flow, last = Math.floor(now / thick);
    if (trace.fit(long, N, lying, [S.palette, w, Math.round(r)].join())) { this.shades = new Map(); this.traced = last - long; }
    // Each note in its own hue, as on the waterfall.
    const shadesOf = (midi) => {
      if (!this.shades.has(midi)) this.shades.set(midi, Array.from({ length: 64 }, (_, i) => { const p = this.stage.palette, x = i / 63 * 0.84; return p.byPitch ? pitchColour(p, midi === null ? 220 : S.a4 * Math.pow(2, (midi - 69) / 12), x) : colourAt(p, x); }));
      return this.shades.get(midi);
    };
    for (let n = Math.max(this.traced + 1, last - long + 1), i = rows.length; n <= last; n++) {
      const time = n * thick / flow;
      for (i = rows.length - 1; i > 0 && rows[i].time > time;) i--;
      const row = rows[i], next = rows[Math.min(rows.length - 1, i + 1)], none = !row || row.time > time;
      const u = none || next === row ? 0 : (time - row.time) / (next.time - row.time), mist = none ? 0 : 0.2 * (row.mist + (next.mist - row.mist) * u);
      const off = none ? 0 : this.aside(row.cents + (Math.abs(next.cents - row.cents) < 12 ? next.cents - row.cents : 0) * u, r) / w * N, shades = none ? null : shadesOf(row.midi);
      for (let x = 0; x < N; x++) {
        if (none) { trace.set(x, 0, 0, 0, 0); continue; }
        // The mist is thickest in the middle.
        const at = x - off, k = Math.floor(at), soft = Math.sin(Math.PI * (x + 0.5) / N);
        const v = Math.max(0, k < 0 || k >= N - 1 ? 0 : row.y[k] + (row.y[k + 1] - row.y[k]) * (at - k)) + mist * soft * soft, c = shades[Math.min(63, Math.round(63 * v))];
        trace.set(x, c[0], c[1], c[2], 255 * Math.min(1, v * 6));
      }
      trace.put(n);
    }
    this.traced = last;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    trace.show(ctx, last, Math.round(now) - (last + 1) * thick, thick, w * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    // What is older is fainter.
    const age = lying ? ctx.createLinearGradient(0, 0, h, 0) : ctx.createLinearGradient(0, 0, 0, h);
    age.addColorStop(0, css(colourAt(this.stage.palette, 0), 0)); age.addColorStop(1, css(colourAt(this.stage.palette, 0), 0.65));
    ctx.fillStyle = age;
    ctx.fillRect(0, 0, this.w, this.h);
    const half = Math.max(6, this.aside(TUNED, r));
    this.band(ctx, 0, h, w / 2 - half, w / 2 + half, tuned ? this.green : this.stage.ink, tuned ? 2 : 1, lying);
  }
  // How far from the middle a note stands that is this many cents off: under the needle.
  aside(cents, r) { return Math.sin(cents / 50 * SWEEP) * r; }

  // A strip like the one under the cursor of the waterfall, which leaves the picture in sight.
  band(ctx, a, b, c, e, rgb, more, lying, bare) {
    const box = (c0, c1) => { if (lying) ctx.fillRect(a, this.h - c1, b - a, c1 - c0); else ctx.fillRect(c0, a, c1 - c0, b - a); };
    ctx.fillStyle = `rgba(${rgb},${0.05 * more})`;
    if (!bare) box(c, e);
    ctx.fillStyle = `rgba(${rgb},${0.16 * more})`;
    box(c, c + 0.5); box(e - 0.5, e);
  }

  /* ---------- all twelve notes ---------- */

  hear(sound) {
    const now = this.stage.heard, last = this.looks.length ? this.looks[this.looks.length - 1] : null;
    if (last && (now < last.t - 0.02 || now > last.t + 0.6)) { this.looks = []; this.painted = 0; this.roll.key = ''; this.keeper = new NoteKeeper(); }
    if (!sound || this.looks.length && now < last.t + LOOK) return;
    if (!this.chroma || this.chroma.rate !== sound.rate) this.chroma = new Chroma(sound.rate);
    this.chroma.hear(sound.read, Math.round(now * sound.rate));
    const list = this.chroma.partials(), lead = this.stage.tunerNote(false, true), hum = (f, db) => this.stage.isLiveHum(f, db) && db < -60;
    this.keeper.update(now, withVoice(findNotes(list), list, lead && lead.f), S.a4, hum);
    const all = this.chroma.fold(S.a4);
    this.looks.push({ t: now, sound: all, tones: this.follow(this.looks.length ? last.tones : [], all, now, hum) });
    while (this.looks[0].t < now - KEEP) { this.looks.shift(); this.painted--; }
  }

  /*
   * The notes that light up between the last look and this one, each with its pitch in
   * semitones at three moments, `from`, `half` and `to`, and how far its light was up and is
   * now. They are the notes that are named at the head. Where one sounds alone its pitch is
   * read twice in each look, which follows a voice more closely.
   */
  follow(before, all, now, hum) {
    const one = [0, LOOK / 2].map((ago) => this.chroma.voice(ago)).filter((f) => f && !hum(f, -61)).map((f) => 69 + 12 * Math.log2(f / S.a4));
    const heard = one.length ? [one] : this.keeper.lanes(now).filter((o) => o && o.now).map((o) => [o.midi + o.cents / 100]);
    const left = before.filter((o) => o.on > 0), apart = (m, o) => { const d = m - o.to; return d - 12 * Math.round(d / 12); };
    const tones = heard.map((m) => {
      const i = left.findIndex((o) => Math.abs(apart(m[0], o)) < 1), was = i < 0 ? { to: m[0], on: 0 } : left.splice(i, 1)[0];
      // It glides a little, so that a stray reading does not show.
      const half = was.to + 0.45 * apart(m[m.length - 1], was), to = half + 0.45 * apart(m[0], { to: half });
      return { from: was.to, half: half, to: to, was: was.on, on: Math.min(1, was.on + EASE), db: this.gather(all, to) };
    });
    // What has stopped goes out.
    return tones.concat(left.map((o) => ({ from: o.to, half: o.to, to: o.to, was: o.on, on: Math.max(0, o.on - EASE), db: o.db })));
  }

  // The level of a note, whose energy lies spread around its pitch while that moves.
  gather(all, m) {
    let sum = 0;
    const mid = Math.round((m + 0.5) * FOLDED / 12), wide = Math.round(0.4 * FOLDED / 12);
    for (let i = mid - wide; i <= mid + wide; i++) sum += Math.pow(10, all[((i % FOLDED) + FOLDED) % FOLDED] / 10);
    return 10 * Math.log10(sum + 1e-13);
  }

  // Which note is pointed at, or −1. x and y in the picture.
  laneAt(x, y) {
    if (S.tunerView !== 'notes') return -1;
    return Math.max(0, Math.min(11, Math.floor(12 * (this.stage.side ? 1 - y / this.h : x / this.w))));
  }

  // Each lane has its own hue where the palette has hues.
  hue(lane, x) { const p = this.stage.palette; return p.byPitch ? pitchColour(p, 45 * Math.pow(2, lane * 0.66), x) : colourAt(p, x); }

  // The sound between two looks, as lines x0 + 1 to x1 of the roll, in the colours and with
  // the contrast of the waterfall.
  paint(a, b, x0, x1) {
    if (!this.tints) {
      this.tints = new Uint8ClampedArray(48 * 128 * 3);
      for (let k = 0; k < 48; k++) for (let i = 0; i < 128; i++) this.tints.set(this.hue((k + 0.5) / 4 - 0.5, i / 127), (k * 128 + i) * 3);
    }
    const roll = this.roll, rc = roll.wide, look = this.stage.look(), light = (db) => tone(Math.max(-127, Math.min(0, db + LIFT)), look), tints = this.tints, wide = FOLDED / rc;
    // A pixel shows the loudest step in it, or lies between two steps.
    const pixels = (all) => {
      const v = all.map(light), out = new Float32Array(rc);
      for (let i = 0; i < rc; i++) {
        if (wide <= 1) { const s = (i + 0.5) * wide - 0.5, k = Math.max(0, Math.min(FOLDED - 2, Math.floor(s))); out[i] = v[k] + (v[k + 1] - v[k]) * Math.max(0, Math.min(1, s - k)); } else
          for (let k = Math.floor(i * wide), end = Math.min(FOLDED, Math.ceil((i + 1) * wide)); k < end; k++) if (v[k] > out[i]) out[i] = v[k];
      }
      return out;
    };
    const old = a.pixels && a.pixels.length === rc ? a.pixels : pixels(a.sound), fresh = b.pixels = pixels(b.sound);
    a.pixels = null;
    // Each note lights up a little where its pitch is, in the colours of the picture and with
    // its grain. Where it slides its light is spread out, so what rests shows best.
    const thin = Math.max(THIN * rc / 1200, 0.6 * this.d), glint = new Float32Array(rc), pitch = (o, u) => (u < 0.5 ? o.from + (o.half - o.from) * 2 * u : o.half + (o.to - o.half) * (2 * u - 1));
    const tones = b.tones.map((o) => ({ o: o, top: Math.min(BRIGHT, 0.22 + light(o.db)) }));
    for (let x = x0 + 1; x <= x1; x++) {
      const u = (x - x0) / (x1 - x0);
      glint.fill(0);
      tones.forEach(({ o, top }) => {
        const m0 = pitch(o, u - 1 / (x1 - x0)), m1 = pitch(o, u), c0 = (Math.min(m0, m1) + 0.5) * rc / 12, c1 = (Math.max(m0, m1) + 0.5) * rc / 12, most = top * (o.was + (o.on - o.was) * u) / (1 + (c1 - c0) / (4 * thin));
        for (let i = Math.floor(c0 - 6 * thin); i <= c1 + 6 * thin; i++) {
          const off = Math.max(0, c0 - i - 0.5, i + 0.5 - c1) / thin, k = ((i % rc) + rc) % rc;
          glint[k] = Math.max(glint[k], most * (0.6 * Math.exp(-off * off) + 0.4 * Math.exp(-off * off / 9)));
        }
      });
      for (let i = 0; i < rc; i++) {
        const raw = (old[i] + (fresh[i] - old[i]) * u) * REST, v = Math.max(raw, raw * 0.25 + glint[i] * (0.72 + 0.6 * raw)), c = 3 * (Math.floor(i / rc * 48) * 128 + Math.round(Math.min(1, v) * 127));
        roll.set(i, tints[c], tints[c + 1], tints[c + 2], 255);
      }
      roll.put(x);
    }
  }

  // Of the names and cents, and of the head that holds them. top: room for the small cross.
  sizes(lane, lying) {
    const size = Math.max(10, Math.min(20, lane * (lying ? 0.56 : 0.42))), small = Math.min(size, 13), top = 17;
    return { size: size, small: small, top: top, head: Math.round(lying ? SIDE + size * 1.95 + small * 2.1 + 14 : top + size + small + 15) };
  }

  /*
   * The sound runs the way the waterfall does: to the right on a wide screen, with C at the
   * bottom, and down on an upright one, with C at the left. Here `a` goes along with time
   * and `c` across the notes, from low to high.
   */
  drawNotes(ctx, now, sound) {
    this.hear(sound);
    const lying = this.stage.side, d = this.d, long = lying ? this.w : this.h, wide = lying ? this.h : this.w, lane = wide / 12;
    const { size, small, top, head } = this.sizes(lane, lying);
    const strip = Math.max(3, lane * 0.13), across = (k, cents) => (k + 0.5 + cents / 100) * lane;
    const lanes = this.keeper.lanes(this.stage.heard);

    const roll = this.roll, px = SPEED * d;
    if (roll.fit(Math.max(1, Math.round((long - head + 8) * d)), Math.round(wide * d), lying, S.palette)) { this.tints = null; this.painted = 0; }
    for (this.painted = Math.max(1, this.painted); this.painted < this.looks.length; this.painted++) {
      const a = this.looks[this.painted - 1], b = this.looks[this.painted], x0 = Math.floor(a.t * px), x1 = Math.floor(b.t * px);
      if (b.t >= this.stage.heard - (long - head) / SPEED - 0.2 && x1 > x0) this.paint(a, b, x0, x1);
    }

    if (this.looks.length > 1) {
      // One look behind, so that new pieces come in from outside the edge.
      const newest = Math.floor(this.looks[this.looks.length - 1].t * px), at = Math.round(head * d + Math.min(newest, (this.stage.heard - LOOK) * px) - newest);
      const clip = (from, to) => { ctx.beginPath(); if (lying) ctx.rect(head, wide - to, long - head, to - from); else ctx.rect(from, head, to - from, long - head); ctx.clip(); };
      const show = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); roll.show(ctx, newest, at, 1, roll.wide); ctx.setTransform(d, 0, 0, d, 0, 0); };
      ctx.save();
      clip(0, wide);
      show();
      // More contrast where it is pointed at: the picture laid over itself.
      if (this.pick >= 0) { const c = across(this.pick, 0); clip(c - strip, c + strip); ctx.globalCompositeOperation = 'overlay'; show(); }
      ctx.restore();
    }

    for (let k = 0; k < 12; k++) {
      const o = lanes[k], tuned = o && o.now && Math.abs(o.cents) < TUNED, mid = across(k, 0);
      this.band(ctx, head, long, mid - strip, mid + strip, tuned ? this.green : this.stage.ink, k === this.pick ? 3 : tuned ? 2.4 : o && o.now ? 1.6 : 0.8, lying, k === this.pick);
    }
    for (let k = 0; k < 12; k++) {
      const o = lanes[k], c = across(k, 0), fade = !o ? 0 : o.now ? 1 : Math.max(0, 0.6 * (1 - o.age / 3)), on = o && o.now;
      const letter = KB.note(S.a4 * Math.pow(2, (k - 9) / 12), S.a4).letter, weight = on ? 700 : 500;
      ctx.font = this.stage.face(weight, size);
      const w = ctx.measureText(letter).width, x = lying ? SIDE : c - w / 2 - (o && fade > 0 ? size * 0.18 : 0), y = lying ? wide - c : top + size * 0.5;
      this.text(letter, x, y, size, weight, on ? this.stage.dress ? '' : this.ink(1) : this.ink(0.42 + 0.3 * fade), 'left', on);
      if (!o || fade <= 0) continue;
      ctx.globalAlpha = fade;
      this.text(String(o.octave), x + w + 1, y + size * 0.28, size * 0.66, 500, this.ink(0.75));
      if (lying) this.value(o.cents, head - 12 - small * 0.62, y, small, this.shade(o.cents, 1));
      else this.value(o.cents, c + 3, top + size + small * 0.5 + 4, small, this.shade(o.cents, 1));
      // Where it is now, at the start of its line.
      const at = across(k, o.cents), dot = Math.max(2, Math.min(4.5, lane * 0.12));
      ctx.fillStyle = this.shade(o.cents, 1);
      ctx.beginPath(); if (lying) ctx.arc(head - 3, wide - at, dot, 0, 7); else ctx.arc(at, head - 3, dot, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!this.looks.length) this.text(t('Play or sing a note'), this.w / 2, this.h / 2, 14, 500, this.ink(0.6), 'center');
  }
}
