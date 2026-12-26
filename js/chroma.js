/*
 * Which notes sound together, and how far each is from its place, for the tuner that
 * shows all twelve. It listens in longer looks than the waterfall does (a third to two
 * thirds of a second), which reads each partial of a chord to within a cent or so.
 *
 * Nothing in here knows about the screen, so it runs in the tests as well.
 */
import './dsp.js';

const KB = self.KB;
const LONG = 8192, SHORT = 4096;  // samples in a look, at the reduced rate
const BORDER = 220;               // Hz: below it the long look counts
const LOWEST = 27, HIGHEST = 4400;
const OVERTONES = 12;
const TAPS = 12;                  // of the low-pass filter, for each step of the reduction

const FINE = 50;                  // steps in a semitone of the picture of all sound
export const FOLDED = 12 * FINE;
// Lower sound gets a longer look: [samples, from, to]. The long looks tell the strings of a
// chord apart, the short ones follow a voice that slides.
const FOLD = [
  [[8192, 65, 130], [4096, 130, 520], [2048, 520, HIGHEST]],
  [[2048, 65, 260], [1024, 260, HIGHEST]]
];

// Follows the sound at a reduced rate, and finds the partials in its last moment.
export class Chroma {
  constructor(rate) {
    this.rate = rate;
    this.step = Math.max(1, Math.round(rate / 11500));
    this.low = rate / this.step;
    const half = this.half = this.step * TAPS, taps = this.taps = new Float32Array(2 * half + 1);
    let sum = 0;
    for (let i = -half; i <= half; i++) {
      const x = Math.PI * i * 0.88 / this.step;
      sum += taps[i + half] = (i ? Math.sin(x) / x : 1) * (0.5 + 0.5 * Math.cos(Math.PI * i / (half + 1)));
    }
    for (let i = 0; i < taps.length; i++) taps[i] /= sum;
    this.folds = FOLD.map((set) => set.map((l) => {
      const n = l[0], w = new Float64Array(2 * n), slope = new Float64Array(2 * n);
      for (let i = 0; i < n; i++) { w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n); slope[i] = Math.PI / n * Math.sin(2 * Math.PI * i / n); }
      const part = () => ({ re: new Float64Array(n), im: new Float64Array(n) });
      // A tone gives its own level: the window sums to n / 2, and its peak spreads over 3 bins.
      return { n: n, from: l[1], to: l[2], w: w, slope: slope, fft: new KB.RealFFT(2 * n), x: new Float32Array(2 * n), out: new Float64Array(n + 1), a: part(), b: part(), df: this.low / (2 * n), scale: 16 / (n * n) / 3 };
    }));
    this.x = new Float32Array(LONG);
    this.done = -1;               // the newest reduced sample that is in x
    this.looks = [[LONG, LOWEST, BORDER], [SHORT, BORDER, HIGHEST]].map((l) => {
      const n = l[0], w = KB.makeWindow('blackman', n), padded = new Float64Array(2 * n);
      let total = 0;
      for (let i = 0; i < n; i++) total += w[i];
      padded.set(w);
      return { n: n, from: l[1], to: l[2], w: padded, scale: 4 / (total * total), fft: new KB.RealFFT(2 * n), x: new Float32Array(2 * n), out: new Float64Array(n + 1), df: this.low / (2 * n) };
    });
  }

  // read(from, count) gives samples at the full rate. to: the moment to look at, in samples.
  hear(read, to) {
    const last = Math.floor((to - this.half - 1) / this.step), x = this.x;
    if (last === this.done) return;
    const fresh = this.done >= 0 && last > this.done ? Math.min(LONG, last - this.done) : LONG;
    x.copyWithin(0, fresh);
    const from = (last - fresh + 1) * this.step - this.half, s = read(from, fresh * this.step + 2 * this.half), taps = this.taps;
    for (let i = 0; i < fresh; i++) {
      let v = 0;
      if (s) for (let k = 0, p = i * this.step; k < taps.length && p < s.length; k++, p++) v += taps[k] * s[p];
      x[LONG - fresh + i] = v;
    }
    this.done = last;
  }

  /*
   * Everything that sounds, noise as well, with all octaves laid over each other: a level
   * in dB for each step, from the low side of C to the high side of B. Nothing is picked
   * out or left out. The energy of each bin goes to the frequency at which its phase really
   * turns ("reassignment"), so a tone is as thin as it is steady and noise stays grain. The
   * long and the short looks are averaged in dB: what only one of them smears out falls away.
   */
  fold(a4) {
    const at = (i) => (i + FOLDED) % FOLDED, both = this.folds.map((set) => {
      const p = this.foldOne(set, a4), out = new Float32Array(FOLDED);
      for (let i = 0; i < FOLDED; i++) {
        // A tone lies between two steps or on one; a short look also misses steps.
        let v = p[i];
        for (let j = 1; j <= 3; j++) v = Math.max(v, Math.max(p[at(i - j)], p[at(i + j)]) * Math.pow(10, -0.2 * j * j));
        out[i] = 10 * Math.log10(v + 1e-13);
      }
      return out;
    });
    return both[0].map((db, i) => (db + both[1][i]) / 2);
  }

  foldOne(set, a4) {
    const out = new Float64Array(FOLDED);
    set.forEach((L) => {
      L.x.set(this.x.subarray(LONG - L.n));
      const a = complex(L, L.w, L.a), b = complex(L, L.slope, L.b), first = Math.floor(L.from / L.df) - 4, end = Math.min(L.n - 1, Math.ceil(L.to / L.df) + 4);
      for (let k = Math.max(2, first); k < end; k++) {
        const re = a.re[k], im = a.im[k], power = re * re + im * im;
        if (power < 1e-14) continue;
        const f = k * L.df - (b.im[k] * re - b.re[k] * im) / power * this.low / (2 * Math.PI);
        if (!(f >= L.from && f < L.to) || Math.abs(f - k * L.df) > 4 * L.df) continue;
        const at = (69.5 + 12 * Math.log2(f / a4)) * FINE - 0.5, i = Math.floor(at), u = at - i, p = power * L.scale;
        out[((i % FOLDED) + FOLDED) % FOLDED] += p * (1 - u);
        out[(((i + 1) % FOLDED) + FOLDED) % FOLDED] += p * u;
      }
    });
    return out;
  }

  // The partials that stand clear of their surroundings: [{ f, db, clear }], low to high.
  // clear: by how many dB.
  partials() {
    const all = [];
    this.looks.forEach((L) => {
      L.x.set(this.x.subarray(LONG - L.n));
      L.fft.power(L.x, 0, L.w, L.out);
      const db = L.out, REACH = 48, a = Math.max(3, Math.floor(L.from / L.df)), b = Math.min(L.n - 3, Math.ceil(L.to / L.df));
      const lo = Math.max(0, a - REACH), hi = Math.min(L.n, b + REACH), pre = new Float64Array(hi - lo + 2);
      for (let k = lo; k <= hi; k++) db[k] = 10 * Math.log10(db[k] * L.scale + 1e-15);
      let floor = null;
      // The background: a local average in which loud partials count for little.
      for (let pass = 0; pass < 3; pass++) {
        for (let k = lo; k <= hi; k++) pre[k - lo + 1] = pre[k - lo] + (floor ? Math.min(db[k], floor[k - lo] + 4) : db[k]);
        const next = new Float64Array(hi - lo + 1);
        for (let k = lo; k <= hi; k++) { const p = Math.max(lo, k - REACH), q = Math.min(hi, k + REACH); next[k - lo] = (pre[q - lo + 1] - pre[p - lo]) / (q - p + 1); }
        floor = next;
      }
      for (let k = a; k <= b; k++) {
        const y = db[k];
        if (y < db[k - 1] || y <= db[k + 1] || y < -92 || y < floor[k - lo] + 9) continue;
        let hidden = false; // a side lobe
        for (let j = Math.max(lo, k - 16); j <= Math.min(hi, k + 16) && !hidden; j++) hidden = db[j] > y + 50;
        if (hidden) continue;
        const off = 0.5 * (db[k - 1] - db[k + 1]) / (db[k - 1] - 2 * y + db[k + 1]), f = (k + off) * L.df;
        if (f >= L.from && f < L.to) all.push({ f: f, db: y - 0.25 * (db[k - 1] - db[k + 1]) * off, clear: y - floor[k - lo] });
      }
    });
    let top = -200;
    all.forEach((p) => { top = Math.max(top, p.db); });
    return all.filter((p) => p.db > top - 50).sort((p, q) => q.db - p.db).slice(0, 48).sort((p, q) => p.f - q.f);
  }
}

