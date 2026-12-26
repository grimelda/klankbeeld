/* Runs the analysis away from the screen, for the microphone and for files. */
'use strict';
importScripts('dsp.js', 'music.js');

let analyzer = null, music = null, seg = 0, busy = 0, heard = 0, skip = 0;

self.onmessage = function (e) {
  const m = e.data;
  if (m.type === 'start') {
    analyzer = new KB.Analyzer(m.config);
    music = new KB.Music(m.config);
    seg = m.seg;
    skip = m.skip || 0; // rows that only warm up the long bass windows
    busy = heard = 0;
    return;
  }
  if (m.type !== 'pcm' || !analyzer) return;

  const begin = performance.now(), bins = analyzer.layout.bins;
  const max = Math.ceil(m.samples.length / analyzer.config.hop) + 1;
  const rows = new Uint8Array(max * bins);
  const peaks = [], marks = [], song = [], late = (analyzer.config.lead || 0) / analyzer.config.rate;
  let count = 0;
  analyzer.process(m.samples, function (bytes, p, k) {
    if (skip > 0) { skip--; return; }
    rows.set(bytes, count++ * bins);
    peaks.push(new Float32Array(p));
    for (let i = 0; i < k.length; i++) marks.push(k[i]);
  });
  // The rows of finished sound run `late` behind; what music finds is put on their clock.
  music.alone = analyzer.tracker.alone === undefined ? -9 : analyzer.tracker.alone - late;
  music.push(m.samples, function (kind, a) {
    if (kind !== 'note') { song.push({ kind: kind, t: a[0] + late, value: a[1] }); return; }
    // The name of a short note goes beside its later part, that of a long one travels along.
    // Overtones are named once.
    const long = !a[5] && a[4] - a[3] >= 3;
    marks.push(a[0], a[1], a[2], long ? 2 : 1, a[3] + late, a[5] ? 2 : 1, 1, (long ? a[4] : a[3] + 0.6 * Math.min(2, a[4] - a[3])) + late);
  });
  busy += performance.now() - begin;
  heard += m.samples.length / analyzer.config.rate * 1000;
  const load = heard > 0 ? busy / heard : 0;
  if (heard > 2000) { busy /= 2; heard /= 2; }
  const out = count === max ? rows : rows.slice(0, count * bins);
  self.postMessage({ type: 'rows', seg: seg, count: count, rows: out, peaks: peaks, marks: marks, song: song,
    samples: m.samples.length, load: load }, [out.buffer]);
};
