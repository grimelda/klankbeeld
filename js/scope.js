/*
 * The scope of the tuner. Without a note it shows the bare sound of the last moment. With
 * a note it zooms in on a few waves of it, and works as a stroboscope: each picture starts
 * a whole number of waves of the perfect note after the one before. A note in tune then
 * stands still, a sharp one runs to the right and a flat one to the left, faster the
 * further it is off. As on the waterfall of a wide screen the newest sound is at the left.
 *
 * Nothing in here knows about the screen, so it runs in the tests as well.
 */
const WIDE = 0.09;    // seconds in sight without a note
const WAVES = 3;      // in sight with one
const LAYERS = 4;     // waves that are laid over each other, which leaves out the noise
const STROBE = 330;   // Hz: above it the drift is slowed down, or the eye could not follow

export class Scope {
  constructor(points) {
    this.y = new Float32Array(points);
    this.at = -1;           // the sample the last picture started from
    this.zoom = 0;          // 0: the bare sound, 1: the note
    this.wave = 0;          // samples in a wave of the perfect note
    this.gain = 1;
  }

  // sound: { rate, read(from, count) }; end: the newest sample to show. note: null, or
  // { f, cents } with its real frequency and how far that is from the perfect one.
  update(dt, sound, end, note) {
    const rate = sound.rate, y = this.y, N = y.length;
    if (note) {
      const right = note.f / Math.pow(2, note.cents / 1200), slow = Math.min(1, STROBE / right);
      this.wave = rate / (note.f + (right - note.f) * slow);
    }
    const ease = 1 - Math.exp(-dt * (note ? 7 : 4));
    this.zoom += ((note ? 1 : 0) - this.zoom) * ease;
    if (!note && this.zoom < 0.02) this.zoom = 0;
    const z = this.zoom, wave = this.wave || rate * WIDE / WAVES;
    const span = rate * WIDE * Math.pow(WAVES * wave / (rate * WIDE), z), blur = Math.max(0.5, span / N / 2, z * wave / 40);

    const layers = z > 0.05 ? LAYERS : 1, reach = Math.ceil(span + (layers - 1) * wave + 0.03 * rate + 2 * blur + 4);
    const from = Math.floor(end) - reach, x = sound.read(from, reach);
    // Sums up to each sample give the average of any stretch, also between samples.
    const sum = new Float64Array(reach + 1);
    let mean = 0;
    for (let i = 0; i < reach; i++) mean += x[i] / reach;
    for (let i = 0; i < reach; i++) sum[i + 1] = sum[i] + x[i] - mean;
    const upTo = (p) => { if (p <= 0) return 0; if (p >= reach) return sum[reach]; const i = Math.floor(p); return sum[i] + (sum[i + 1] - sum[i]) * (p - i); };
    const level = (p, h) => (upTo(p + h) - upTo(p - h)) / (2 * h);

    const last = end - blur - 1;
    if (z > 0.05) {
      if (!(this.at <= last && this.at > last - rate)) this.at = last;
      this.at += Math.floor((last - this.at) / wave) * wave;
    } else {
      // Start where the sound rises through the middle, which calms the picture.
      this.at = last;
      const h = rate * 0.001;
      for (let p = last - h, q = last - 0.025 * rate; p > q; p -= 4) if (level(p - from, h) >= 0 && level(p - 4 - from, h) < 0) { this.at = p; break; }
    }

    let peak = 1e-6;
    for (let i = 0; i < N; i++) {
      const p = this.at - from - i / (N - 1) * span;
      let v = level(p, blur), w = 1;
      for (let k = 1; k < layers; k++) { v += z * level(p - k * wave, blur); w += z; }
      y[i] = v / w;
      peak = Math.max(peak, Math.abs(y[i]));
    }
    // A note fills the height. Silence is only magnified so far.
    const goal = Math.min(1 / peak, 500) * (0.55 + 0.45 * z);
    this.gain *= Math.pow(goal / this.gain, 1 - Math.exp(-dt * (goal < this.gain ? 25 : 5)));
    for (let i = 0; i < N; i++) y[i] = Math.max(-1, Math.min(1, y[i] * this.gain));
    return y;
  }
}