/*
 * Makes the notes in a fold() easier to see. What stands out from its surroundings does so
 * a little more, a thin line gets a few cents of body, and the place of each note that was
 * found (list, after findNotes) gets brighter. voice: the frequency that the waterfall
 * follows, or 0. slide: 0 to 1, whether that moves as a voice does; a string that is
 * plucked stays as it was measured. before: the last result, for its memory.
 */
const NOTE = 9, BACK = 15, AROUND = 24;
export function stress(db, list, voice, slide, a4, before) {
  const n = db.length, out = new Float32Array(n), lift = new Float32Array(n), down = new Float32Array(n), at = (i) => ((i % n) + n) % n;
  const mark = (to, f, by, wide) => {
    const mid = (69.5 + 12 * Math.log2(f / a4)) * FINE - 0.5, first = Math.round(mid);
    for (let i = first - 2 * wide; i <= first + 2 * wide; i++) to[at(i)] = Math.max(to[at(i)], by * Math.exp(-Math.pow((i - mid) / wide, 2)));
  };
  // The octaves of a note lie on its own line. Its other overtones fall on the lines of
  // other notes, so they step back.
  list.forEach((p) => { if (p.of >= 0) { if (p.n & (p.n - 1)) mark(down, p.f, BACK, 12); else mark(lift, p.f, NOTE, 9); } });
  if (voice && slide) { mark(lift, voice, (NOTE + 9) * slide, 12); [3, 5, 7, 9, 11].forEach((k) => mark(down, voice * k, BACK * slide, 16)); }
  if (before) for (let i = 0; i < n; i++) { lift[i] = Math.max(lift[i], before.lift[i] * 0.7); down[i] = Math.max(down[i], before.down[i] * 0.8); }
  let sum = 0;
  for (let i = -AROUND; i <= AROUND; i++) sum += db[at(i)];
  for (let i = 0; i < n; i++) {
    let top = db[i];
    for (let j = 1; j <= 3; j++) top = Math.max(top, Math.max(db[at(i - j)], db[at(i + j)]) - 1.5 * j * j);
    const clear = Math.max(0, Math.min(30, top - sum / (2 * AROUND + 1)));
    out[i] = top - 8 + 0.5 * clear + lift[i] - down[i] * Math.max(0, 1 - lift[i] / NOTE);
    sum += db[at(i + AROUND + 1)] - db[at(i - AROUND)];
  }
  if (voice && slide) {
    // A voice slides, which spreads its energy. Gathered at the pitch that it is followed at, it
    // is a line again, and all the rest steps back a little.
    let top = -200;
    for (let i = 0; i < n; i++) top = Math.max(top, out[i] -= 9 * slide * (1 - Math.min(1, lift[i] / NOTE)));
    const mid = (69.5 + 12 * Math.log2(voice / a4)) * FINE - 0.5, first = Math.round(mid);
    for (let i = first - 12; i <= first + 12; i++) out[at(i)] = Math.max(out[at(i)], top + 7 - 30 * (1 - slide) - 0.35 * (i - mid) * (i - mid));
  }
  return { db: out, lift: lift, down: down };
}

