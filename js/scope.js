/*
 * The scope behind the dial of the tuner. With a note it zooms in on one wave of the sound
 * and holds on to its peak. Each moment adds a row, which stays where it is drawn: in the
 * middle when the note is in tune, to the right when it is sharp and to the left when it
 * is flat.
 *
 * What does not repeat has no wave to show: an attack, a breath, noise. Drawn as a wave it
 * would be a dash here and there, in other places in each row. It is a soft mist instead,
 * as strong as the sound is loud, and the wave comes up out of it as the sound gets regular.
 *
 * Nothing in here knows about the screen, so it runs in the tests as well.
 */
const LAYERS = 3;      // waves laid over each other, so that a row is the note and not its noise
const KEEP = 12;       // seconds of rows
const RECENT = 0.03;   // seconds of sound that the mist is measured over

const smooth = (x) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };

export class Scope {
  constructor(points) {
    this.points = points;
    this.part = 0.7;        // of the width that one wave takes
    this.at = -1;           // the sample in the middle of the last row
    this.show = 0;          // how far the wave is up, 0 to 1
    this.mist = 0;          // how loud everything is, 0 to 1
    this.note = null;       // the last one
    this.gain = 1;
    this.time = 0;
    this.rows = [];         // { time, cents, midi, y, mist }, the newest last; y from −1 to 1
  }

  // sound: { rate, read(from, count) }; end: the newest sample to show; dt: seconds since
  // the last row. note: null, or { f, cents, midi }.
  update(dt, sound, end, note) {
    const rate = sound.rate, N = this.points, y = new Float32Array(N);
    // When a note stops, its wave is followed for the moment in which it fades.
    if (note) this.note = note; else if (this.show < 0.02) { this.show = 0; this.note = null; this.at = -1; }
    const held = this.note, wave = held ? rate / held.f : 0, span = wave / this.part;
    const blur = Math.max(0.5, span / N / 2), last = end - blur - 1 - span / 2;

    const reach = Math.ceil(Math.max(rate * RECENT, span + (LAYERS + 1) * wave + 2 * blur + 6)), from = Math.floor(end) - reach, x = sound.read(from, reach);
    // Sums up to each sample give the average of any stretch, also between samples.
    const sum = new Float64Array(reach + 1);
    let mean = 0, power = 0;
    for (let i = 0; i < reach; i++) mean += x[i] / reach;
    for (let i = 0; i < reach; i++) sum[i + 1] = sum[i] + x[i] - mean;
    const recent = Math.round(rate * RECENT);
    for (let i = reach - recent; i < reach; i++) power += (x[i] - mean) * (x[i] - mean) / recent;
    const loud = smooth((10 * Math.log10(power + 1e-12) + 62) / 45);
    this.mist += (loud - this.mist) * (1 - Math.exp(-dt * (loud > this.mist ? 14 : 5)));
    this.time += dt;
    const row = { time: this.time, cents: held ? held.cents : 0, midi: held ? held.midi : null, y: y, mist: this.mist };
    this.rows.push(row);
    while (this.rows[0].time < this.time - KEEP) this.rows.shift();
    if (!held) return y;

    const upTo = (p) => { if (p <= 0) return 0; if (p >= reach) return sum[reach]; const i = Math.floor(p); return sum[i] + (sum[i + 1] - sum[i]) * (p - i); };
    const one = (p) => (upTo(p - from + blur) - upTo(p - from - blur)) / (2 * blur);
    const level = (p) => { let v = 0; for (let k = 0; k < LAYERS; k++) v += one(p - k * wave); return v / LAYERS; };

    let at = last;
    // The same peak one or more waves on. Another one has to be clearly higher.
    const near = this.at < 0 || last - this.at > rate / 4 || last < this.at ? 0 : 1;
    const guess = near ? this.at + Math.floor((last - this.at) / wave) * wave : last - wave / 2;
    let best = -Infinity;
    for (let k = -48; k <= 48; k++) {
      const p = guess + k / 96 * wave, v = level(p) - near * Math.abs(k) / 48 * 0.5 / this.gain;
      if (p <= last && v > best) { best = v; at = p; }
    }
    this.at = at;

    // How well each wave is like the one before it.
    let both = 0, all = 1e-12;
    for (let i = 0; i < 64; i++) { const p = at + (0.5 - i / 64) * wave, a = one(p), b = one(p - wave); both += 2 * a * b; all += a * a + b * b; }
    const goalShow = note ? smooth((both / all - 0.45) / 0.45) : 0;
    this.show += (goalShow - this.show) * (1 - Math.exp(-dt * (goalShow > this.show ? 10 : 6)));

    let peak = 1e-6;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1) - 0.5;
      y[i] = level(at - u * span) * (1 - smooth((Math.abs(u) / this.part - 0.38) / 0.14));
      peak = Math.max(peak, Math.abs(y[i]));
    }
    // Silence is only magnified so far.
    const goal = Math.min(1 / peak, 500);
    this.gain *= Math.pow(goal / this.gain, 1 - Math.exp(-dt * (goal < this.gain ? 25 : 5)));
    for (let i = 0; i < N; i++) y[i] = Math.max(-1, Math.min(1, y[i] * this.gain)) * this.show;
    return y;
  }
}
