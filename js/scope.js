/*
 * The scope behind the dial of the tuner. Without a note it shows the bare sound of the
 * last moment. With a note it zooms in on one wave of it and holds the peak in the middle.
 * Each moment adds a row, and older rows are shifted by how far the note was off since:
 * the tail hangs straight down when it is in tune, to the right when it is sharp and to
 * the left when it is flat, further the more it is off.
 *
 * Nothing in here knows about the screen, so it runs in the tests as well.
 */
const WIDE = 0.06;     // seconds across without a note
const LEAN = 0.0125;   // waves that the tail moves in a second, for each cent
const LAYERS = 3;      // waves laid over each other, so that a row is the note and not its noise
const KEEP = 12;       // seconds of rows

const smooth = (x) => { const v = Math.max(0, Math.min(1, x)); return v * v * (3 - 2 * v); };

export class Scope {
  constructor(points) {
    this.points = points;
    this.part = 0.7;        // of the width that one wave takes
    this.at = -1;           // the sample in the middle of the last row
    this.zoom = 0;          // 0: the bare sound, 1: the note
    this.wave = 0;          // samples in one wave
    this.gain = 1;
    this.time = 0;
    this.lean = 0;          // how far a note has run since the start, in waves
    this.rows = [];         // { time, lean, midi, y }, the newest last; y from −1 to 1
  }

  // sound: { rate, read(from, count) }; end: the newest sample to show; dt: seconds since
  // the last row. note: null, or { f, cents, midi }.
  update(dt, sound, end, note) {
    const rate = sound.rate, N = this.points, y = new Float32Array(N);
    if (note) this.wave = rate / note.f;
    this.zoom += ((note ? 1 : 0) - this.zoom) * (1 - Math.exp(-dt * (note ? 7 : 4)));
    if (!note && this.zoom < 0.02) this.zoom = 0;
    const z = this.zoom, wave = this.wave || rate * WIDE, span = rate * WIDE * Math.pow(wave / this.part / (rate * WIDE), z);
    const blur = Math.max(0.5, span / N / 2), last = end - blur - 1 - span / 2;

    const reach = Math.ceil(span + (LAYERS + 1) * wave + 2 * blur + 6), from = Math.floor(end) - reach, x = sound.read(from, reach);
    // Sums up to each sample give the average of any stretch, also between samples.
    const sum = new Float64Array(reach + 1);
    let mean = 0;
    for (let i = 0; i < reach; i++) mean += x[i] / reach;
    for (let i = 0; i < reach; i++) sum[i + 1] = sum[i] + x[i] - mean;
    const upTo = (p) => { if (p <= 0) return 0; if (p >= reach) return sum[reach]; const i = Math.floor(p); return sum[i] + (sum[i + 1] - sum[i]) * (p - i); };
    const one = (p) => (upTo(p - from + blur) - upTo(p - from - blur)) / (2 * blur);
    const level = (p) => { let v = one(p), n = 1; if (z > 0.05) for (let k = 1; k < LAYERS; k++) { v += z * one(p - k * wave); n += z; } return v / n; };

    let at = last;
    if (note) {
      // The same peak one or more waves on. Another one has to be clearly higher.
      const near = this.at < 0 || last - this.at > rate / 4 || last < this.at ? 0 : 1;
      const guess = near ? this.at + Math.floor((last - this.at) / wave) * wave : last - wave / 2;
      let best = -Infinity;
      for (let k = -48; k <= 48; k++) {
        const p = guess + k / 96 * wave, v = level(p) - near * Math.abs(k) / 48 * 0.5 / this.gain;
        if (p <= last && v > best) { best = v; at = p; }
      }
    }
    this.at = note ? at : -1;

    let peak = 1e-6;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1) - 0.5;
      y[i] = level(at - u * span) * (1 - z * smooth((Math.abs(u) / this.part - 0.38) / 0.14));
      peak = Math.max(peak, Math.abs(y[i]));
    }
    // Silence is only magnified so far.
    const goal = Math.min(1 / peak, 500);
    this.gain *= Math.pow(goal / this.gain, 1 - Math.exp(-dt * (goal < this.gain ? 25 : 5)));
    for (let i = 0; i < N; i++) y[i] = Math.max(-1, Math.min(1, y[i] * this.gain));

    this.time += dt;
    if (note) this.lean += Math.max(-50, Math.min(50, note.cents)) * LEAN * dt;
    this.rows.push({ time: this.time, lean: this.lean, midi: note ? note.midi : null, y: y });
    while (this.rows[0].time < this.time - KEEP) this.rows.shift();
    return y;
  }

  // How far a row is to the right of the middle, as a part of the width.
  shift(row) { return (this.lean - row.lean) * this.part; }
}
