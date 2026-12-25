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

// Average level per bin over the seconds before t, also in eight separate parts.
// The mean leaves out the two loudest and two softest parts of each bin, so a note
// that sounded for a while does not pass for something that is always there.
export function longAverage(take, t, seconds) {
  const s = take.segAt(t);
  if (!s || s.count <= s.first) return null;
  const end = Take.rowIndex(s, t), rows = Math.min(end - s.first + 1, Math.round(seconds / s.dt));
  if (rows * s.dt < 5) return null;
  // Neighbouring rows share most of their sound; one in every 60 ms is enough.
  const step = Math.max(1, Math.round(0.06 / s.dt)), bins = s.layout.bins, n = Math.floor(rows / step / PARTS);
  if (n < 2) return null;
  const parts = [], mean = new Float32Array(bins);
  for (let p = 0; p < PARTS; p++) {
    const sum = new Float32Array(bins);
    for (let j = 0; j < n; j++) {
      const r = Take.row(s, end - (p * n + j) * step), a = r[0], o = r[1];
      for (let b = 0; b < bins; b++) sum[b] += a[o + b];
    }
    for (let b = 0; b < bins; b++) { sum[b] = KB.toDb(sum[b] / n); }
    parts.push(sum);
  }
  const sorted = new Float32Array(PARTS);
  for (let b = 0; b < bins; b++) {
    for (let p = 0; p < PARTS; p++) sorted[p] = parts[p][b];
    sorted.sort();
    mean[b] = (sorted[2] + sorted[3] + sorted[4] + sorted[5]) / 4;
  }
  return { layout: s.layout, noise: s.noise, mean: mean, parts: parts };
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
      if (A[k] < A[k - 3] + 1 || A[k] < A[k + 3] + 1) continue;
      const lo = Math.max(0, k - REACH), hi = Math.min(last, k + REACH), l = side(A, lo, k - GAP), r = side(A, k + GAP, hi), gain = A[k] - Math.max(l.m, r.m);
      const tone = Q[k] / Math.max(1, (side(Q, lo, k - GAP).m + side(Q, k + GAP, hi).m) / 2);
      // A tone keeps its level from moment to moment; a hump in noise or in music
      // flickers as much as what is beside it.
      if (tone > 0.8) continue;
      // Noise wanders less the longer it is averaged; one look of a bin lasts 1 / (its width).
      const g = Math.floor(k / BAND), wide = Math.min(F[k + 1] - F[k], F[k] - F[k - 1]), wander = 5.6 / Math.sqrt(Math.max(1, total[g] * LOOK * Math.min(1 / EVERY, 2 * wide)));
      if (gain < Math.max(1.6, 3 * Math.min(l.spread, r.spread), 3.1 * wander)) continue;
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
      if (judged < 3 || missed > (judged > 4 ? 1 : 0) || max - min > 12) continue;
      // A window with a flat top needs the points further down its sides.
      const step = blunt ? 2 : 1, a = A[k - step], b = A[k], c = A[k + step], bend = a - 2 * b + c;
      const off = bend < 0 ? Math.max(-0.6, Math.min(0.6, step * 0.5 * (a - c) / bend)) : 0;
      found.push({ kind: 'hum', f: F[k] + off * (F[k + 1] - F[k]), db: A[k], gain: gain, tone: tone, b0: k - GAP + 1, b1: k + GAP - 1 });
    }
    return found.sort((a, b) => b.gain - a.gain).filter((h, i, all) => !all.slice(0, i).some((x) => Math.abs(x.f / h.f - 1) < 0.012)).slice(0, 24);
  }
}

/*
 * Broad peaks and dips: [{ kind: 'peak' | 'dip', f, db, gain, q }]. `gain` is how
 * far it stands out from the shoulders on both sides, q how narrow it is.
 */
export function findShape(average, hums) {
  // Take the hums out first, or each would count as a peak with a dip beside it.
  const flat = Float32Array.from(average.mean);
  hums.forEach((h) => {
    const a = flat[h.b0 - 1], b = flat[h.b1 + 1];
    for (let k = h.b0; k <= h.b1; k++) flat[k] = a + (b - a) * (k - h.b0 + 1) / (h.b1 - h.b0 + 2);
  });
  const PER = 36, f1 = Math.min(16000, average.layout.rate / 2 * 0.9), n = Math.round(Math.log2(f1 / 28) * PER), view = { f0: 28, f1: f1, linear: false };
  const c = curve(asPower(average, flat), view, n, 9), out = [];
  const scan = (v, kind) => {
    for (let i = 2; i < n - 2; i++) {
      if (v[i] < v[i - 1] || v[i] <= v[i + 1]) continue;
      // Walk down both ways until the curve rises above this point again.
      const walk = (d) => { let low = v[i], at = i; for (let j = i + d; j >= 0 && j < n && v[j] <= v[i] && Math.abs(j - i) < PER * 1.5; j += d) if (v[j] < low) { low = v[j]; at = j; } return { low: low, at: at }; };
      const l = walk(-1), r = walk(1), stands = v[i] - Math.max(l.low, r.low);
      if (stands < 3 || Math.abs(c[i]) > 122) continue;
      const cut = v[i] - Math.min(3, stands / 2);
      const cross = (d) => { let j = i; while (j + d >= 0 && j + d < n && v[j + d] > cut) j += d; const a = v[j], b = v[Math.min(n - 1, Math.max(0, j + d))]; return j + d * (a > b ? (a - cut) / (a - b) : 0); };
      const at = (j) => freqAt(view, (j + 0.5) / n), a = at(cross(-1)), b = at(cross(1)), f = Math.sqrt(a * b);
      const near = Math.abs(Math.log2(f / at(i))) < 0.1 ? f : at(i);
      out.push({ kind: kind, f: near, db: c[i], gain: kind === 'dip' ? -stands : stands, q: near / Math.max(1e-6, b - a) });
    }
  };
  scan(c, 'peak');
  scan(c.map((x) => -x), 'dip');
  // A peak as narrow as the averaging itself is a note, not a shape.
  const strongest = (kind) => out.filter((x) => x.kind === kind && (kind === 'dip' || x.q < 10)).sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain)).slice(0, 6);
  return strongest('peak').concat(strongest('dip'));
}

/* Keeps labels calm: they fade in once confirmed, drift gently, and fade out. */
export class Steady {
  constructor() { this.list = []; }

  update(found) {
    this.list.forEach((x) => { x.seen = false; });
    found.forEach((f) => {
      const near = f.kind === 'hum' ? 0.012 : 0.12;
      const old = this.list.find((x) => !x.seen && x.kind === f.kind && Math.abs(Math.log2(x.f / f.f)) < near);
      if (!old) { this.list.push(Object.assign({ seen: true, times: 1, alpha: 0 }, f)); return; }
      old.seen = true;
      old.times++;
      const ease = 0.3;
      ['f', 'db', 'gain', 'q'].forEach((k) => { if (f[k] !== undefined) old[k] += (f[k] - old[k]) * ease; });
    });
    this.list.forEach((x) => { if (!x.seen) x.times = Math.min(3, x.times) - 1; });
    this.list = this.list.filter((x) => x.times > 0 || x.alpha > 0.02);
  }

  fade(dt) {
    this.list.forEach((x) => { const to = x.times >= 3 ? 1 : x.times <= 0 ? 0 : x.alpha; x.alpha += Math.sign(to - x.alpha) * Math.min(Math.abs(to - x.alpha), dt / 0.7); });
  }
}
