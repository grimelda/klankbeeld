/*
 * What stays: steady hums, and the broad peaks and dips of a room or a sound.
 *
 * Everything here works on the average level in dB over several seconds. A click
 * or a word hardly moves such an average, while a hum that is only just visible
 * in the waterfall stands out clearly.
 */
import { Take } from './take.js';
import { curve, freqAt } from './render.js';

const KB = self.KB;
const PARTS = 8;

/*
 * Average level per bin over the seconds before t, also in eight separate parts.
 * The mean leaves out the loudest and softest quarter of the parts of each bin, so a note
 * that sounded for a while does not pass for something that is always there.
 *
 * A trough shows no deeper than the sound around it stands above the bottom of the
 * scale, and in silence not at all. So each moment is split in two: the level around a
 * bin, and how far the bin stands out from that. The level is a plain average; the
 * standing out counts more the more sound there is, and a part in silence tells nothing.
 */
const HEARD = [10, 40];       // dB above the bottom: from here a moment counts, from there fully
const ENOUGH = 0.12;          // a part tells something when it counts for this much

export function longAverage(take, t, seconds) {
  const s = take.segAt(t);
  if (!s || s.count <= s.first) return null;
  const end = Take.rowIndex(s, t), rows = Math.min(end - s.first + 1, Math.round(seconds / s.dt));
  if (rows * s.dt < 5) return null;
  // Neighbouring rows share most of their sound; one in every 60 ms is enough.
  const step = Math.max(1, Math.round(0.06 / s.dt)), bins = s.layout.bins, n = Math.floor(rows / step / PARTS);
  if (n < 2) return null;
  const parts = [], heard = [], mean = new Float32Array(bins), groups = Math.ceil(bins / BAND), level = new Float32Array(groups + 4);
  for (let p = 0; p < PARTS; p++) {
    const sum = new Float32Array(bins), weight = new Float32Array(groups), loud = new Float32Array(groups);
    for (let j = 0; j < n; j++) {
      const r = Take.row(s, end - (p * n + j) * step), a = r[0], o = r[1];
      for (let g = 0; g < groups; g++) {
        let v = 0;
        for (let b = g * BAND, to = Math.min(bins, b + BAND); b < to; b++) v += a[o + b];
        level[g + 2] = v / (Math.min(bins, (g + 1) * BAND) - g * BAND);
      }
      level[0] = level[1] = level[2];
      level[groups + 2] = level[groups + 3] = level[groups + 1];
      for (let g = 0; g < groups; g++) {
        // In bytes, which are half a dB each.
        const around = (level[g] + level[g + 1] + level[g + 2] + level[g + 3] + level[g + 4]) / 5;
        const w = Math.min(1, (around / 2 - HEARD[0]) / (HEARD[1] - HEARD[0]));
        loud[g] += around / n;
        if (w <= 0) continue;
        weight[g] += w;
        for (let b = g * BAND, to = Math.min(bins, b + BAND); b < to; b++) sum[b] += w * (a[o + b] - around);
      }
    }
    for (let b = 0; b < bins; b++) { const g = b / BAND | 0; sum[b] = KB.toDb(Math.max(0, loud[g] + (weight[g] ? sum[b] / weight[g] : 0))); }
    parts.push(sum);
    heard.push(weight.map((w) => (w >= ENOUGH * n ? 1 : 0)));
  }
  const sorted = new Float32Array(PARTS);
  for (let b = 0; b < bins; b++) {
    let m = 0, sum = 0;
    for (let p = 0; p < PARTS; p++) if (heard[p][b / BAND | 0]) sorted[m++] = parts[p][b];
    if (!m) { mean[b] = KB.DB_MIN; continue; }
    sorted.subarray(0, m).sort();
    const off = m >> 2;
    for (let i = off; i < m - off; i++) sum += sorted[i];
    mean[b] = sum / (m - 2 * off);
  }
  return { layout: s.layout, noise: s.noise, mean: mean, parts: parts, heard: heard };
}

export function asPower(average, mean) {
  const power = new Float64Array(average.layout.bins);
  for (let b = 0; b < power.length; b++) { const db = (mean || average.mean)[b]; power[b] = db > -127 ? Math.pow(10, db / 10) : 0; }
  return { layout: average.layout, noise: average.noise, power: power };
}

