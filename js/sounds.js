/*
 * Test sounds, made here so that nothing has to be downloaded: pink, brown and white
 * noise, rain and sweeps. Knows nothing of the browser. Noise and rain are a circle: the
 * end runs into the start without a seam, so they can go on for as long as you like.
 */
export const SOUNDS = ['pink', 'brown', 'white', 'rain'];

// Sweeps are heard once: [from Hz, to Hz, seconds].
export const SWEEPS = { sub: [20, 80, 2], low: [80, 300, 2], mid: [300, 2500, 2], high: [2500, 20000, 2], full: [20, 20000, 5] };

// A tone that glides up, equally long in each octave and equally strong throughout.
function sweep([from, to, seconds], rate) {
  const n = Math.round(seconds * rate), k = Math.log(Math.min(to, rate * 0.45) / from), fade = 0.03 * rate;
  return Float64Array.from({ length: n }, (_, i) => Math.sin(2 * Math.PI * from * seconds / k * (Math.exp(k * i / n) - 1)) * Math.sin(Math.PI / 2 * Math.min(1, i / fade, (n - 1 - i) / fade)));
}

// Real part of the inverse FFT of (re, im), in place.
function inverse(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; }
  }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (let half = 1; half < n; half *= 2) {
    const step = n / 2 / half;
    for (let i = 0; i < n; i += 2 * half) for (let k = 0, w = 0; k < half; k++, w += step) {
      const a = i + k, b = a + half, x = re[b] * cos[w] - im[b] * sin[w], y = re[b] * sin[w] + im[b] * cos[w];
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
  return re;
}

// Noise with exactly the given amplitude at each frequency and chance in the phase only,
// so that it is even from the first second.
function shaped(n, rate, amplitude, random) {
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 1; i < n / 2; i++) {
    const a = amplitude(i * rate / n), p = 2 * Math.PI * random();
    re[i] = a * Math.cos(p); im[i] = a * Math.sin(p);
  }
  return inverse(re, im);
}

// Below 20 Hz speakers only move and nobody hears it: that part fades out.
const audible = (f) => 1 / Math.sqrt(1 + Math.pow(20 / f, 8));
const SLOPE = {
  pink: (f) => audible(f) / Math.sqrt(f), // 3 dB less in each octave
  brown: (f) => audible(f) / f,           // 6 dB less in each octave
  white: (f) => audible(f)
};
const hiss = (f) => 1 / Math.sqrt(1 + Math.pow(500 / f, 3)) / Math.sqrt(1 + Math.pow(f / 5000, 2));

// Many small drops, a few big ones, over a soft hiss that swells and fades.
function rain(rate, random) {
  const n = 1 << Math.round(Math.log2(rate * 11)), out = [new Float64Array(n), new Float64Array(n)], turn = 2 * Math.PI / n;
  out.forEach((side, c) => {
    const bed = shaped(n / 2, rate, hiss, random), scale = 0.05 / loudness(bed);
    for (let i = 0; i < n; i++) side[i] = bed[i % bed.length] * scale * (1 + 0.2 * Math.sin(3 * turn * i + c) + 0.12 * Math.sin(7 * turn * i + 2 * c));
  });
  for (let d = Math.round(n / rate * 260); d > 0; d--) {
    const big = Math.pow(random(), 5), f = (1400 + 7000 * random()) * (1 - 0.6 * big), fade = rate * (0.002 + 0.012 * big), pan = random();
    const from = Math.floor(random() * n), long = Math.round(fade * 6), loud = 0.02 + 0.3 * big;
    for (let i = 0; i < long; i++) {
      // A drop rings, and its pitch rises a little as the bubble closes.
      const v = loud * Math.min(1, i / 12) * Math.exp(-i / fade) * Math.sin(2 * Math.PI * f / rate * i * (1 + 0.08 * i / long)), at = (from + i) % n;
      out[0][at] += v * Math.sqrt(1 - pan); out[1][at] += v * Math.sqrt(pan);
    }
  }
  return out;
}

function loudness(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length); }

// One circle of a sound, or one sweep: a list of channels. No sample goes beyond full scale.
export function makeSound(kind, rate, random) {
  random = random || Math.random;
  const list = SWEEPS[kind] ? [sweep(SWEEPS[kind], rate)] : kind === 'rain' ? rain(rate, random) : [shaped(1 << Math.round(Math.log2(rate * 5.5)), rate, SLOPE[kind], random)];
  let peak = 0;
  list.forEach((x) => { for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i])); });
  // White noise, rain and sweeps sound louder at the same level, so they are made softer.
  const scale = Math.min(0.95 / peak, (kind === 'pink' || kind === 'brown' ? 0.18 : 0.09) / loudness(list[0]));
  return list.map((x) => Float32Array.from(x, (v) => v * scale));
}
