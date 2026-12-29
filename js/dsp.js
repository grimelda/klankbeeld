/*
 * Klankbeeld signal analysis.
 *
 * Nothing in here knows about the screen, the microphone or the browser, so the
 * same file runs in a Web Worker, in the page, in Node tests and later inside
 * the phone apps. It is a classic script (not a module) because older Safari
 * versions cannot start module workers.
 */
(function (root) {
  'use strict';

  const KB = {};

  /* ---------- Levels are stored as one byte per bin, in half-dB steps ---------- */

  KB.DB_MIN = -127.5;
  KB.toByte = function (db) {
    const v = Math.round((db - KB.DB_MIN) * 2);
    return v < 0 ? 0 : v > 255 ? 255 : v;
  };
  KB.toDb = function (byte) { return byte / 2 + KB.DB_MIN; };

  /* ---------- Window functions ---------- */

  // Cosine-sum coefficients, and the level of the highest side lobe in dB.
  const WINDOWS = {
    'blackman-harris': { cos: [0.35875, 0.48829, 0.14128, 0.01168], sidelobe: 92 },
    'hann': { cos: [0.5, 0.5], sidelobe: 31 },
    'hamming': { cos: [0.54, 0.46], sidelobe: 41 },
    'blackman': { cos: [0.42, 0.5, 0.08], sidelobe: 58 },
    'flat-top': { cos: [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368], sidelobe: 90 },
    'rectangular': { cos: [1], sidelobe: 13 }
  };
  KB.WINDOWS = WINDOWS;

  KB.makeWindow = function (name, n) {
    const c = WINDOWS[name].cos;
    const w = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (let k = 0; k < c.length; k++) v += (k % 2 ? -1 : 1) * c[k] * Math.cos(2 * Math.PI * k * i / n);
      w[i] = v;
    }
    return w;
  };

  // Equivalent noise bandwidth, in bins.
  KB.noiseBandwidth = function (name) {
    const c = WINDOWS[name].cos;
    let s = 0;
    for (let k = 1; k < c.length; k++) s += c[k] * c[k] / 2;
    return (c[0] * c[0] + s) / (c[0] * c[0]);
  };

  /*
   * A parabola through three bins almost finds the true peak. How far it is off
   * depends only on the window, so measure that once and undo it afterwards.
   */
  function makePeakCorrection(name) {
    const M = 256, STEPS = 64;
    const w = KB.makeWindow(name, M);
    const response = function (x) {
      let re = 0;
      for (let i = 0; i < M; i++) re += w[i] * Math.cos(2 * Math.PI * x * (i - M / 2) / M);
      return Math.log10(Math.max(1e-9, Math.abs(re))) * 20;
    };
    const top = response(0);
    const est = new Float64Array(STEPS + 1), loss = new Float64Array(STEPS + 1);
    for (let s = 0; s <= STEPS; s++) {
      const d = 0.5 * s / STEPS;
      const a = response(1 + d), b = response(d), c = response(1 - d);
      est[s] = 0.5 * (a - c) / (a - 2 * b + c);
      loss[s] = top - b;
    }
    return function (estimate) {
      const e = Math.min(Math.abs(estimate), est[STEPS]);
      let lo = 0, hi = STEPS;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (est[m] <= e) lo = m; else hi = m; }
      const span = est[hi] - est[lo];
      const t = span > 0 ? Math.min(1, Math.max(0, (e - est[lo]) / span)) : 0;
      return {
        offset: (estimate < 0 ? -1 : 1) * 0.5 * (lo + t) / STEPS,
        gain: loss[lo] + (loss[hi] - loss[lo]) * t
      };
    };
  }

  /* ---------- FFT ---------- */

  // Spectrum of n real samples, computed with a complex FFT of n/2 points.
  class RealFFT {
    constructor(n) {
      this.n = n;
      const h = this.h = n >> 1;
      this.re = new Float64Array(h);
      this.im = new Float64Array(h);
      this.cos = new Float64Array(h);
      this.sin = new Float64Array(h);
      for (let i = 0; i < h; i++) {
        this.cos[i] = Math.cos(2 * Math.PI * i / n);
        this.sin[i] = Math.sin(2 * Math.PI * i / n);
      }
      this.rev = new Uint32Array(h);
      const bits = Math.round(Math.log2(h));
      for (let i = 0; i < h; i++) {
        let r = 0;
        for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b);
        this.rev[i] = r;
      }
    }

    // Reads n samples of x from `at`, multiplied by window w when there is one.
    run(x, at, w) {
      const h = this.h, re = this.re, im = this.im, rev = this.rev, cos = this.cos, sin = this.sin;
      for (let i = 0; i < h; i++) {
        const j = 2 * rev[i];
        re[i] = w ? x[at + j] * w[j] : x[at + j];
        im[i] = w ? x[at + j + 1] * w[j + 1] : x[at + j + 1];
      }
      // The first round only adds and subtracts.
      for (let i = 0; i < h; i += 2) {
        const tr = re[i + 1], ti = im[i + 1];
        re[i + 1] = re[i] - tr; im[i + 1] = im[i] - ti;
        re[i] += tr; im[i] += ti;
      }
      for (let size = 4; size <= h; size <<= 1) {
        const half = size >> 1, step = this.n / size;
        for (let k = 0; k < half; k++) {
          const c = cos[k * step], s = sin[k * step];
          for (let i = k; i < h; i += size) {
            const j = i + half;
            const tr = re[j] * c + im[j] * s, ti = im[j] * c - re[j] * s;
            re[j] = re[i] - tr; im[j] = im[i] - ti;
            re[i] += tr; im[i] += ti;
          }
        }
      }
    }

    // Writes n/2 + 1 powers.
    power(x, at, w, out) {
      this.run(x, at, w);
      const h = this.h, re = this.re, im = this.im, cos = this.cos, sin = this.sin, a = re[0] + im[0], b = re[0] - im[0];
      out[0] = a * a; out[h] = b * b;
      for (let k = 1; k < h; k++) {
        const j = h - k;
        const er = (re[k] + re[j]) / 2, ei = (im[k] - im[j]) / 2;
        const or = (im[k] + im[j]) / 2, oi = (re[j] - re[k]) / 2;
        const c = cos[k], s = sin[k];
        const xr = er + or * c + oi * s, xi = ei + oi * c - or * s;
        out[k] = xr * xr + xi * xi;
      }
    }

    // Writes n/2 complex values, with their phase.
    complex(x, at, w, toRe, toIm) {
      this.run(x, at, w);
      const h = this.h, re = this.re, im = this.im;
      toRe[0] = re[0] + im[0]; toIm[0] = 0;
      for (let k = 1; k < h; k++) {
        const j = h - k, er = (re[k] + re[j]) / 2, ei = (im[k] - im[j]) / 2, or = (im[k] + im[j]) / 2, oi = (re[j] - re[k]) / 2, c = this.cos[k], s = this.sin[k];
        toRe[k] = er + or * c + oi * s;
        toIm[k] = ei + oi * c - or * s;
      }
    }
  }
  KB.RealFFT = RealFFT;

  /* ---------- Halving the sampling rate ---------- */

  // Half-band low-pass, about 100 dB down in everything that would fold back into
  // the part of the next level that is kept.
  const HALF_BAND = (function () {
    const TAPS = 27, mid = 13, beta = 10;
    const bessel = function (x) {
      let sum = 1, term = 1;
      for (let k = 1; k < 30; k++) { term *= (x / (2 * k)) * (x / (2 * k)); sum += term; }
      return sum;
    };
    const side = [];
    let total = 0.5;
    for (let d = 1; d <= mid; d += 2) {
      const r = d / (mid + 1);
      const v = Math.sin(Math.PI * d / 2) / (Math.PI * d) * bessel(beta * Math.sqrt(1 - r * r)) / bessel(beta);
      side.push(v);
      total += 2 * v;
    }
    return { taps: TAPS, mid: mid, centre: 0.5 / total, side: side.map(function (v) { return v / total; }) };
  })();

  /*
   * While a microphone is switched, a browser can hand over a piece of memory that is no
   * sound at all, with values up to billions of times full scale. One such piece would
   * paint everything white for seconds. Real sound stays near 1, so a piece that goes far
   * beyond (12 dB), or holds something that is no number, becomes silence.
   */
  KB.dropGarbage = function (x) {
    for (let i = 0; i < x.length; i++) if (!(Math.abs(x[i]) <= 4)) return x.fill(0);
    return x;
  };

  class Halver {
    constructor() {
      this.size = 32;
      this.hist = new Float64Array(this.size * 2);
      this.pos = 0;
      this.odd = false;
    }
    process(input, from, to, out) {
      const H = this.hist, size = this.size, mid = HALF_BAND.mid, side = HALF_BAND.side, centre = HALF_BAND.centre;
      let n = 0;
      for (let i = from; i < to; i++) {
        H[this.pos] = H[this.pos + size] = input[i];
        this.pos = (this.pos + 1) % size;
        this.odd = !this.odd;
        if (this.odd) continue;
        const c = this.pos + size - 1 - mid;
        let v = H[c] * centre;
        for (let k = 0; k < side.length; k++) v += side[k] * (H[c - 2 * k - 1] + H[c + 2 * k + 1]);
        out[n++] = v;
      }
      return n;
    }
  }

  KB.Halver = Halver;

  /* ---------- Layout: which FFT bin sits where in a stored row ---------- */

  /*
   * Level 0 looks at the full sampling rate, every next level at half the rate of
   * the one before. Each level only contributes the octave it is good at; the
   * last one also covers everything below. Near the top of its octave a level
   * blends into the next one (`blend`, 0 to 1), so that no seams show: the next
   * level has bins twice as wide, which hold twice as much noise.
   */
  KB.makeLayout = function (rate, fftSize, decimations) {
    const levels = [];
    let bins = 0;
    for (let l = decimations; l >= 0; l--) {
      const k0 = l === decimations ? 0 : fftSize / 8 + 1;
      const k1 = l === 0 ? fftSize / 2 : fftSize / 4;
      levels.push({ level: l, df: rate / Math.pow(2, l) / fftSize, k0: k0, k1: k1, start: bins });
      bins += k1 - k0 + 1;
    }
    const freqs = new Float32Array(bins), blend = new Float32Array(bins);
    levels.forEach(function (L) {
      const from = L.k1 * 0.72;
      for (let k = L.k0; k <= L.k1; k++) {
        const o = L.start + k - L.k0, w = L.level && k > from ? (k - from) / (L.k1 - from) : 0;
        freqs[o] = k * L.df;
        blend[o] = w * w * (3 - 2 * w);
      }
    });
    return { key: [rate, fftSize, decimations].join('/'), rate: rate, bins: bins, levels: levels, freqs: freqs, blend: blend };
  };

  /* ---------- Analysis at several sampling rates ---------- */

  /*
   * config: rate, fftSize, decimations, window, hop (samples), lead (samples),
   *         peaks: { minDb, clarity, max, holdMs }, maxBlocks
   *
   * A long bass window is centred further back in time than a short treble one.
   * Live, each level shows its newest sound. For finished sound, `lead` lines all
   * windows up around the moment `lead` samples ago; see KB.leadFor.
   */
  class Analyzer {
    constructor(config) {
      const c = this.config = config;
      const N = this.N = c.fftSize;
      this.layout = KB.makeLayout(c.rate, N, c.decimations);
      this.fft = new RealFFT(N);
      this.window = KB.makeWindow(c.window, N);
      let sum = 0;
      for (let i = 0; i < N; i++) sum += this.window[i];
      this.scale = 4 / (sum * sum); // a full-scale sine reads 0 dB with every window
      this.correct = makePeakCorrection(c.window);
      this.sidelobe = WINDOWS[c.window].sidelobe - 4;
      // Notes move faster than hums, so they are read one or two levels quicker than
      // they are drawn: a long window would smear a singer's vibrato into two tones. The
      // looks overlap a little, so that a voice can waver across a border; there the
      // quicker one counts.
      const K = Math.min(42, N / 8), low = Math.round(K * 0.8);
      this.looks = this.layout.levels.map(function (L) { return { level: L.level, df: L.df, k0: L.level === c.decimations ? 0 : low, k1: L.level ? 2 * K : N / 2 }; });
      this.levels = [];
      for (let l = 0; l <= c.decimations; l++) {
        const hop = c.hop / Math.pow(2, l), step = Math.pow(2, l);
        // Half a window, plus the delay of the halving filters.
        const back = c.lead ? Math.max(0, Math.round((c.lead - HALF_BAND.mid * (step - 1)) / step - N / 2)) : 0;
        // How far back a level is read: for its own look, for the quick look that goes
        // with a longer one, and for the pitch.
        const reach = N + Math.ceil(hop) + Math.max(back, 2 * N) + 1024;
        this.levels.push({
          buf: new Float32Array(reach * 2 + N + 64),
          reach: reach,
          len: 0,
          hop: hop,
          back: back,
          // Never leave sound unanalysed between two rows.
          blocks: Math.min(c.maxBlocks || 64, Math.max(1, Math.ceil(hop / (N / 2)))),
          halver: l < c.decimations ? new Halver() : null,
          power: new Float64Array(N / 2 + 1),
          db: new Float64Array(N / 2 + 1)
        });
        this.levels[l].len = reach; // start from silence
      }
      // The quick look that goes with each long one; see sharper().
      for (let l = 1; l <= c.decimations; l++) {
        const m = Math.max(0, l - 2), k = Math.pow(2, l - m), L = this.levels[l];
        const centre = (L.back + N / 2) * Math.pow(2, l) + HALF_BAND.mid * (Math.pow(2, l) - Math.pow(2, m));
        L.quick = { level: m, ratio: k, back: Math.max(0, Math.round(centre / Math.pow(2, m) - N / 2)), power: new Float64Array(N / 2 + 1) };
      }
      this.voice = new Voice(c, this.levels);
      this.spread = KB.noiseBandwidth(c.window);
      this.block = new Float64Array(N / 2 + 1);
      this.scratch = new Float32Array(8192);
      this.scratch2 = new Float32Array(8192);
      this.untilRow = c.hop;
      this.rows = 0;
      this.dc = 0;
      this.dcRate = 1 - Math.exp(-2 * Math.PI * 1 / c.rate);
      this.prefix = new Float64Array(N + 2);
      this.floorDb = new Float64Array(N / 2 + 1);
      this.tracker = new Tracker(c, c.hop / c.rate);
    }

    // Calls onRow(bytes, peaks, marks) for each finished row. `bytes` is reused.
    process(samples, onRow) {
      let at = 0;
      while (at < samples.length) {
        const n = Math.min(samples.length - at, this.untilRow, this.scratch.length);
        const s = this.scratch;
        for (let i = 0; i < n; i++) {
          const x = samples[at + i];
          this.dc += (x - this.dc) * this.dcRate;
          s[i] = x - this.dc;
        }
        this.push(0, s, n);
        at += n;
        this.untilRow -= n;
        if (this.untilRow <= 0) {
          this.untilRow += this.config.hop;
          this.row(onRow);
        }
      }
    }

    push(l, data, n) {
      const L = this.levels[l];
      if (L.len + n > L.buf.length) {
        const keep = Math.min(L.len, L.reach);
        L.buf.copyWithin(0, L.len - keep, L.len);
        L.len = keep;
      }
      for (let i = 0; i < n; i++) L.buf[L.len + i] = data[i];
      L.len += n;
      if (!L.halver) return;
      const out = data === this.scratch ? this.scratch2 : this.scratch;
      // Halving in place is safe: a result is written after its inputs were read.
      const m = L.halver.process(data, 0, n, out);
      this.push(l + 1, out, m);
    }

    row(onRow) {
      const N = this.N, half = N / 2, layout = this.layout, bytes = this.bytes || (this.bytes = new Uint8Array(layout.bins));
      for (let l = 0; l < this.levels.length; l++) {
        const L = this.levels[l];
        for (let b = 0; b < L.blocks; b++) {
          const end = Math.floor(L.len - L.back - b * L.hop / L.blocks);
          const target = b ? this.block : L.power;
          this.fft.power(L.buf, Math.max(0, end - N), this.window, target);
          if (b) for (let k = 0; k <= half; k++) if (target[k] > L.power[k]) L.power[k] = target[k];
        }
        for (let k = 0; k <= half; k++) L.power[k] *= this.scale;
      }
      for (let l = 1; l < this.levels.length; l++) this.sharper(this.levels[l]);
      for (let i = 0; i < layout.levels.length; i++) {
        const span = layout.levels[i], P = this.levels[span.level].shown || this.levels[span.level].power, up = span.level ? this.levels[span.level - 1].shown || this.levels[span.level - 1].power : null;
        for (let k = span.k0, o = span.start; k <= span.k1; k++, o++) {
          const w = layout.blend[o], h = k >> 1;
          const p = w ? (1 - w) * P[k] + w * (k & 1 ? Math.sqrt(up[h] * up[h + 1]) : up[h]) : P[k];
          bytes[o] = p > 1e-13 ? KB.toByte(10 * Math.log10(p)) : 0;
        }
      }
      const t = ++this.rows * this.config.hop / this.config.rate;
      // All sound from 40 Hz up, on the same scale as one peak.
      let all = 1e-12;
      for (let P = this.levels[0].power, k = Math.max(1, Math.ceil(40 * N / this.config.rate)); k <= half; k++) all += P[k];
      const found = this.tracker.update(t, this.findPeaks(), this.voice.read(), 10 * Math.log10(all / this.spread));
      onRow(bytes, found.peaks, found.marks);
    }

    /*
     * A long look knows a low note's pitch exactly but smears it over time: a voice that
     * moves turns into a blur. A quick look at the same moment knows when, not where.
     * Something is only drawn as loud as both agree on, which leaves a thin line that
     * also bends where the note does.
     */
    sharper(L) {
      const q = L.quick, half = this.N / 2, P = L.power, S = q.power, U = this.levels[q.level];
      const out = L.shown || (L.shown = new Float64Array(half + 1)), step = q.ratio;
      this.fft.power(U.buf, Math.max(0, Math.floor(U.len - q.back) - this.N), this.window, S);
      // Only this part of a long look is drawn. The quick one has two or four times wider
      // bins, so between two of them there are only halves and quarters.
      for (let k = 0; k <= half / 2; k++) {
        const i = Math.floor(k / step), w = (k - i * step) / step, a = S[i], b = S[i + 1], mid = w ? Math.sqrt(a * b) : a;
        // The neighbours fill the short gaps that a quick look has in noise.
        const s = Math.max(1.3 * (w === 0.25 ? Math.sqrt(a * mid) : w === 0.75 ? Math.sqrt(mid * b) : mid), 0.6 * Math.max(a, b, S[i ? i - 1 : 0], S[i + 2])) * this.scale;
        out[k] = s < P[k] ? s : P[k];
      }
    }

    findPeaks() {
      const all = [], cfg = this.config.peaks, half = this.N / 2, REACH = 24;
      const spans = this.looks;
      for (let s = 0; s < spans.length; s++) {
        const span = spans[s], L = this.levels[span.level], db = L.db;
        const from = Math.max(0, span.k0 - REACH - 2), to = Math.min(half, span.k1 + REACH + 2);
        for (let k = from; k <= to; k++) db[k] = L.power[k] > 1e-15 ? 10 * Math.log10(L.power[k]) : -150;
        // The background: a local average in which loud peaks count for little.
        const floor = this.floorDb, pre = this.prefix;
        for (let pass = 0; pass < 3; pass++) {
          pre[from] = 0;
          for (let k = from; k <= to; k++) pre[k + 1] = pre[k] + (pass ? Math.min(db[k], floor[k] + 6) : db[k]);
          for (let k = from; k <= to; k++) {
            const lo = Math.max(from, k - REACH), hi = Math.min(to, k + REACH);
            // Last time, look left and right apart: the edge of a cliff is no peak.
            floor[k] = pass < 2 ? (pre[hi + 1] - pre[lo]) / (hi - lo + 1)
              : Math.max((pre[k + 1] - pre[lo]) / (k - lo + 1), (pre[hi + 1] - pre[k]) / (hi - k + 1));
          }
        }
        const first = Math.max(2, span.k0 - 1, Math.ceil(18 / span.df)), last = Math.min(half - 2, span.k1 + 1);
        for (let k = first; k <= last; k++) {
          const b = db[k];
          if (b < db[k - 1] || b <= db[k + 1] || b < cfg.minDb || b < floor[k] + cfg.clarity) continue;
          let hidden = false; // a side lobe of a louder neighbour is not a sound
          for (let j = Math.max(from, k - REACH); j <= Math.min(to, k + REACH); j++) {
            if (db[j] - b > this.sidelobe) { hidden = true; break; }
          }
          if (hidden) continue;
          const a = db[k - 1], c = db[k + 1], bend = a - 2 * b + c;
          const fix = this.correct(bend < 0 ? 0.5 * (a - c) / bend : 0);
          all.push({ f: (k + fix.offset) * span.df, db: b + fix.gain, df: span.df });
        }
      }
      all.sort(function (p, q) { return q.db - p.db; });
      const kept = [];
      for (let i = 0; i < all.length && kept.length < 48; i++) {
        const p = all[i];
        // Where two levels look at the same place, the quicker one knows best.
        if (all.some(function (q) { return q.df > p.df && Math.abs(q.f - p.f) < 3 * q.df && q.db > p.db - 5; })) continue;
        // The same tone can be seen by two levels at their shared border.
        if (!kept.some(function (q) { return Math.abs(q.f - p.f) < 1.5 * Math.max(p.df, q.df); })) kept.push(p);
      }
      return kept;
    }
  }
  KB.Analyzer = Analyzer;

  // The smallest lead that centres every window, as a whole number of rows.
  KB.leadFor = function (c) {
    const step = Math.pow(2, c.decimations);
    return Math.ceil((c.fftSize / 2 * step + HALF_BAND.mid * step) / c.hop) * c.hop;
  };

  /* ---------- The pitch of one voice ---------- */

  /*
   * A voice or an instrument playing alone repeats itself once per period, whatever its
   * overtones do, so its pitch is found by shifting the sound until it fits itself (the
   * normalised square difference of McLeod and Wyvill). It takes 60 ms, where a spectrum
   * fine enough for a low voice takes ten times as long. In a mix nothing fits, and the
   * peaks of the spectrum have to do.
   */
  class Voice {
    constructor(config, levels) {
      const l = this.level = Math.max(0, Math.min(config.decimations, Math.round(Math.log2(config.rate / 12000))));
      const rate = this.rate = config.rate / Math.pow(2, l);
      this.source = levels[l];
      this.min = Math.floor(rate / 1100);
      this.max = Math.ceil(rate / 65);
      this.wide = Math.round(rate * 0.044);
      const size = this.wide + this.max + 2;
      this.back = config.lead ? Math.max(0, Math.round((config.lead - HALF_BAND.mid * (Math.pow(2, l) - 1)) / Math.pow(2, l) - size / 2)) : 0;
      this.x = new Float64Array(size + 64);
      this.fit = new Float64Array(this.max + 2);
      this.size = size;
      this.low = 1 - Math.exp(-2 * Math.PI * 1200 / rate);
      this.high = 1 - Math.exp(-2 * Math.PI * 70 / rate);
    }

    // { f, fit, db }: how well it repeats, from 0 to 1. Null when it hardly does.
    read() {
      const L = this.source, x = this.x, total = this.size + 64, from = Math.floor(L.len - this.back) - total;
      if (from < 0) return null;
      // Without rumble and hiss; the first samples only settle the filters.
      let lp = L.buf[from], hp = lp;
      for (let i = 0; i < total; i++) { lp += (L.buf[from + i] - lp) * this.low; hp += (lp - hp) * this.high; x[i] = lp - hp; }
      const W = this.wide, fit = this.fit, at = 64;
      let e0 = 0, e1 = 0;
      for (let i = 0; i < W; i++) e0 += x[at + i] * x[at + i];
      if (e0 / W < 1e-9) return null;
      e1 = e0;
      for (let d = 0; d <= this.max + 1; d++) {
        let sum = 0;
        for (let i = 0; i < W; i++) sum += x[at + i] * x[at + i + d];
        fit[d] = 2 * sum / (e0 + e1);
        e1 += x[at + W + d] * x[at + W + d] - x[at + d] * x[at + d];
      }
      let d = 1, best = 0;
      while (d < this.max && fit[d] > 0) d++;
      const tops = [];
      for (d = Math.max(d, 3); d <= this.max; d++) {
        if (fit[d] < fit[d - 1] || fit[d] <= fit[d + 1]) continue;
        const bend = fit[d - 1] - 2 * fit[d] + fit[d + 1], off = bend < 0 ? 0.5 * (fit[d - 1] - fit[d + 1]) / bend : 0;
        const v = fit[d] - 0.25 * (fit[d - 1] - fit[d + 1]) * off;
        tops.push([d + off, v]);
        if (v > best) best = v;
      }
      if (best < 0.7) return null;
      // Twice the period fits as well as once; the first good fit is the pitch.
      const top = tops.find(function (p) { return p[1] > 0.93 * best; });
      if (top[0] < this.min) return null; // a whistle: the spectrum reads those better
      return { f: this.rate / top[0], fit: Math.min(1, top[1]), db: 10 * Math.log10(2 * e0 / W) };
    }
  }

  KB.Voice = Voice;

  /* ---------- Following peaks through time ---------- */

  const cents = KB.cents = function (a, b) { return 1200 * Math.log2(a / b); };

  /*
   * A track is one tone followed from row to row. Its pitch is averaged over about one
   * swing of a vibrato. Where that average rests for holdMs the tone is held, and is
   * named as a note. A slide into a note never rests, so it is not named; the note is
   * named for the pitch it arrived at, beside the later part of it.
   *
   * One voice alone is followed by its pitch (see Voice); its overtones then belong to
   * it. In a mix, each peak of the spectrum is followed by itself.
   *
   * peaks: Float32Array of [id, f, db, held, rootId, harmonic] per tone, now. `held` is 2
   *   for a tone that has lasted and stands out from everything else, for the tuner.
   * marks: the same with [stamp, time] added: one for each note, for the waterfall. A
   * mark is sent again while the note sounds, with its pitch and time brought up to date.
   */
  KB.PEAK_FIELDS = 6;

  const SWING = 0.2;    // seconds over which a pitch is averaged
  const REST = 60;      // cents that the averaged pitch may wander within one note
  const TAIL = 2.4;     // seconds of a note that are kept, to name it by
  const STILL = 0.12;   // seconds that a plucked note keeps to one pitch before it counts
  const LEVEL = 32;     // cents between its highest and lowest reading in that time

  const middle = function (a) { a.sort(function (x, y) { return x - y; }); return a.length % 2 ? a[a.length >> 1] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2; };

  class Tracker {
    constructor(config, dt) {
      this.cfg = config.peaks;
      this.dt = dt;
      this.tracks = [];
      this.nextId = 1;
      this.named = [];
      this.gap = Math.max(0.07, 1.5 * dt);
    }

    // Follows the pitch of a voice; returns its track while it sounds.
    sing(t, v, found) {
      let k = this.tracks.find(function (x) { return x.voice; });
      if (!v || v.fit < 0.85 || v.f > 700) v = this.whistle(found) || v;
      if (v && v.fit > (k ? 0.75 : 0.85) && v.db > -80) {
        const p = { f: v.f, db: v.db, df: 3 }, far = k ? Math.abs(cents(p.f, k.raw)) : 0;
        // While it rests, the spectrum reads it more exactly.
        const exact = k && Math.abs(cents(p.f, k.mean)) < 12 ? found.find(function (q) { return Math.abs(cents(q.f, p.f)) < 12; }) : null;
        if (exact) p.f = exact.f;
        // One look that differs is a slip, three are another note.
        if (k && far > 250 && ++k.slips < 3) { k.last = t; return k; }
        // While a string is let go or the next one is struck, the sound hardly repeats and
        // its pitch means little: the note keeps the pitch it had.
        // A whistle that dies away wobbles in pitch; what counts is how it sounded.
        if (k && v.pure && far <= 250 && p.db < k.loud - 12 && ++k.blurs < 6) { k.last = t; return k; }
        if (k && k.still && far <= 250 && v.fit < k.fit - 0.06 && ++k.blurs < 6) { k.last = t; return k; }
        if (k && far > 250) { this.drop(k); k = null; }
        if (k) this.follow(k, t, p); else { k = this.start(t, p); k.voice = true; k.vouched = 0; k.looks = 0; k.fit = v.fit; k.loud = v.db;
          // Right after a note its overtone may ring on alone; that has to last longer to be a note.
          const was = this.sung, n = was && t - was.t < 0.3 ? p.f / was.f : 0;
          k.echo = n > 1.5 && Math.abs(cents(n, Math.round(n))) < 40 && p.db < was.db + 3;
        }
        k.slips = k.blurs = 0;
        k.pure = !!v.pure; k.loud = Math.max(k.loud - 0.5, p.db);
        k.fit += (v.fit - k.fit) * 0.3;
        if (k.held && !k.echo) this.sung = { t: t, f: k.mean, db: k.db };
        k.looks++;
        // Notes that sound together can fit a period far below them all. A real voice has
        // its pitch itself in the spectrum, or odd overtones that such a mix lacks.
        const has = function (n) { return found.some(function (q) { return Math.abs(cents(q.f, n * p.f)) < 90 / Math.sqrt(n); }); };
        // The last few looks decide, because the spectrum is slower to show a new note.
        k.vouched += ((has(1) || has(2) && has(3) && has(5) && has(7) ? 1 : 0) - k.vouched) / Math.min(k.looks + 1, 6);
        k.real = k.vouched > 0.3;
        if (k.real && k.held) this.alone = t;
      }
      return k && t - k.last <= 0.1 ? k : null;
    }

    // A whistle is nearly one pure tone, too high for the pitch of a voice. Where one
    // high peak stands alone, apart from its overtones, that is what sounds.
    whistle(found) {
      let top = null;
      found.forEach(function (q) { if (!top || q.db > top.db) top = q; });
      if (!top || top.f < 700 || top.f > 5000) return null;
      const alone = found.every(function (q) {
        const n = Math.round(q.f / top.f);
        return q === top || q.db < top.db - 15 || n > 1 && q.db < top.db - 6 && Math.abs(cents(q.f, n * top.f)) < 60;
      });
      return alone ? { f: top.f, fit: 1, db: top.db, pure: true } : null;
    }

    start(t, p) {
      const k = { id: this.nextId++, f: p.f, mean: p.f, raw: p.f, db: p.db, birth: t, last: t, anchor: p.f, steady: t, slips: 0,
        held: false, count: 1, root: 0, n: 1, note: null, sent: '', sentT: 0, past: [{ t: t, c: cents(p.f, 1), db: p.db }] };
      this.tracks.push(k);
      return k;
    }

    drop(k) { this.tracks.splice(this.tracks.indexOf(k), 1); }

    follow(k, t, p) {
      const dt = this.dt;
      k.count++;
      const ease = Math.max(1 / k.count, 1 - Math.exp(-dt / 0.12));
      // A tone that is cut off reads slightly wrong while it leaves the window.
      if (p.db > k.db - 5) k.f += (p.f - k.f) * ease;
      k.db += (p.db - k.db) * Math.max(1 / k.count, 1 - Math.exp(-dt / 0.06));
      k.raw = p.f;
      k.last = t;
      this.rest(k, t, p);
    }

    // all: the level of everything together, in dB
    update(t, found, v, all) {
      const cfg = this.cfg, dt = this.dt, tracks = this.tracks, voice = this.sing(t, v, found);
      const used = new Set();
      for (let i = 0; i < found.length; i++) {
        const p = found[i];
        // The nearest tone of about the same loudness, so that a faint blip beside
        // a wavering whistle does not run off with its name.
        const reach = Math.max(1.2 * p.df, p.f * 0.025);
        let best = null, score = Infinity;
        for (let j = 0; j < tracks.length; j++) {
          const k = tracks[j];
          if (k.voice) continue;
          const d = Math.abs(k.raw - p.f), c = d / reach + Math.abs(k.db - p.db) / 20;
          if (d < reach && c < score && !used.has(k)) { score = c; best = k; }
        }
        const k = best || this.start(t, p);
        if (best) this.follow(k, t, p);
        used.add(k);
        // Part of the voice: near one of its overtones, or only there since it began.
        if (voice && (k.birth > voice.birth - 0.15 || Math.abs(cents(p.f, voice.raw * Math.max(1, Math.round(p.f / voice.raw)))) < 40)) k.mate = { t: t, voice: voice };
      }
      // A knock can hide a held tone for a moment; it is still the same tone after.
      const gap = this.gap;
      for (let i = tracks.length - 1; i >= 0; i--) if (t - tracks[i].last > (tracks[i].held && !tracks[i].voice ? Math.max(0.3, gap) : gap)) tracks.splice(i, 1);

      this.group();

      // Only held tones are reported: a passing blip is for the eye, not for a label.
      const shown = tracks.filter(function (k) {
        if (!k.held || t - k.last > gap) return false;
        if (k.voice) return k.real;
        // Overtones of a voice, for a moment after it too.
        return !(k.mate && t - k.mate.t < 0.4 && (!k.mate.voice.held || k.mate.voice.looks * dt < 0.5) && t - k.mate.voice.last < 0.1);
      }).sort(function (a, b) { return b.db - a.db; });
      const peaks = [], marks = [];
      let budget = cfg.max;
      this.named = this.named.filter(function (n) { return t - n.t < 3; });
      for (let i = 0; i < shown.length; i++) {
        const k = shown[i], mate = k.mate && t - k.mate.t < 0.4 && k.mate.voice.real ? k.mate.voice : null;
        if (mate) {
          const n = Math.round(k.f / mate.f);
          if (n > 1) peaks.push(k.id, k.f, k.db, 1, mate.id, n);
          continue;
        }
        // An overtone may ring a moment longer than its root; it is still no note.
        if (k.n > 1) k.over = { t: t, root: k.root, n: k.n };
        else if (k.over && t - k.over.t < 0.4) { k.root = k.over.root; k.n = k.over.n; }
        if (k.n === 1 && budget-- <= 0) continue;
        peaks.push(k.id, k.f, k.db, t - k.steady > 0.6 && (k.voice || this.share(k, all) > 0.8) ? 2 : 1, k.root, k.n);
        // No names above the highest note of a piano, nor for the faintest sound.
        if (k.f > 4500 || k.db < Math.max(-88, shown[0].db - 40)) continue;
        // Beside a voice only what is about as loud.
        if (voice && k !== voice && k.db < voice.db - 8) continue;
        if (!k.note) {
          // After a short interruption it is still the same note; the longer it has
          // sounded, the longer it may be away.
          const again = this.named.find(function (n) { return n.owner !== k && t - n.t < 3 && k.steady - n.t < (k.still ? 0.06 : k.voice ? 0.15 : Math.min(2.5, Math.max(0.15, 0.5 * (n.t - n.t0) - 0.3))) && Math.abs(cents(k.f, n.f)) < REST; });
          if (again && !shown.some(function (o) { return o !== k && o.note === again; })) { k.note = again; again.owner = k; } else {
            k.note = { id: k.id, t0: k.steady, t: t, f: k.f, owner: k };
            this.named.push(k.note);
          }
        }
        k.note.t = t;
        const state = k.root + '/' + k.n;
        if (state !== k.sent || t - k.sentT > 0.1 - 1e-6) {
          const m = this.settled(k, t);
          k.note.f = m.f;
          marks.push(k.note.id, m.f, m.db, 1, k.root, k.n, 0, m.t);
          k.sent = state; k.sentT = t;
        }
      }
      return { peaks: peaks, marks: marks };
    }

    // Does the pitch rest? Then the tone becomes, or stays, a held note.
    rest(k, t, p) {
      const past = k.past;
      past.push({ t: t, c: cents(p.f, 1), db: p.db });
      while (past[0].t < t - TAIL) past.shift();
      const run = k.voice && !k.echo ? (k.pure ? this.flat(past, t, 0.14, 75) : this.flat(past, t, STILL, LEVEL)) : null;
      // A string or a key jumps from note to note and stays there: a new note at once,
      // without waiting for the average to follow. A voice that wavers or slides never
      // lies this still.
      if (run && Math.abs(run.c - cents(k.anchor, 1)) > 70) {
        past.splice(0, past.length - run.n);
        k.still = false;
        k.anchor = k.f = k.mean = Math.pow(2, run.c / 1200); k.steady = past[0].t; k.count = run.n;
        if (k.held) { k.held = false; k.note = null; k.over = null; k.sent = ''; k.id = this.nextId++; }
      }
      let sum = 0, n = 0;
      for (let i = past.length - 1; i >= 0 && past[i].t > t - SWING; i--) { sum += past[i].c; n++; }
      const now = sum / n;
      k.mean = Math.pow(2, now / 1200);
      const wander = k.voice ? 80 : Math.max(REST, 700 * p.df / p.f);
      if (Math.abs(now - cents(k.anchor, 1)) > wander) {
        // It moved on: whatever comes next is another note.
        k.anchor = Math.pow(2, now / 1200); k.steady = Math.max(k.steady, t - SWING / 2);
        if (k.held) { k.held = false; k.note = null; k.over = null; k.sent = ''; k.id = this.nextId++; }
        k.f = p.f; k.count = 1;
        return;
      }
      k.anchor *= Math.pow(2, (now - cents(k.anchor, 1)) / 1200 * Math.min(1, this.dt / 0.4));
      // Low notes come from a longer slice of sound, so give them longer to settle.
      if (run) { k.held = true; k.still = !k.pure; }
      if (!k.held && !(k.voice && k.pure) && t - k.steady >= (k.voice ? 0.22 : Math.max(this.cfg.holdMs / 1000, 1 / p.df)) - 1e-6 && (k.voice || this.even(k, t))) k.held = true;
    }

    // The readings of the last moment, when they all lie at one pitch: { c, n }.
    flat(past, t, still, level) {
      let lo = Infinity, hi = -Infinity, sum = 0, n = 0;
      for (let i = past.length - 1; i >= 0 && past[i].t > t - still - 1e-6; i--) { const c = past[i].c; lo = Math.min(lo, c); hi = Math.max(hi, c); sum += c; n++; }
      return n >= 4 && n * this.dt > 0.95 * still && hi - lo < level ? { c: sum / n, n: n } : null;
    }

    // Which part of all sound a tone is, with its overtones.
    share(k, all) {
      const id = k.root || k.id;
      let sum = 0;
      this.tracks.forEach(function (x) { if (x.root === id) sum += Math.pow(10, x.db / 10); });
      return sum / Math.pow(10, all / 10);
    }

    // A tone keeps its level or fades evenly; a hump in noise flickers.
    even(k, t) {
      const p = k.past.filter(function (x) { return x.t >= k.steady - 1e-6; }), n = p.length;
      if (n < 4) return true;
      if (n * this.dt < 0.8 * (t - k.steady)) return false;
      let a = 0, b = 0, sum = 0;
      for (let i = 0; i < n; i++) sum += p[i].db / n;
      for (let i = 0; i < n; i++) { const x = i - (n - 1) / 2; a += x * p[i].db; b += x * x; }
      let off = 0;
      for (let i = 0; i < n; i++) off += Math.pow(p[i].db - sum - a / b * (i - (n - 1) / 2), 2) / n;
      return Math.sqrt(off) < 3;
    }

    // The pitch a note settled on, and the moment to show it: from its later part,
    // leaving out the very end, where it may sag or fade.
    settled(k, t) {
      const from = Math.max(k.steady, k.past[0].t), long = t - from, a = from + 0.4 * long, b = t - Math.min(0.08, 0.15 * long);
      let part = k.past.filter(function (x) { return x.t >= a && x.t <= b; });
      if (!part.length) part = k.past.slice(-1);
      const loud = Math.max.apply(null, part.map(function (x) { return x.db; }));
      const good = part.filter(function (x) { return x.db > loud - 12; });
      // The mean, because a vibrato swings around its note; strays do not count.
      const m = middle(good.map(function (x) { return x.c; })), near = good.filter(function (x) { return Math.abs(x.c - m) < 150; });
      const c = near.reduce(function (sum, x) { return sum + x.c; }, 0) / near.length;
      return { f: Math.pow(2, c / 1200), db: middle(good.map(function (x) { return x.db; })), t: (a + b) / 2 };
    }

    // Decide which held tones are harmonics of a lower one.
    group() {
      const held = this.tracks.filter(function (k) { return k.held && !k.voice; }).sort(function (a, b) { return a.mean - b.mean; });
      this.tracks.forEach(function (k) { if (k.voice) { k.root = k.id; k.n = 1; } });
      held.forEach(function (k) { k.root = k.id; k.n = 1; });
      const taken = new Set();
      for (let i = 0; i < held.length; i++) {
        const r = held[i];
        if (taken.has(r)) continue;
        const match = [];
        let low = false;
        for (let j = i + 1; j < held.length; j++) {
          const h = held[j];
          if (taken.has(h)) continue;
          const n = Math.round(h.mean / r.mean);
          if (n < 2 || n > 12) continue;
          const off = cents(h.mean, r.mean * n);
          // Real strings stretch their harmonics upward a little.
          const later = h.birth - r.birth > 1;
          const max = later ? 7 : 16 + 1.5 * n, min = later ? -7 : -16;
          if (off > max || off < min || h.db - r.db > 35) continue;
          match.push([h, n]);
          if (n <= 4) low = true;
        }
        if (!low) continue; // a lone match high up is more likely a coincidence
        match.forEach(function (m) { m[0].root = r.id; m[0].n = m[1]; taken.add(m[0]); });
      }
    }
  }
  KB.Tracker = Tracker;

  /* ---------- Notes ---------- */

  const SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  const FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

  KB.note = function (f, a4, flats) {
    const m = 69 + 12 * Math.log2(f / (a4 || 440));
    const midi = Math.round(m);
    const letter = (flats ? FLAT : SHARP)[((midi % 12) + 12) % 12];
    const octave = Math.floor(midi / 12) - 1;
    return { midi: midi, cents: (m - midi) * 100, letter: letter, octave: octave, name: letter + octave };
  };

  root.KB = KB;
  if (typeof module !== 'undefined' && module.exports) module.exports = KB;
})(typeof self !== 'undefined' ? self : globalThis);