const median = (a) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };

// Median and spread beside bin k, on one side of it.
function side(a, from, to) {
  const v = [];
  for (let b = from; b <= to; b++) v.push(a[b]);
  const m = median(v);
  return { m: m, spread: 1.48 * median(v.map((x) => Math.abs(x - m))) };
}

/*
 * Steady tones: thin lines that stay at one pitch, however faint.
 *
 * Works on levels in dB, not on power, so a knock counts as one moment and no more.
 * The moments in which the surroundings of a frequency are quiet count most, because
 * that is when a faint line shows. Every second is summed up once and kept, so a
 * minute of sound costs no more per frame than a second.
 */
const LOOK = 1;              // seconds that are summed up together
const EVERY = 0.04;          // seconds between the rows that count
const GAP = 4, REACH = 18;   // bins beside a line that belong to it, and that surround it
const FAINT = [0.7, 2.5, 2]; // a faint line: dB, times the spread beside it, times what noise can do
const BAND = 8;              // bins that share one judgement of what is quiet

export class LineFinder {
  constructor() { this.key = ''; this.looks = new Map(); }

  // [{ kind: 'hum', f, db, gain, b0, b1 }] in the seconds before t. Works for at most
  // budget milliseconds; what is not done yet follows the next time.
  find(take, t, seconds, budget) {
    const s = take.segAt(t);
    if (!s || s.count <= s.first) return [];
    const size = Math.max(1, Math.round(LOOK / s.dt)), key = [take.key, take.version, s.id, s.layout.bins, size].join('/');
    if (key !== this.key) { this.key = key; this.looks.clear(); }
    const now = Math.floor((Take.rowIndex(s, t) + 1) / size), from = Math.max(Math.ceil(s.first / size), now - Math.round(seconds / LOOK));
    const until = performance.now() + (budget === undefined ? 6 : budget), list = [];
    for (let i = now - 1; i >= from; i--) {
      let L = this.looks.get(i);
      if (!L) {
        if (performance.now() > until) break;
        this.looks.set(i, L = LineFinder.look(s, i * size, size));
      }
      list.push(L);
    }
    if (this.looks.size > 400) this.looks.clear();
    return list.length * LOOK < 8 ? [] : LineFinder.judge(s.layout, list, s.window === 'flat-top');
  }

  // The mean level in dB of each bin in one second, how much it flickers, and the level around it.
  static look(s, row, size) {
    const bins = s.layout.bins, mean = new Float32Array(bins), flicker = new Float32Array(bins), step = Math.max(1, Math.round(EVERY / s.dt));
    let n = 0;
    for (let i = row; i < row + size; i += step, n++) {
      const r = Take.row(s, i), a = r[0], o = r[1];
      for (let b = 0; b < bins; b++) { const v = a[o + b]; mean[b] += v; flicker[b] += v * v; }
    }
    for (let b = 0; b < bins; b++) { flicker[b] = Math.sqrt(Math.max(0, flicker[b] / n - Math.pow(mean[b] / n, 2))) / 2; mean[b] = KB.toDb(mean[b] / n); }
    const around = new Float32Array(Math.ceil(bins / BAND));
    for (let g = 0; g < around.length; g++) {
      const lo = Math.max(0, g * BAND - REACH), hi = Math.min(bins, (g + 1) * BAND + REACH);
      let sum = 0;
      for (let b = lo; b < hi; b++) sum += mean[b];
      around[g] = sum / (hi - lo);
    }
    return { mean: mean, flicker: flicker, around: around };
  }

