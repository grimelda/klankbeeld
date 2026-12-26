/*
 * What busy music is made of: the notes that last, down to the drone and the bass, the
 * chord they form together, and the tempo.
 *
 * The tracker in dsp.js follows each peak by itself and is quick. In a full mix hardly
 * any peak stands alone, so this looks longer (two thirds of a second in the bass) and
 * asks what stays at one pitch through the knocks. It runs beside the analysis.
 */
'use strict';
(function (root) {
  const KB = root.KB;
  const STEP = 0.1;                 // seconds between two looks
  const LONG = 8192, SHORT = 4096;  // samples of a look, at about 12 kHz
  const SPLIT = 300;                // Hz: below it the long look counts, above it the short one
  const LOW = 28, HIGH = 108;       // the notes that are looked at, E1 to C8
  const NOTES = HIGH - LOW + 1;
  const AROUND = 3;                 // looks before and after that must agree
  const CLEAR = 14;                 // dB by which a note has to stand out to begin
  const TOP = 72;                   // C5: from here up overtones are named too
  const FULL = 22;                  // dB: clearer than this does not count for more

  const middle = function (v) { const a = Array.from(v).sort(function (x, y) { return x - y; }); return a[a.length >> 1]; };

  /* ---------- Notes ---------- */

  // How clearly each note stands out of its surroundings, in dB, look after look.
  class Listener {
    constructor(rate) {
      this.halvers = [];
      while (rate > 17000) { rate /= 2; this.halvers.push(new KB.Halver()); }
      this.rate = rate;
      this.x = new Float32Array(LONG * 2);
      this.len = LONG;              // starts from silence
      this.heard = 0;               // samples, at the reduced rate
      this.a = new Float32Array(8192); this.b = new Float32Array(8192);
      this.looks = [[LONG, 0, SPLIT], [SHORT, SPLIT, 4400]].map(function (l) {
        const w = new Float64Array(l[0]);
        for (let i = 0; i < l[0]; i++) w[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / l[0]);
        const df = rate / l[0], lo = Math.max(3, Math.floor(Math.max(l[1], 26) / df)), hi = Math.min(l[0] / 2 - 3, Math.ceil(l[2] / df));
        return { n: l[0], window: w, df: df, lo: lo, hi: hi, from: l[1], to: l[2], fft: new KB.RealFFT(l[0]), power: new Float64Array(l[0] / 2 + 1), db: new Float64Array(l[0] / 2 + 1), scale: 16 / l[0] / l[0] };
      });
    }

    // Takes in up to 8192 samples.
    push(samples) {
      let x = samples, n = samples.length;
      this.halvers.forEach(function (h, i) { const out = i % 2 ? this.b : this.a; n = h.process(x, 0, n, out); x = out; }, this);
      if (this.len + n > this.x.length) { this.x.copyWithin(0, this.len - LONG, this.len); this.len = LONG; }
      for (let i = 0; i < n; i++) this.x[this.len + i] = x[i];
      this.len += n; this.heard += n;
    }

    // [{ f, db, clear }] in the look that ends now; both are centred on the same moment.
    peaks() {
      const all = [], end = this.len;
      this.looks.forEach(function (L) {
        const db = L.db, lo = Math.max(2, L.lo - 40), hi = Math.min(L.n / 2 - 2, L.hi + 40);
        L.fft.power(this.x, end - LONG / 2 - L.n / 2, L.window, L.power);
        for (let k = lo; k <= hi; k++) db[k] = 10 * Math.log10(L.power[k] * L.scale + 1e-14);
        // The background: a local average in which loud peaks count for little.
        const sum = new Float64Array(hi - lo + 2);
        let floor = null;
        for (let pass = 0; pass < 3; pass++) {
          for (let k = lo; k <= hi; k++) sum[k - lo + 1] = sum[k - lo] + (floor ? Math.min(db[k], floor[k - lo] + 4) : db[k]);
          const next = new Float64Array(hi - lo + 1);
          for (let k = lo; k <= hi; k++) { const reach = Math.max(8, Math.min(40, k >> 2)), p = Math.max(lo, k - reach), q = Math.min(hi, k + reach); next[k - lo] = (sum[q - lo + 1] - sum[p - lo]) / (q - p + 1); }
          floor = next;
        }
        for (let k = L.lo; k <= L.hi; k++) {
          const y = db[k], a = db[k - 1], c = db[k + 1], clear = y - floor[k - lo];
          if (y < a || y <= c || y < -100 || clear < 5) continue;
          const off = 0.5 * (a - c) / (a - 2 * y + c), f = (k + off) * L.df;
          if (f >= L.from && f < L.to) all.push({ f: f, db: y, clear: clear });
        }
      }, this);
      return all;
    }
  }

  /* ---------- Overtones ---------- */

  const OWN = 0.27, HIGHER = 0.64;  // how much of a line must be played by itself to be a note; from C5 up most are overtones

  // Where the overtones of a note lie, in semitones above it, and how clear each one is
  // compared with the note itself. Strings, pianos and horns all come near enough.
  const AT = new Uint8Array(12), PART = new Float32Array(12);
  for (let n = 0; n < 12; n++) { AT[n] = Math.round(12 * Math.log2(n + 1)); PART[n] = Math.pow(0.75, n); }

  /*
   * What was played, given all that is heard: the smallest set of notes that, together with
   * their overtones, explains h. So a loud horn does not add a chord of its own overtones
   * (non-negative matrix factorisation, with the notes known beforehand).
   */
  function played(h) {
    const y = h.map(function (v) { return Math.min(1.2, v / FULL); }), a = new Float32Array(NOTES).fill(0.3), made = new Float32Array(NOTES);
    // How well a note with its overtones covers x.
    const cover = function (x, k) { let v = 0; for (let n = 0; n < 12 && k + AT[n] < NOTES; n++) v += PART[n] * x[k + AT[n]]; return v; };
    const want = y.map(function (_, k) { return cover(y, k); });
    for (let round = 0; round < 30; round++) {
      made.fill(0);
      for (let k = 0; k < NOTES; k++) for (let n = 0; n < 12 && k + AT[n] < NOTES; n++) made[k + AT[n]] += a[k] * PART[n];
      for (let k = 0; k < NOTES; k++) a[k] *= want[k] / (cover(made, k) + 1e-6);
    }
    return a;
  }

  /* ---------- Chords ---------- */

  // The tones of a chord above its root, and how much it takes to be believed: of two that
  // fit equally well the plain one is the better name.
  const LETTERS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const KINDS = [['', [0, 4, 7], 0], ['m', [0, 3, 7], 0], ['7', [0, 4, 7, 10], 0.03], ['m7', [0, 3, 7, 10], 0.03], ['maj7', [0, 4, 7, 11], 0.03], ['sus4', [0, 5, 7], 0.07], ['7sus4', [0, 5, 7, 10], 0.05], ['dim', [0, 3, 6], 0.05]];
  const STATES = 12 * KINDS.length, NONE = STATES;
  const WAIT = 5;                   // looks that decide afterwards which chord it was
  const CHANGE = 1;                 // how much better another chord must be, summed over the looks
  const UNDER = 0.1;                // what a root counts less that is not in the bass
  const PLAIN = 0.68, MUSIC = 0.65; // what a chord has to score to be one, and with a beat, when it is music for sure

  // Which chord sounds in each look. A change must pay off over a few looks, so a passing
  // note or a knock does not make a new chord (the method of Viterbi, with a short memory).
  class Chords {
    constructor() { this.sum = new Float64Array(STATES + 1).fill(-0.2, 0, NONE); this.back = []; }

    // c: how strong each of the twelve notes is, bass: the same for the lowest ones.
    // Returns the state WAIT looks ago.
    look(c, bass, beat) {
      let all = 0, top = 0, deep = 0, clearest = 0;
      const least = beat ? MUSIC : PLAIN;
      let plain = least;
      for (let p = 0; p < 12; p++) { all += c[p] * c[p]; top = Math.max(top, c[p]); deep = Math.max(deep, bass[p]); }
      all = Math.sqrt(all);
      const old = this.sum, sum = new Float64Array(STATES + 1), from = new Uint8Array(STATES + 1);
      let best = 0;
      for (let s = 1; s <= STATES; s++) if (old[s] > old[best]) best = s;
      for (let s = 0; s <= STATES; s++) {
        let score = plain;
        if (s < NONE) {
          const r = s % 12, K = KINDS[Math.floor(s / 12)], tones = K[1];
          let fit = 0, there = true;
          for (let i = 0; i < tones.length; i++) { const v = c[(r + tones[i]) % 12]; fit += v; if (v < 0.22 * top) there = false; }
          score = all > 0.3 && there ? fit / all / Math.sqrt(tones.length) - K[2] + 0.12 * bass[r] : 0.4;
          // The bass decides between chords that share their notes, not whether there is one.
          const off = UNDER * (deep - bass[r]);
          if (score > clearest) { clearest = score; plain = least - off; }
          score -= off;
        }
        const stay = old[s] - old[best], keep = stay > -CHANGE;
        sum[s] = score + (keep ? stay : -CHANGE);
        from[s] = keep ? s : best;
      }
      this.sum = sum;
      this.back.push(from);
      if (this.back.length > WAIT) this.back.shift();
      let s = 0;
      for (let i = 1; i <= STATES; i++) if (sum[i] > sum[s]) s = i;
      for (let i = this.back.length - 1; i > 0; i--) s = this.back[i][s];
      return s;
    }
  }

  /* ---------- Tempo ---------- */

  const TICK = 0.01;                // seconds
  const BACK = 8, LEAST = 4;        // seconds that are listened to, and at least needed
  const SLOW = 60, FAST = 200;      // beats per minute

  // The time between knocks: how well the onsets of the last seconds fit themselves when
  // they are shifted by one, two, three and four beats.
  class Tempo {
    constructor(rate) {
      this.each = Math.round(rate * TICK);
      this.low = 1 - Math.exp(-2 * Math.PI * 160 / rate);
      this.a = this.b = this.last = 0;
      this.sum = [0, 0, 0]; this.n = 0;
      this.before = []; this.rise = [];
      this.lag = 0; this.agree = 0;
    }

    // Three bands, bass, middle and treble; what counts is how fast each gets louder.
    push(x) {
      const E = this.sum;
      for (let i = 0; i < x.length; i++) {
        const v = x[i], d = v - this.last;
        this.last = v;
        this.a += (v - this.a) * this.low; this.b += (this.a - this.b) * this.low;
        const m = v - this.a;
        E[0] += this.b * this.b; E[1] += m * m; E[2] += d * d;
        if (++this.n < this.each) continue;
        const now = E.map(function (e) { return 10 * Math.log10(e / this.each + 1e-8); }, this), old = this.before[0] || now;
        let up = 0;
        for (let k = 0; k < 3; k++) { up += Math.min(12, Math.max(0, now[k] - old[k] - 1)); E[k] = 0; }
        this.before.push(now);
        if (this.before.length > 3) this.before.shift();
        this.rise.push(up);
        if (this.rise.length > BACK / TICK) this.rise.shift();
        this.n = 0;
      }
    }

    // Beats per minute, or 0 while nothing is regular enough.
    read() {
      const r = this.rise, n = r.length;
      if (n < LEAST / TICK) return 0;
      const mean = r.reduce(function (a, b) { return a + b; }, 0) / n, x = new Float64Array(n);
      // A little blurred, as nobody plays to the hundredth of a second.
      for (let i = 0; i < n; i++) x[i] = ((r[i - 2] || 0) + 2 * (r[i - 1] || 0) + 3 * r[i] + 2 * (r[i + 1] || 0) + (r[i + 2] || 0)) / 9 - mean;
      const most = Math.min(n - 100, Math.ceil(4 * 60 / SLOW / TICK)), fit = new Float64Array(most + 2);
      let all = 0;
      for (let i = 0; i < n; i++) all += x[i] * x[i];
      if (all / n < 0.02) return 0;
      for (let d = 1; d <= most + 1; d++) { let sum = 0; for (let i = d; i < n; i++) sum += x[i] * x[i - d]; fit[d] = sum / all * n / (n - d); }
      const at = function (d) { const i = Math.floor(d); return i > most ? 0 : fit[i] + (fit[i + 1] - fit[i]) * (d - i); };
      let best = 0, lag = 0;
      for (let d = 60 / FAST / TICK; d <= 60 / SLOW / TICK; d += 0.1) {
        let sum = 0, w = 0;
        for (let k = 1; k <= 4 && k * d <= most; k++) { sum += at(k * d); w++; }
        // Between half and double time, what people tap along to lies near 120.
        const v = sum / w * Math.exp(-0.5 * Math.pow(Math.log2(d * TICK * 2) / 0.9, 2));
        if (v > best) { best = v; lag = d; }
      }
      this.sure = best;
      // Rain and singing stay below 0.2, a drum lies far above. Once found it may waver.
      if (best < (this.agree >= 3 ? 0.25 : 0.4)) { this.agree = 0; return 0; }
      if (this.lag && Math.abs(lag / this.lag - 1) < 0.03) { this.agree++; this.lag += (lag - this.lag) * 0.3; } else { this.agree = 1; this.lag = lag; }
      return this.agree >= 3 ? 60 / (this.lag * TICK) : 0;
    }
  }

  /* ---------- Everything together ---------- */

  /*
   * push(samples, tell) calls tell(kind, ...) for what is found, with times in seconds
   * from the first sample:
   *   note: [id, f, db, from, to, whether it is an overtone] while it sounds, again and again
   *   chord: [from, name], once for each change; an empty name for none
   *   tempo: [at, beats per minute], when it changes; 0 for none
   */
  class Music {
    constructor(config) {
      this.rate = config.rate;
      this.step = Math.round(config.rate * STEP);
      this.wait = this.step;
      this.ears = new Listener(config.rate);
      this.a4 = 440;
      this.alone = -9;               // when a voice or an instrument was last heard by itself
      this.count = 0;
      this.past = [];                // looks: { v, f, db }
      this.off = [0, 0];             // where the tuning lies between two notes, as a direction
      this.sounding = new Map();
      this.nextId = 1;
      this.chords = new Chords();
      this.chord = NONE;
      this.tempo = new Tempo(config.rate); this.bpm = 0;
    }

    push(samples, tell) {
      for (let at = 0; at < samples.length;) {
        const n = Math.min(samples.length - at, this.wait, 8192);
        const part = samples.subarray(at, at + n);
        this.ears.push(part);
        this.tempo.push(part);
        at += n; this.wait -= n;
        if (!this.wait) { this.wait = this.step; this.look(tell); if (this.count % 5 === 0) this.beat(tell); }
      }
    }

    look(tell) {
      this.count++;
      if (this.ears.heard < LONG) return; // the look still holds silence from before the sound
      const now = this.count * this.step / this.rate - LONG / 2 / this.ears.rate, peaks = this.ears.peaks(), off = this.off;
      const L = { v: new Float32Array(NOTES), f: new Float32Array(NOTES), db: new Float32Array(NOTES).fill(-150) };
      let top = -200;
      peaks.forEach(function (p) { top = Math.max(top, p.db); });
      const tuning = Math.hypot(off[0], off[1]) > 0.3 ? Math.atan2(off[1], off[0]) / 2 / Math.PI : 0;
      peaks.forEach(function (p) {
        const m = 69 + 12 * Math.log2(p.f / this.a4);
        if (p.db < Math.max(-80, top - 42)) return;
        if (p.clear > 12) { const w = 0.01, a = 2 * Math.PI * m; off[0] += (Math.cos(a) - off[0]) * w; off[1] += (Math.sin(a) - off[1]) * w; }
        const k = Math.round(m - tuning) - LOW;
        if (k >= 0 && k < NOTES && p.clear > L.v[k]) { L.v[k] = p.clear; L.f[k] = p.f; L.db[k] = p.db; }
      }, this);
      this.past.push(L);
      if (this.past.length > 2 * AROUND + 1) this.past.shift();
      if (this.past.length < 2 * AROUND + 1) return;
      const t = now - AROUND * STEP, past = this.past, h = new Float32Array(NOTES);
      for (let k = 0; k < NOTES; k++) h[k] = middle(past.map(function (x) { return x.v[k]; }));
      const own = played(h);
      this.follow(t, h, own, past, tell);
      const c = new Float32Array(12), low = new Float32Array(12);
      for (let k = 0; k < NOTES; k++) {
        const m = k + LOW, v = Math.min(1, own[k]);
        c[m % 12] += v * (m < 48 ? 0.8 : m < 77 ? 1 : 0.4);
        if (m < 56) low[m % 12] = Math.max(low[m % 12], v * (m < 48 ? 1 : 0.7));
      }
      for (let p = 0; p < 12; p++) c[p] = Math.min(c[p], 1.6);
      this.chordAt(t, c, low, tell);
    }

    /*
     * A note sounds while it stands clear in most looks around it. h: how clearly, own: how
     * much of that was played, the rest are overtones. From C5 up the clearest overtone of
     * each stretch is followed too: it is what a line up there is.
     */
    follow(t, h, own, past, tell) {
      const now = past[AROUND], on = this.sounding, half = function (k) { return middle(past.map(function (x) { return x.v[k]; })); };
      const best = function (k) { for (let i = Math.max(0, k - 4); i <= Math.min(NOTES - 1, k + 4); i++) if (h[i] > h[k]) return false; return true; };
      for (let k = 0; k < NOTES; k++) {
        const s = on.get(k), db = middle(past.map(function (x) { return x.db[k]; })), peak = h[k] >= (h[k - 1] || 0) && h[k] >= (h[k + 1] || 0);
        const over = s ? s.over : own[k] < (k + LOW < TOP ? OWN : HIGHER);
        // Deep rumble is no note: that has overtones. Beside a voice that is alone its own pitch is enough.
        const starts = !s && peak && !(t < this.alone + 0.4) && (!over ? h[k] > CLEAR && (k + LOW > 40 || [12, 19, 24].some(function (o) { return half(k + o) > 9; })) : k + LOW >= TOP && h[k] > FULL && best(k));
        if ((s || starts) && h[k] > 6 && (over || own[k] > OWN / 3) && peak && db > -80) {
          const n = s || { id: this.nextId++, from: t, to: t, f: 0, looks: 0, db: db, over: over };
          if (now.f[k]) { n.looks++; n.f += (now.f[k] - n.f) / Math.min(n.looks, 12); }
          n.to = t; n.db += (db - n.db) * 0.3;
          on.set(k, n);
          if (n.looks > 3 && t - n.from > 0.45) tell('note', [n.id, n.f, n.db, n.from, n.to, n.over]);
        } else if (s && t - s.to > (s.to - s.from > 3 ? 1.5 : 0.35)) on.delete(k);
      }
    }

    beat(tell) {
      const v = this.tempo.read(), bpm = v ? Math.round(v) : 0;
      if (bpm === this.bpm || bpm && this.bpm && Math.abs(v - this.bpm) < 0.8) return;
      this.bpm = bpm;
      tell('tempo', [this.count * this.step / this.rate, bpm]);
    }

    chordAt(t, c, low, tell) {
      const s = this.chords.look(c, low, this.bpm > 0);
      if (s !== this.chord) { this.chord = s; tell('chord', [t - WAIT * STEP, s === NONE ? '' : LETTERS[s % 12] + KINDS[Math.floor(s / 12)][0]]); }
    }
  }
  KB.Music = Music;
})(typeof self !== 'undefined' ? self : globalThis);
