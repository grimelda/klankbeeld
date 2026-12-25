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

// Narrow lines that are there all the time: [{ kind: 'hum', f, db, gain, b0, b1 }]
export function findHums(average) {
  const A = average.mean, F = average.layout.freqs, last = A.length - 1, found = [];
  const GAP = 4, REACH = 14;
  for (let k = 3; k < last - 3; k++) {
    if (F[k] < 25 || F[k] > 16000 || A[k] < A[k - 1] || A[k] <= A[k + 1] || A[k] < -122) continue;
    if (A[k] < A[k - 3] + 2 || A[k] < A[k + 3] + 2) continue;
    const lo = Math.max(1, k - REACH), hi = Math.min(last, k + REACH);
    if (k - GAP - lo < 5 || hi - k - GAP < 5) continue;
    const l = side(A, lo, k - GAP), r = side(A, k + GAP, hi), base = Math.max(l.m, r.m), gain = A[k] - base;
    if (gain < Math.max(3.5, 4.5 * Math.min(l.spread, r.spread))) continue;
    // Steady means: there nearly all the time, at about the same level. Louder
    // sound may hide it for one part.
    let min = Infinity, max = -Infinity, missed = 0;
    average.parts.forEach((P) => {
      const v = Math.max(P[k - 1], P[k], P[k + 1]), b = Math.max(side(P, lo, k - GAP).m, side(P, k + GAP, hi).m);
      if (v - b < 0.4 * gain) { missed++; return; }
      min = Math.min(min, v); max = Math.max(max, v);
    });
    if (missed > 1 || max - min > 9) continue;
    const bend = A[k - 1] - 2 * A[k] + A[k + 1], off = bend < 0 ? 0.5 * (A[k - 1] - A[k + 1]) / bend : 0;
    found.push({ kind: 'hum', f: F[k] + off * (F[k + 1] - F[k]), db: A[k], gain: gain, b0: k - GAP + 1, b1: k + GAP - 1 });
  }
  return found.sort((a, b) => b.gain - a.gain).filter((h, i, all) => !all.slice(0, i).some((g) => Math.abs(g.f / h.f - 1) < 0.015)).slice(0, 12);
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
  const strongest = (kind) => out.filter((x) => x.kind === kind).sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain)).slice(0, 6);
  return strongest('peak').concat(strongest('dip'));
}

/* Keeps labels calm: they fade in once confirmed, drift gently, and fade out. */
export class Steady {
  constructor() { this.list = []; }

  update(found) {
    this.list.forEach((x) => { x.seen = false; });
    found.forEach((f) => {
      const near = f.kind === 'hum' ? 0.02 : 0.12;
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