  static judge(layout, looks, blunt) {
    const F = layout.freqs, bins = layout.bins, n = looks.length, last = bins - 1, found = [];
    const PIECES = Math.min(6, Math.floor(n / 2)), A = new Float32Array(bins), Q = new Float32Array(bins), weight = new Float32Array(n), level = new Float32Array(n);
    const pieces = Array.from({ length: PIECES }, () => new Float32Array(bins)), heard = pieces.map(() => new Float32Array(Math.ceil(bins / BAND))), total = new Float32Array(Math.ceil(bins / BAND));
    for (let g = 0; g < total.length; g++) {
      for (let i = 0; i < n; i++) level[i] = looks[i].around[g];
      const calm = level.slice().sort()[Math.floor(n * 0.3)];
      for (let i = 0; i < n; i++) { weight[i] = 1 / (1 + Math.pow(10, (looks[i].around[g] - calm - 3) / 5)); }
      for (let i = 0; i < n; i++) {
        const p = Math.floor(i * PIECES / n), w = weight[i], m = looks[i].mean, q = looks[i].flicker, P = pieces[p];
        heard[p][g] += w; total[g] += w;
        for (let b = g * BAND, end = Math.min(bins, b + BAND); b < end; b++) { A[b] += w * m[b]; Q[b] += w * q[b]; P[b] += w * m[b]; }
      }
      for (let b = g * BAND, end = Math.min(bins, b + BAND); b < end; b++) { A[b] /= total[g]; Q[b] /= total[g]; pieces.forEach((P, p) => { P[b] /= heard[p][g] || 1; }); }
    }
    for (let k = GAP + 6; k < last - GAP - 6; k++) {
      if (F[k] < 25 || F[k] > 16000 || A[k] < A[k - 1] || A[k] <= A[k + 1] || A[k] < -124) continue;
      const lo = Math.max(0, k - REACH), hi = Math.min(last, k + REACH), l = side(A, lo, k - GAP), r = side(A, k + GAP, hi), gain = A[k] - Math.max(l.m, r.m);
      const tone = Q[k] / Math.max(1, (side(Q, lo, k - GAP).m + side(Q, k + GAP, hi).m) / 2);
      // A tone keeps its level from moment to moment; a hump in noise or in music
      // flickers as much as what is beside it.
      // Noise wanders less the longer it is averaged; one look of a bin lasts 1 / (its width).
      const g = Math.floor(k / BAND), wide = Math.min(F[k + 1] - F[k], F[k] - F[k - 1]), wander = 5.6 / Math.sqrt(Math.max(1, total[g] * LOOK * Math.min(1 / EVERY, 2 * wide)));
      const clear = tone < 0.8 && gain > Math.max(1.6, 3 * Math.min(l.spread, r.spread), 3.1 * wander) && A[k] > A[k - 3] + 1 && A[k] > A[k + 3] + 1;
      // A faint line flickers almost as much as the noise around it. What gives it away is
      // that it is as wide as one pure tone, on level ground, and never moves.
      const top = (A[k - 1] + A[k] + A[k + 1]) / 3, foot = Math.max(A[k - 5], A[k - 6], A[k + 5], A[k + 6]), rise = top - Math.max(l.m, r.m);
      const faint = tone < 0.92 && rise > Math.max(FAINT[0], FAINT[1] * Math.max(l.spread, r.spread), FAINT[2] * wander) && top - foot > 0.45 * rise;
      if (!clear && !faint) continue;
      // Steady means: there in every part, at about the same level. Louder sound may
      // hide it for one part, and a part without quiet moments tells nothing.
      let min = Infinity, max = -Infinity, missed = 0, judged = 0;
      pieces.forEach((P, p) => {
        if (heard[p][g] < 0.12 * n / PIECES) return;
        judged++;
        const v = Math.max(P[k - 1], P[k], P[k + 1]), b = Math.max(side(P, lo, k - GAP).m, side(P, k + GAP, hi).m);
        if (v - b < 0.4 * gain) { missed++; return; }
        min = Math.min(min, v); max = Math.max(max, v);
      });
      if (judged < 3 || missed > (clear && judged > 4 ? 1 : 0) || max - min > (clear ? 12 : 6)) continue;
      // A window with a flat top needs the points further down its sides.
      const step = blunt ? 2 : 1, a = A[k - step], b = A[k], c = A[k + step], bend = a - 2 * b + c;
      const off = bend < 0 ? Math.max(-0.6, Math.min(0.6, step * 0.5 * (a - c) / bend)) : 0;
      found.push({ kind: 'hum', f: F[k] + off * (F[k + 1] - F[k]), db: A[k], gain: gain, tone: tone, b0: k - GAP + 1, b1: k + GAP - 1 });
    }
    return found.sort((a, b) => b.gain - a.gain).filter((h, i, all) => !all.slice(0, i).some((x) => Math.abs(x.f / h.f - 1) < 0.012)).slice(0, 24);
  }
}

