/*
 * The tuner: a panel at the far end of the waterfall, with two views. The dial shows one
 * note and how far it is off. The other has a line for each of the twelve notes, with
 * all octaves on top of each other, on which everything that sounds leaves its trace:
 * above the line is sharp, below it flat. Several notes can be tuned at once.
 */
import { t } from './i18n.js';
import { settings as S } from './settings.js';
import { colourAt, pitchColour, css } from './palettes.js';
import { formatHz } from './stage.js';
import { Chroma, findNotes, withVoice, NoteKeeper } from './chroma.js';

const KB = self.KB;
const FONT = '-apple-system, "SF Pro Text", Roboto, "Segoe UI", system-ui, sans-serif';
const TUNED = 3;                  // cents
const LOOK = 0.04;                // seconds between two looks at all notes
const SPEED = 54;                 // pixels that a second takes on the lines
const KEEP = 14;                  // seconds of traces, for when the panel is resized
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
    this.angle = 0; this.phase = 0; this.level = 0; this.good = 0;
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
    if (S.tunerView === 'notes') this.drawNotes(ctx, now, sound); else this.drawDial(ctx, now, dt);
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

  drawDial(ctx, now, dt) {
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
    const w = this.w, h = this.h, pad = 25;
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

    // Beads that run the way the pitch is off, faster the further, and rest when it is right.
    if (note && live && !calm.matches) this.phase += Math.max(-50, Math.min(50, this.shown)) * dt * 0.11;
    const gap = SWEEP / 9, q = r - long - r * 0.075, off = ((this.phase % 1) + 1) % 1, colour = note ? this.shade(tuned ? 0 : this.shown, 1) : this.ink(1);
    ctx.fillStyle = colour;
    for (let i = -10; i <= 10; i++) {
      const angle = (i + off) * gap, edge = 1 - Math.abs(angle) / (SWEEP * 1.02);
      if (edge <= 0) continue;
      const p = at(angle, q);
      ctx.globalAlpha = (note ? 0.62 * a : 0.16) * Math.min(1, edge * 2.4);
      ctx.beginPath(); ctx.arc(p[0], p[1], Math.max(1.6, r * 0.013), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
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
    this.text(formatHz(note.f, true), cx, y1 + line * 1.12, Math.max(11.5, line * 0.62), 500, this.ink(0.62), 'center');
    ctx.globalAlpha = 1;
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
    this.looks.push({ t: now, list: traces.reverse() });
    while (this.looks[0].t < now - KEEP) { this.looks.shift(); this.painted--; }
  }

  // Each lane has its own hue where the palette has hues.
  hue(lane, x) { const p = this.stage.palette; return p.byPitch ? pitchColour(p, 45 * Math.pow(2, lane * 0.66), 0.3 + 0.55 * x) : colourAt(p, 0.34 + 0.6 * x); }

  drawNotes(ctx, now, sound) {
    this.hear(sound);
    const w = this.w, h = this.h, d = this.d, row = h / 12, size = Math.max(10, Math.min(24, row * 0.62)), left = Math.round(size * 5.1 + 14);
    const y = (lane, c) => h - (lane + 0.5) * row - bend(c) * row * 0.5;
    const lanes = this.keeper.lanes(this.stage.t);

    // The traces are painted once and then moved along, like the waterfall.
    const roll = this.roll, rw = Math.max(1, Math.round((w - left) * d)), rh = Math.round(h * d), key = [rw, rh, S.palette].join('/'), px = SPEED * d;
    const c = roll.getContext('2d');
    if (key !== this.key) { this.key = key; roll.width = rw; roll.height = rh; this.painted = 0; }
    for (this.painted = Math.max(1, this.painted); this.painted < this.looks.length; this.painted++) {
      const a = this.looks[this.painted - 1], b = this.looks[this.painted], x0 = Math.floor(a.t * px), x1 = Math.floor(b.t * px), n = x1 - x0;
      if (b.t < this.stage.t - (w - left) / SPEED - 0.2 || n <= 0) continue;
      // The newest is at the left, so time runs backwards on the roll.
      const place = (x) => ((-x % rw) + rw) % rw;
      for (let x = x0 + 1; x <= x1; x++) c.clearRect(place(x), 0, 1, rh);
      b.list.forEach((p) => {
        // Joined to where the same partial was a moment ago.
        let was = null;
        a.list.forEach((q) => { if (q.lane === p.lane && Math.abs(q.cents - p.cents) < (was ? Math.abs(was.cents - p.cents) : 30)) was = q; });
        was = was || { cents: p.cents, x: 0 };
        c.fillStyle = css(this.hue(p.lane, p.x));
        const high = Math.max(1, row * d * 0.24 * p.x);
        for (let i = 1; i <= n; i++) {
          const u = i / n, x = was.x + (p.x - was.x) * u;
          c.globalAlpha = Math.min(1, x * 1.5);
          c.fillRect(place(x0 + i), y(p.lane, was.cents + (p.cents - was.cents) * u) * d - high / 2, 1, high);
        }
      });
      c.globalAlpha = 1;
    }

    for (let k = 0; k < 12; k++) {
      const o = lanes[k], tuned = o && o.now && Math.abs(o.cents) < TUNED;
      if (k % 2) { ctx.fillStyle = this.ink(0.025); ctx.fillRect(0, h - (k + 1) * row, w, row); }
      ctx.fillStyle = tuned ? `rgba(${this.green},0.95)` : this.ink(o && o.now ? 0.5 : 0.2);
      ctx.fillRect(left, Math.round(y(k, 0) * d) / d - (tuned ? 0.75 : 0.5), w - left, tuned ? 1.5 : 1);
    }
    if (this.looks.length > 1) {
      // One look behind, so that new pieces come in from outside the edge.
      const newest = Math.floor(this.looks[this.looks.length - 1].t * px), head = Math.min(newest, (this.stage.t - LOOK) * px), begin = ((-newest % rw) + rw) % rw, shift = head - newest;
      ctx.save();
      ctx.beginPath(); ctx.rect(left, 0, w - left, h); ctx.clip();
      ctx.setTransform(1, 0, 0, 1, left * d + Math.round(shift), 0);
      if (this.stage.palette.light) ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(roll, begin, 0, rw - begin, rh, 0, 0, rw - begin, rh);
      if (begin) ctx.drawImage(roll, 0, 0, begin, rh, rw - begin, 0, begin, rh);
      ctx.restore();
      ctx.setTransform(d, 0, 0, d, 0, 0);
    }

    for (let k = 0; k < 12; k++) {
      const o = lanes[k], mid = y(k, 0), fade = !o ? 0 : o.now ? 1 : Math.max(0, 0.6 * (1 - o.age / 3));
      const letter = KB.note(S.a4 * Math.pow(2, (k - 9) / 12), S.a4).letter;
      const wide = this.text(letter, 9, mid, size, o && o.now ? 700 : 500, o && o.now ? this.ink(1) : this.ink(0.42 + 0.3 * fade));
      if (!o || fade <= 0) continue;
      ctx.globalAlpha = fade;
      this.text(String(o.octave), 10 + wide, mid + size * 0.28, size * 0.66, 500, this.ink(0.75));
      this.text(whole(o.cents), left - 13, mid, size, 600, this.shade(o.cents, 1), 'right');
      // Where it is now, at the start of its line.
      ctx.fillStyle = this.shade(o.cents, 1);
      ctx.beginPath(); ctx.arc(left - 3, y(k, o.cents), Math.max(2, Math.min(4.5, row * 0.12)), 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!this.looks.length) this.text(t('Play or sing a note'), left + (w - left) / 2, h / 2, 14, 500, this.ink(0.6), 'center');
  }
}