// The spectrum of L.x under a window, with its phase.
function complex(L, w, to) {
  L.fft.power(L.x, 0, w, L.out);
  const f = L.fft, h = f.h, re = f.re, im = f.im;
  for (let k = 1; k < h; k++) {
    const j = h - k, er = (re[k] + re[j]) / 2, ei = (im[k] - im[j]) / 2, or = (im[k] + im[j]) / 2, oi = (re[j] - re[k]) / 2, c = f.cos[k], s = f.sin[k];
    to.re[k] = er + or * c + oi * s;
    to.im[k] = ei + oi * c - or * s;
  }
  return to;
}

/*
 * Explains the partials by as few notes as possible. The note that explains most comes
 * first; its share is taken out, and the rest is looked at again. An overtone that is much
 * louder than its neighbours has a second note hiding in it, of which the excess stays.
 *
 * Gives [{ f, db }], and writes in each partial of `list` which note it belongs to (`of`,
 * or −1) and as which overtone (`n`).
 */
export function findNotes(list, most) {
  const left = list.map((p) => Math.pow(10, p.db / 20)), notes = [];
  list.forEach((p) => { p.of = -1; p.n = 0; });
  if (!list.length) return notes;
  const loudest = Math.max.apply(null, left);

  const match = (f0) => {
    const out = [];
    for (let n = 1, i = 0; n <= OVERTONES && f0 * n < HIGHEST * 1.03; n++) {
      // Strings stretch their overtones upward a little.
      const f = f0 * n, lo = f * Math.pow(2, -10 / 1200), hi = f * Math.pow(2, (10 + 2.5 * n) / 1200);
      while (i < list.length && list[i].f < lo) i++;
      let best = -1;
      for (let j = i; j < list.length && list[j].f <= hi; j++) if (best < 0 || left[j] > left[best]) best = j;
      out.push(best);
    }
    return out;
  };

  let first = 0;
  while (notes.length < (most || 6)) {
    let best = null;
    const attempt = (f0) => {
      if (f0 < LOWEST || f0 > 4300) return;
      const m = match(f0), has = (n) => m[n - 1] >= 0 && left[m[n - 1]] > loudest * 0.003;
      // Small microphones hardly hear the lowest partial of a low note. Without it the odd
      // ones have to be there, the seventh too: a major chord has all the others.
      if (!has(1) && !(f0 < 200 && has(2) && has(3) && has(5) && has(7))) return;
      // Rumble is no bass note: that has overtones.
      if (f0 < 65 && [2, 3, 4, 5, 6].filter(has).length < 3) return;
      let score = 0, seen = 0;
      m.forEach((i, k) => { if (i >= 0) { score += Math.sqrt(left[i]) * Math.pow(0.84, k); if (k < 4) seen++; } });
      score *= 0.7 + 0.3 * seen / Math.min(4, m.length);
      if (!best || score > best.score) best = { f0: f0, m: m, score: score };
    };
    list.forEach((p, i) => { if (p.clear > 17 && left[i] > loudest * 0.02) { attempt(p.f); attempt(p.f / 2); attempt(p.f / 3); } });
    if (!best) break;
    if (!first) first = best.score;
    const own = best.m.map((i) => (i < 0 ? 0 : left[i])), strong = Math.max.apply(null, own);
    if (best.score < first * 0.3 || strong < loudest * 0.05) break;
    // Its lowest partial tells where it is, unless that is hardly there.
    const base = own[0] > strong * 0.1 ? list[best.m[0]].f : best.f0;
    let sum = 0, all = 0, power = 0;
    own.forEach((a, k) => {
      if (!a) return;
      // An overtone that lies elsewhere may be that of another note.
      const f = list[best.m[k]].f / (k + 1);
      if (k < 4 && Math.abs(1200 * Math.log2(f / base)) < (base < 100 ? 8 : 4)) { const w = a * (k + 1); sum += w * f; all += w; }
      power += a * a;
    });
    const id = notes.length;
    notes.push({ f: all ? sum / all : base, db: 10 * Math.log10(power) });
    own.forEach((a, k) => {
      if (!a) return;
      const i = best.m[k], near = Math.max(own[k - 1] || 0, own[k + 1] || 0), part = k ? Math.min(a, 1.6 * near) : a;
      if (list[i].of < 0) { list[i].of = id; list[i].n = k + 1; }
      left[i] = a - part < 0.35 * a ? 0 : a - part;
    });
  }
  return notes;
}