/* ---------- Broad peaks and troughs ---------- */

const PER = 24;               // points per octave
const QS = [0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16];
const TREND = 0.9;            // octaves: slower changes than this are the slope of the sound

/*
 * The shape of one band of a parametric equalizer in dB, for a gain of 1. Peaks and
 * troughs are described with these, so the Q found is the Q to dial in.
 */
const A6 = Math.pow(10, 6 / 40);
export function bell(octaves, q) {
  const w = Math.pow(2, octaves), a = (1 - w * w) * (1 - w * w), b = w / q;
  return 10 * Math.log10((a + b * b * A6 * A6) / (a + b * b / A6 / A6)) / 6;
}
const BELLS = QS.map((q) => {
  const side = [];
  for (let d = 0; d < PER * 4; d++) { const v = bell(d / PER, q); if (v < 0.03) break; side.push(v); }
  return { q: q, side: side, reach: side.length - 1 };
});

const SLOPE = [];
for (let d = 0; d <= PER * TREND * 3; d++) SLOPE.push(Math.exp(-0.5 * Math.pow(d / PER / TREND, 2)));

// A slow line through v from lo to hi: at each point the best straight one nearby.
function trend(v, lo, hi) {
  const out = new Float32Array(v.length), reach = SLOPE.length - 1;
  for (let i = lo; i <= hi; i++) {
    let s0 = 0, s1 = 0, s2 = 0, y0 = 0, y1 = 0;
    for (let j = Math.max(lo, i - reach), end = Math.min(hi, i + reach); j <= end; j++) {
      const d = j - i, w = SLOPE[d < 0 ? -d : d];
      s0 += w; s1 += w * d; s2 += w * d * d; y0 += w * v[j]; y1 += w * d * v[j];
    }
    out[i] = (y0 * s2 - y1 * s1) / (s0 * s2 - s1 * s1);
  }
  return out;
}

// How well a bell at i fits r: the gain, and how much of r it explains.
function fit(r, i, B, lo, hi) {
  let sum = 0, all = 0;
  for (let j = Math.max(lo, i - B.reach), end = Math.min(hi, i + B.reach); j <= end; j++) { const b = B.side[j < i ? i - j : j - i]; sum += r[j] * b; all += b * b; }
  return { gain: sum / all, score: sum * sum / all };
}
// The gain of that bell when the level as a whole may differ: louder is not another shape.
function strength(r, i, B, lo, hi) {
  let n = 0, b1 = 0, b2 = 0, r1 = 0, rb = 0;
  for (let j = Math.max(lo, i - B.reach), end = Math.min(hi, i + B.reach); j <= end; j++) { const b = B.side[j < i ? i - j : j - i]; n++; b1 += b; b2 += b * b; r1 += r[j]; rb += r[j] * b; }
  return (rb - r1 * b1 / n) / (b2 - b1 * b1 / n);
}
function add(r, x, sign, lo, hi) {
  for (let j = Math.max(lo, x.i - x.B.reach), end = Math.min(hi, x.i + x.B.reach); j <= end; j++) r[j] += sign * x.gain * x.B.side[j < x.i ? x.i - j : j - x.i];
}

/*
 * Broad peaks and troughs: [{ kind: 'peak' | 'dip', f, db, gain, q, sure, rank, strong }].
 *
 * The average is split into a slow slope and a set of equalizer bands, broad and narrow
 * ones, each the best for what the others leave over. A band counts when it is there in
 * most of the parts of the time that had sound there, at about the same strength: a room or a
 * microphone does the same to every moment, a melody does not. `sure` goes from 0 to 1.
 * Treble shapes are shallower and just as audible, so there a smaller gain counts. The
 * list is in order of `rank`; what is not `strong` is only worth showing for want of better.
 */
