/*
 * The tuner: a popup over the far end of the waterfall, with two views. The dial shows one
 * note and how far it is off, with a scope of the sound
 * itself behind it (see scope.js). The other is a waterfall of all sound with the octaves
 * on top of each other, and a line for each of the twelve notes: on the high side of it is
 * sharp, on the low side flat. The picture is what was measured; only the names and
 * the cents at the head explain it.
 */
import { t } from './i18n.js';
import { settings as S } from './settings.js';
import { colourAt, pitchColour, tone } from './palettes.js';
import { formatHz } from './stage.js';
import { Scope } from './scope.js';
import { Chroma, FOLDED, findNotes, withVoice, NoteKeeper } from './chroma.js';

const KB = self.KB;
const FONT = '-apple-system, "SF Pro Text", Roboto, "Segoe UI", system-ui, sans-serif';
const TUNED = 3;                  // cents
const LIFT = -3;                  // dB: octaves add up here, which this takes off again
const LOOK = 0.04;                // seconds between two looks at all notes
const THIN = 6;                   // cents: half the width of a voice
const BRIGHT = 0.74;               // the most light it gets, short of white
const SPEED = 54;                 // pixels that a second takes on the lines
const FLOW = 60;                  // pixels that a second takes behind the dial
const KEEP = 14;                  // seconds of traces, for when the panel is resized
const SWEEP = 52 * Math.PI / 180; // half of the dial
const calm = self.matchMedia ? self.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

const whole = (c) => { const r = Math.round(c); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r); };