/*
 * One voice that wavers falls apart in a long look. The tracker of the waterfall hears it
 * better: lead is the pitch it found. Where that and its overtones are nearly all there is,
 * it is the only note; otherwise it is added when it was missed.
 */
export function withVoice(notes, list, lead) {
  if (!lead) return notes;
  let own = 0, all = 0, top = -200;
  list.forEach((p) => {
    const w = Math.pow(10, p.db / 10), n = Math.max(1, Math.round(p.f / lead));
    all += w; top = Math.max(top, p.db);
    if (Math.abs(1200 * Math.log2(p.f / (n * lead))) < Math.max(25, 70 - 4 * n)) own += w;
  });
  const near = notes.find((o) => Math.abs(1200 * Math.log2(o.f / lead)) < 60);
  if (all && own > 0.95 * all) return [{ f: near ? near.f : lead, db: top, sure: true }];
  if (near) near.sure = true;
  return near ? notes : notes.concat({ f: lead, db: top - 6, sure: true });
}

/*
 * Follows the notes from look to look. A note counts when it is there for a moment, its
 * pitch glides, and after it stops it stays readable for a while.
 */
export class NoteKeeper {
  constructor() { this.all = new Map(); }

  // skip(f, db): what is no note, such as mains hum.
  update(t, notes, a4, skip) {
    notes.forEach((n) => {
      if (skip && skip(n.f, n.db)) return;
      let m = 69 + 12 * Math.log2(n.f / a4), key = Math.round(m);
      // On the border between two notes it stays with the one it was.
      [key - 1, key + 1].forEach((k) => { const o = this.all.get(k); if (o && t - o.t < 0.3 && Math.abs(m - k) < 0.56) key = k; });
      const cents = (m - key) * 100, o = this.all.get(key);
      if (!o || t - o.t > 0.3) { this.all.set(key, { midi: key, cents: cents, db: n.db, t: t, since: t, looks: 1, shown: o ? o.shown : false, old: o && o.shown ? o.cents : null }); return; }
      // A pitch that is on its way elsewhere is not a note yet.
      if (!o.shown && Math.abs(cents - o.cents) > (n.sure ? 20 : 8)) { o.looks = 0; o.since = t; }
      o.looks++;
      if (!o.shown && o.looks === 1) o.cents = cents;
      o.cents += (cents - o.cents) * Math.max(1 / o.looks, 1 - Math.exp(-(t - o.t) / 0.18));
      o.db += (n.db - o.db) * 0.3;
      o.t = t;
      if (o.looks >= 4 && t - o.since > (n.sure ? 0.14 : 0.22)) o.shown = true;
    });
    this.all.forEach((o, k) => { if (t - o.t > (o.shown ? 3 : 0.3) || t < o.t - 0.01) this.all.delete(k); });
  }

  // For each of the twelve, from C, the note to show there: { midi, cents, now, age } or null.
  lanes(t) {
    const out = new Array(12).fill(null);
    this.all.forEach((o) => {
      if (!o.shown) return;
      const k = ((o.midi % 12) + 12) % 12, now = t - o.t < 0.25, was = out[k];
      if (was && (was.now && !now || was.now === now && (now ? was.db > o.db : was.age < t - o.t))) return;
      out[k] = { midi: o.midi, octave: Math.floor(o.midi / 12) - 1, cents: o.cents, db: o.db, now: now, age: t - o.t };
    });
    return out;
  }
}