export function findShape(average, hums) {
  // Take the hums out first, or each would count as a peak.
  const without = (mean) => {
    const flat = Float32Array.from(mean);
    hums.forEach((h) => {
      const a = flat[h.b0 - 1], b = flat[h.b1 + 1];
      for (let k = h.b0; k <= h.b1; k++) flat[k] = a + (b - a) * (k - h.b0 + 1) / (h.b1 - h.b0 + 2);
    });
    return flat;
  };
  const f1 = Math.min(16000, average.layout.rate / 2 * 0.9), n = Math.round(Math.log2(f1 / 28) * PER), view = { f0: 28, f1: 28 * Math.pow(2, n / PER), linear: false };
  const at = (j) => freqAt(view, (j + 0.5) / n), line = (mean) => curve(asPower(average, without(mean)), view, n, PER);
  const c = line(average.mean);
  let lo = 0, hi = n - 1;
  const F = average.layout.freqs, nearest = (f) => { let k = 1; while (k < F.length - 1 && F[k] < f) k++; return F[k] - f > f - F[k - 1] ? k - 1 : k; };
  // The parts of the time with sound at point j. It takes three to call something steady.
  const told = (j, of) => { const g = nearest(at(j)) / BAND | 0; return of.filter((v, p) => average.heard[p][g]); };
  while (lo < hi && told(lo, average.parts).length < 3) lo++;
  while (hi > lo && told(hi, average.parts).length < 3) hi--;
  if (hi - lo < PER * 2) return [];

  // Nothing can look narrower than the analysis itself.
  const best = new Float32Array(n);
  for (let j = 0, k = 1; j < n; j++) { const f = at(j); while (k < F.length - 1 && F[k] < f) k++; best[j] = f / (1.3 * average.noise * (F[k] - F[k - 1])); }

  const bands = [], rest = new Float32Array(n);
  let slope = trend(c, lo, hi);
  for (let j = lo; j <= hi; j++) rest[j] = c[j] - slope[j];
  const search = (from, to) => {
    let top = null;
    for (let i = from; i <= to; i++) for (let k = 0; k < BELLS.length; k++) {
      if (k && BELLS[k].q > best[i]) break;
      const x = fit(rest, i, BELLS[k], lo, hi);
      if (!top || x.score > top.score) top = { i: i, k: k, B: BELLS[k], gain: x.gain, score: x.score };
    }
    return top;
  };
  const take = (count, least) => { for (let m = 0; m < count; m++) {
    const x = search(lo + 2, hi - 2);
    if (!x || Math.abs(x.gain) < least) break;
    bands.push(x);
    add(rest, x, -1, lo, hi);
  } };
  take(16, 1.5);
  // Each once more, now that the others and the slope are known better.
  for (let pass = 0; pass < 3; pass++) {
    const shape = new Float32Array(n);
    for (let j = lo; j <= hi; j++) shape[j] = rest[j] + slope[j];
    slope = trend(shape, lo, hi);
    for (let j = lo; j <= hi; j++) rest[j] = shape[j] - slope[j];
    bands.forEach((x, m) => { add(rest, x, 1, lo, hi); bands[m] = search(Math.max(lo + 2, x.i - 3), Math.min(hi - 2, x.i + 3)); add(rest, bands[m], -1, lo, hi); });
  }

  take(8, 1); // the shallow ones, once the clear ones are right

  // A narrow one can be thinner than a point, and lopsided: its mark goes to its very tip.
  const tipOf = (x, f) => {
    if (x.B.q < 8) return f;
    const sign = Math.sign(x.gain), v = (k) => sign * (average.mean[k - 1] + average.mean[k] + average.mean[k + 1]);
    let top = nearest(f);
    for (let k = Math.max(1, nearest(f * 0.97)), end = Math.min(F.length - 2, nearest(f * 1.03)); k <= end; k++) if (v(k) > v(top)) top = k;
    return F[top];
  };

  // The same bands in each part of the time, on the same slope.
  const parts = average.parts.map((p) => { const v = line(p); for (let j = lo; j <= hi; j++) v[j] += rest[j] - c[j]; return v; });
  const out = [];
  bands.forEach((x) => {
    const own = strength(rest, x.i, x.B, lo, hi), g = told(x.i, parts).map((v) => strength(v, x.i, x.B, lo, hi) + x.gain - own);
    if (g.length < 3) return;
    const mean = g.reduce((a, b) => a + b, 0) / g.length, wander = Math.sqrt(g.reduce((a, b) => a + (b - mean) * (b - mean), 0) / (g.length - 1));
    const there = g.filter((y) => y * x.gain > 0 && Math.abs(y) > 0.4 * Math.abs(x.gain)).length / g.length;
    const size = Math.abs(x.gain), sure = Math.min(1, Math.max(0, (size / (wander + 0.4) - 1.2) / 2.5)) * Math.min(1, Math.max(0, (there - 0.6) / 0.35));
    if (size < 1.2 || sure < 0.05) return;
    // Between two steps: a parabola through the scores beside it.
    add(rest, x, 1, lo, hi);
    const score = (i, k) => fit(rest, Math.min(hi, Math.max(lo, i)), BELLS[k], lo, hi).score, tip = (a, b, d) => { const e = a - 2 * b + d; return e < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - d) / e)) : 0; };
    const f = tipOf(x, at(x.i + tip(score(x.i - 1, x.k), x.score, score(x.i + 1, x.k))));
    const u = x.k > 0 && x.k < QS.length - 1 ? tip(score(x.i, x.k - 1), x.score, score(x.i, x.k + 1)) : 0;
    add(rest, x, -1, lo, hi);
    const high = Math.min(1, Math.max(0, Math.log2(f / 1000) / 2)); // from 1 to 4 kHz
    out.push({ kind: x.gain > 0 ? 'peak' : 'dip', f: f, db: c[x.i], gain: x.gain, q: QS[x.k] * Math.pow(1.42, u), sure: sure,
      rank: size * (0.3 + 0.7 * sure) * (1 + high), strong: sure > 0.4 && size > 2.8 - 0.9 * high });
  });
  return out.sort((a, b) => b.rank - a.rank).slice(0, 16);
}