export class Tuner {
  constructor(canvas, stage) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.stage = stage;
    this.roll = document.createElement('canvas');
    this.sharp = document.createElement('canvas'); // the same with more contrast, for the note that is pointed at
    this.pick = -1;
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
    this.halo = S.tunerView !== 'notes'; // the dial stands on the picture of the sound
    if (S.tunerView === 'notes') this.drawNotes(ctx, now, sound); else this.drawDial(ctx, now, dt, sound);
  }

  text(s, x, y, size, weight, colour, align) {
    const ctx = this.ctx;
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    if (this.halo) { ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = this.stage.halo; ctx.strokeText(s, x, y); }
    ctx.fillStyle = colour;
    ctx.fillText(s, x, y);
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
    ctx.fillStyle = ctx.strokeStyle = tuned ? `rgb(${this.green})` : this.ink(1); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.fill(); ctx.stroke();

    // The note, with the octave low beside it, and what to do.
    const size = Math.min(170, r * 0.4), y = cy - r * 0.43, main = tuned ? `rgb(${this.green})` : this.ink(0.95);
    // Each part has its own place, so nothing moves when another part gets wider.
    ctx.font = '600 ' + size + 'px ' + FONT;
    const edge = cx + ctx.measureText('G').width / 2 + size * 0.05;
    this.text(note.letter[0], cx, y, size, 600, main, 'center');
    if (note.letter[1]) this.text(note.letter[1], edge, y - size * 0.24, size * 0.5, 600, main);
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
    const lying = this.stage.side, w = lying ? this.h : this.w, h = lying ? this.w : this.h, N = 300, scope = this.scope || (this.scope = new Scope(N)), end = Math.round(this.stage.t * sound.rate);
    scope.part = Math.min(0.42, 300 / w);
    // Frozen, it rests; otherwise it shows what comes in.
    if (end !== this.heard) { this.heard = end; scope.update(dt, sound, end, note); }
    if (this.tint !== S.palette) { this.tint = S.palette; this.shades = new Map(); }
    // Each note in its own hue, as on the waterfall.
    const shadesOf = (midi) => {
      if (!this.shades.has(midi)) this.shades.set(midi, Array.from({ length: 64 }, (_, i) => { const p = this.stage.palette, x = i / 63 * 0.84; return p.byPitch ? pitchColour(p, midi === null ? 220 : S.a4 * Math.pow(2, (midi - 69) / 12), x) : colourAt(p, x); }));
      return this.shades.get(midi);
    };
    const high = Math.max(1, Math.round(h / 1.5)), strip = this.strip || (this.strip = document.createElement('canvas')), g = strip.getContext('2d');
    const iw = lying ? high : N, ih = lying ? N : high;
    if (strip.width !== iw || strip.height !== ih) { strip.width = iw; strip.height = ih; }
    const image = g.createImageData(iw, ih), px = image.data, rows = scope.rows;
    // The mist is thickest in the middle.
    const soft = Float32Array.from({ length: N }, (_, x) => Math.pow(Math.sin(Math.PI * (x + 0.5) / N), 2));
    for (let j = 0, i = rows.length - 1; j < high && i >= 0; j++) {
      const time = scope.time - j / high * h / FLOW;
      while (i >= 0 && rows[i].time > time) i--;
      const row = rows[Math.max(0, i)], next = rows[Math.min(rows.length - 1, i + 1)];
      if (i < 0) break;
      const u = next === row ? 0 : (time - row.time) / (next.time - row.time), mist = 0.2 * (row.mist + (next.mist - row.mist) * u), off = this.aside(row.cents + (Math.abs(next.cents - row.cents) < 12 ? next.cents - row.cents : 0) * u, r) / w * N, old = 1 - 0.65 * j / high, shades = shadesOf(row.midi);
      for (let x = 0; x < N; x++) {
        const at = x - off, k = Math.floor(at);
        const v = Math.max(0, k < 0 || k >= N - 1 ? 0 : row.y[k] + (row.y[k + 1] - row.y[k]) * (at - k)) + mist * soft[x], c = shades[Math.min(63, Math.round(63 * v))], o = 4 * (lying ? (N - 1 - x) * high + j : j * N + x);
        px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = v > 0 ? 255 * old * Math.min(1, v * 6) : 0;
      }
    }
    g.putImageData(image, 0, 0);
    ctx.drawImage(strip, 0, 0, this.w, this.h);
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
    const now = this.stage.t, last = this.looks.length ? this.looks[this.looks.length - 1].t : -1e9;
    if (now < last - 0.02 || now > last + 0.6) { this.looks = []; this.painted = 0; this.key = ''; this.keeper = new NoteKeeper(); }
    if (!sound || this.looks.length && now < last + LOOK) return;
    if (!this.chroma || this.chroma.rate !== sound.rate) this.chroma = new Chroma(sound.rate);
    this.chroma.hear(sound.read, Math.round(now * sound.rate));
    const list = this.chroma.partials(), lead = this.stage.tunerNote(false, true), hum = (f, db) => this.stage.isHum(f, db) && db < -60;
    this.keeper.update(now, withVoice(findNotes(list), list, lead && lead.f), S.a4, hum);
    const all = this.chroma.fold(S.a4);
    // Two readings of the pitch in each look, in semitones, when one voice sounds alone. It
    // comes up over a tenth of a second, so that a stray reading does not show.
    const was = this.looks.length ? this.looks[this.looks.length - 1].voice : { to: null, on: 0 };
    let before = was.to;
    const [half, to] = [LOOK / 2, 0].map((ago) => { const f = this.chroma.voice(ago); const m = f && !hum(f, -61) ? 69 + 12 * Math.log2(f / S.a4) : null; return before = m === null || before === null || Math.abs(m - before) > 1 ? m : before + (m - before) * 0.45; });
    const voice = { half: half, to: to, on: to === null ? 0 : Math.min(1, was.on + 0.34), db: to === null ? -127 : this.gather(all, to) };
    this.looks.push({ t: now, sound: all, clear: this.contrast(all), voice: voice });
    while (this.looks[0].t < now - KEEP) { this.looks.shift(); this.painted--; }
  }

  // More contrast around the background of each lane, as under the cursor of the waterfall.
  contrast(all) {
    const step = FOLDED / 12, out = new Float32Array(FOLDED), calm = this.calm = this.looks.length && this.calm || [];
    for (let k = 0; k < 12; k++) {
      let sum = 0;
      for (let i = k * step; i < (k + 1) * step; i++) sum += Math.max(-110, all[i]);
      calm[k] = calm[k] === undefined ? sum / step : calm[k] + (sum / step - calm[k]) * 0.2;
      for (let i = k * step; i < (k + 1) * step; i++) { const v = Math.max(-127, all[i]), off = v - calm[k]; out[i] = v + Math.min(14, (off > 0 ? -v : v + 127) / 2) * Math.tanh(off / 8); }
    }
    return out;
  }

  // The level of a voice, whose energy lies spread around its pitch while that moves.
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

  // The sound between two looks, as columns of the roll from x0 + 1 to x1, in the colours
  // and with the contrast of the waterfall.
  paint(g, from, till, x0, x1, place, rc, lying, voice, next) {
    if (!this.tints) {
      this.tints = new Uint8ClampedArray(48 * 128 * 3);
      for (let k = 0; k < 48; k++) for (let i = 0; i < 128; i++) this.tints.set(this.hue((k + 0.5) / 4 - 0.5, i / 127), (k * 128 + i) * 3);
    }
    const look = this.stage.look(), light = (all) => all.map((db) => tone(Math.max(-127, Math.min(0, db + LIFT)), look)), p = light(from), q = light(till), tints = this.tints;
    const image = lying ? g.createImageData(1, rc) : g.createImageData(rc, 1), px = image.data, wide = FOLDED / rc;
    // A pixel shows the loudest step in it, or lies between two steps.
    const at = (v, i) => {
      const s = (i + 0.5) * wide - 0.5;
      if (wide <= 1) { const k = Math.max(0, Math.min(FOLDED - 2, Math.floor(s))), u = Math.max(0, Math.min(1, s - k)); return v[k] + (v[k + 1] - v[k]) * u; }
      let top = 0;
      for (let k = Math.max(0, Math.floor(i * wide)); k < Math.min(FOLDED, Math.ceil((i + 1) * wide)); k++) top = Math.max(top, v[k]);
      return top;
    };
    const old = new Float32Array(rc), fresh = new Float32Array(rc);
    for (let i = 0; i < rc; i++) { old[i] = at(p, i); fresh[i] = at(q, i); }
    // A voice lights up a little where its pitch is, in the colours of the picture and with
    // its grain. Where it slides its light is spread out, so what rests
    // shows best. The rest of the sound steps back a little meanwhile.
    const track = (u) => { const k = u < 0.5 ? [voice.to, next.half] : [next.half, next.to], v = 2 * u - (u < 0.5 ? 0 : 1); return k[0] === null || k[1] === null || Math.abs(k[0] - k[1]) > 1 ? null : k[0] + (k[1] - k[0]) * v; };
    const thin = Math.max(THIN * rc / 1200, 0.6 * this.d), glint = new Float32Array(rc);
    for (let x = x0 + 1; x <= x1; x++) {
      const u = (x - x0) / (x1 - x0), m0 = track((x - 1 - x0) / (x1 - x0)), m1 = track(u - 1e-6), on = voice.on + (next.on - voice.on) * u;
      glint.fill(0);
      if (m0 !== null && m1 !== null && on > 0) {
        const c0 = (Math.min(m0, m1) + 0.5) * rc / 12, c1 = (Math.max(m0, m1) + 0.5) * rc / 12, top = on / (1 + (c1 - c0) / (4 * thin)) * Math.min(BRIGHT, 0.22 + tone(Math.max(-127, Math.min(0, voice.db + (next.db - voice.db) * u + LIFT)), look));
        for (let i = Math.floor(c0 - 6 * thin); i <= c1 + 6 * thin; i++) { const off = Math.max(0, c0 - i - 0.5, i + 0.5 - c1) / thin; glint[((i % rc) + rc) % rc] = top * (0.6 * Math.exp(-off * off) + 0.4 * Math.exp(-off * off / 9)); }
      }
      for (let i = 0; i < rc; i++) {
        const raw = (old[i] + (fresh[i] - old[i]) * u) * (1 - 0.22 * on), v = Math.max(raw, raw * 0.25 + glint[i] * (0.72 + 0.6 * raw)), c = 3 * (Math.floor(i / rc * 48) * 128 + Math.round(Math.min(1, v) * 127)), o = 4 * (lying ? rc - 1 - i : i);
        px[o] = tints[c]; px[o + 1] = tints[c + 1]; px[o + 2] = tints[c + 2]; px[o + 3] = 255;
      }
      g.putImageData(image, lying ? place(x) : 0, lying ? 0 : place(x));
    }
  }

  // Of the names and cents, and of the head that holds them. top: room for the small cross.
  sizes(lane, lying) {
    const size = Math.max(10, Math.min(24, lane * (lying ? 0.62 : 0.42))), small = Math.min(size, lying ? 15 : 13), top = lane > 60 ? 7 : 15;
    return { size: size, small: small, top: top, head: Math.round(lying ? size * 1.95 + small * 2.1 + 20 : top + size + small + 13) };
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
    const lanes = this.keeper.lanes(this.stage.t);

    // The sound is painted once and then moved along, like the waterfall.
    const roll = this.roll, rl = Math.max(1, Math.round((long - head + 8) * d)), rc = Math.round(wide * d), key = [rl, rc, lying, S.palette].join('/'), px = SPEED * d;
    const g = roll.getContext('2d');
    if (key !== this.key) { this.key = key; this.tints = null; [roll, this.sharp].forEach((c) => { c.width = lying ? rl : rc; c.height = lying ? rc : rl; }); this.painted = 0; }
    // The newest comes first, so time runs backwards on the roll.
    const place = (x) => ((-x % rl) + rl) % rl;
    for (this.painted = Math.max(1, this.painted); this.painted < this.looks.length; this.painted++) {
      const a = this.looks[this.painted - 1], b = this.looks[this.painted], x0 = Math.floor(a.t * px), x1 = Math.floor(b.t * px), n = x1 - x0;
      if (b.t < this.stage.t - (long - head) / SPEED - 0.2 || n <= 0) continue;
      this.paint(g, a.sound, b.sound, x0, x1, place, rc, lying, a.voice, b.voice);
      this.paint(this.sharp.getContext('2d'), a.clear, b.clear, x0, x1, place, rc, lying, a.voice, b.voice);
    }

    if (this.looks.length > 1) {
      // One look behind, so that new pieces come in from outside the edge.
      const newest = Math.floor(this.looks[this.looks.length - 1].t * px), begin = place(newest), shift = Math.round(Math.min(newest, (this.stage.t - LOOK) * px) - newest);
      ctx.save();
      ctx.beginPath(); if (lying) ctx.rect(head, 0, long - head, wide); else ctx.rect(0, head, wide, long - head); ctx.clip();
      ctx.setTransform(1, 0, 0, 1, lying ? head * d + shift : 0, lying ? 0 : head * d + shift);
      const part = (from, n, to, image) => { if (n < 1) return; if (lying) ctx.drawImage(image, from, 0, n, rc, to, 0, n, rc); else ctx.drawImage(image, 0, from, rc, n, 0, to, rc, n); };
      const show = (image) => { part(begin, rl - begin, 0, image); part(0, begin, rl - begin, image); };
      show(roll);
      if (this.pick >= 0) {
        const c = across(this.pick, 0) * d, half = strip * d;
        ctx.beginPath(); if (lying) ctx.rect(-shift, rc - c - half, rl, 2 * half); else ctx.rect(c - half, -shift, 2 * half, rl); ctx.clip();
        show(this.sharp);
      }
      ctx.restore();
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }

    for (let k = 0; k < 12; k++) {
      const o = lanes[k], tuned = o && o.now && Math.abs(o.cents) < TUNED, mid = across(k, 0);
      this.band(ctx, head, long, mid - strip, mid + strip, tuned ? this.green : this.stage.ink, k === this.pick ? 3 : tuned ? 2.4 : o && o.now ? 1.6 : 0.8, lying, k === this.pick);
    }
    for (let k = 0; k < 12; k++) {
      const o = lanes[k], c = across(k, 0), fade = !o ? 0 : o.now ? 1 : Math.max(0, 0.6 * (1 - o.age / 3)), on = o && o.now;
      const letter = KB.note(S.a4 * Math.pow(2, (k - 9) / 12), S.a4).letter, weight = on ? 700 : 500;
      ctx.font = weight + ' ' + size + 'px ' + FONT;
      const w = ctx.measureText(letter).width, x = lying ? 9 : c - w / 2 - (o && fade > 0 ? size * 0.18 : 0), y = lying ? wide - c : top + size * 0.5;
      this.text(letter, x, y, size, weight, on ? this.ink(1) : this.ink(0.42 + 0.3 * fade));
      if (!o || fade <= 0) continue;
      ctx.globalAlpha = fade;
      this.text(String(o.octave), x + w + 1, y + size * 0.28, size * 0.66, 500, this.ink(0.75));
      if (lying) this.value(o.cents, head - 11 - small * 0.62, y, small, this.shade(o.cents, 1));
      else this.value(o.cents, c + 3, top + size + small * 0.5 + 3, small, this.shade(o.cents, 1));
      // Where it is now, at the start of its line.
      const at = across(k, o.cents), dot = Math.max(2, Math.min(4.5, lane * 0.12));
      ctx.fillStyle = this.shade(o.cents, 1);
      ctx.beginPath(); if (lying) ctx.arc(head - 3, wide - at, dot, 0, 7); else ctx.arc(at, head - 3, dot, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!this.looks.length) this.text(t('Play or sing a note'), this.w / 2, this.h / 2, 14, 500, this.ink(0.6), 'center');
  }
}