/*
 * Keeps labels calm: they fade in once confirmed, glide slowly to where they are found, and
 * fade out. `goal` holds what was found last, the item itself what is shown.
 */
const GLIDE = ['f', 'db', 'gain', 'q', 'sure'];
let serial = 0;
export class Steady {
  constructor() { this.list = []; }

  update(found) {
    this.list.forEach((x) => { x.seen = false; });
    found.forEach((f) => {
      const near = f.kind === 'hum' ? 0.012 : 0.22, off = (x) => Math.abs(Math.log2(x.goal.f / f.f));
      const old = this.list.filter((x) => !x.seen && x.kind === f.kind && off(x) < near).sort((a, b) => off(a) - off(b))[0];
      if (!old) { this.list.push(Object.assign({ id: ++serial, seen: true, times: 1, alpha: 0, goal: Object.assign({}, f) }, f)); return; }
      old.seen = true;
      old.times++;
      GLIDE.forEach((k) => { if (f[k] !== undefined) old.goal[k] += (f[k] - old.goal[k]) * 0.3; });
      old.rank = old.goal.rank;
      old.strong = f.strong;
    });
    this.list.forEach((x) => { if (!x.seen) x.times = Math.min(3, x.times) - 1; });
    this.list = this.list.filter((x) => x.times > 0 || x.alpha > 0.02);
    this.choose(3, 8);
  }

  // Never more shapes than an equalizer has bands, and a few even when none is clear.
  // One that is shown stays, unless another is clearly better.
  choose(min, max) {
    const shapes = this.list.filter((x) => x.kind !== 'hum' && x.times >= 3), worth = (x) => x.rank * (x.shown ? 1.8 : 1);
    shapes.sort((a, b) => (b.strong || b.shown) - (a.strong || a.shown) || worth(b) - worth(a));
    const clear = shapes.filter((x) => x.strong).length, count = Math.min(max, Math.max(min, clear));
    this.list.forEach((x) => { if (x.kind !== 'hum') x.shown = false; });
    shapes.slice(0, count).forEach((x) => { x.shown = true; });
  }

  fade(dt) {
    this.list.forEach((x) => { const to = x.kind !== 'hum' ? (x.shown ? 1 : 0) : x.times >= 3 ? 1 : x.times <= 0 ? 0 : x.alpha; x.alpha += Math.sign(to - x.alpha) * Math.min(Math.abs(to - x.alpha), dt / 1.2); });
    const part = 1 - Math.exp(-dt / 1.5);
    this.list.forEach((x) => { GLIDE.forEach((k) => { if (x.goal[k] !== undefined) x[k] += (x.goal[k] - x[k]) * part; }); });
  }
}
