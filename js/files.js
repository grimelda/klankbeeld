/* File names, WAV, MP3 with album art, and the picture that goes with a sound. */
import { t } from './i18n.js';
import { appName } from './i18n.js';
import { Take, analyse } from './take.js';
import { analysisConfig, settings } from './settings.js';
import { getPalette, colourAt, css, makeLut } from './palettes.js';
import { paintBlock, xAt } from './render.js';

const KB = self.KB;
const two = (n) => (n < 10 ? '0' : '') + n;

export const LABELS = ['Speech', 'Journal', 'Live music', 'Song take', 'Measurement'];

/* ---------- Names ---------- */

export const clean = (s) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/\.+$/, '');

const stamp = (t) => Math.floor(t / 60) + 'm' + two(Math.floor(t % 60));

// Klankbeeld 2026-12-25 12.36 Kitchen speaker 0m42-0m58
export function fileName(started, title, section) {
  const d = started;
  return [appName(), d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()), two(d.getHours()) + '.' + two(d.getMinutes()),
    clean(title || ''), section ? stamp(section[0]) + '-' + stamp(section[1]) : ''].filter(Boolean).join(' ');
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/* ---------- WAV ---------- */

const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u32le = (n) => new Uint8Array([n & 255, n >> 8 & 255, n >> 16 & 255, n >>> 24]);
const u16le = (n) => new Uint8Array([n & 255, n >> 8 & 255]);
// Plain ASCII JSON, so no other program trips over it.
const packNotes = (notes) => ascii(JSON.stringify(notes).replace(/[\u007f-\uffff]/g, (c) => '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4)));

// Our notes sit in a chunk of their own after the sound; other players skip it.
export async function makeWav(source, notes, progress) {
  const extra = packNotes(notes), pad = extra.length % 2, bytes = source.length * 2, parts = [];
  parts.push(ascii('RIFF'), u32le(36 + bytes + 8 + extra.length + pad), ascii('WAVEfmt '), u32le(16), u16le(1), u16le(1),
    u32le(source.rate), u32le(source.rate * 2), u16le(2), u16le(16), ascii('data'), u32le(bytes));
  const step = source.rate * 10;
  for (let i = 0; i < source.length; i += step) {
    const x = await source.read(i, step), y = new Int16Array(x.length);
    for (let j = 0; j < x.length; j++) y[j] = Math.max(-32768, Math.min(32767, Math.round(x[j] * 32767)));
    parts.push(new Blob([y]));
    if (progress) progress(i / source.length);
  }
  parts.push(ascii('klnk'), u32le(extra.length), extra, new Uint8Array(pad));
  return new Blob(parts, { type: 'audio/wav' });
}

/* ---------- MP3 ---------- */

function encodeMp3(source, bitrate, progress) {
  return new Promise((resolve, reject) => {
    const w = new Worker('js/encode-worker.js'), parts = [], step = source.rate * 5;
    let at = 0;
    const next = async () => {
      if (at >= source.length) { w.postMessage({ type: 'end' }); return; }
      const x = await source.read(at, step);
      at += step;
      if (progress) progress(Math.min(1, at / source.length));
      w.postMessage({ type: 'pcm', samples: x }, [x.buffer]);
    };
    const fail = (e) => { w.terminate(); reject(e); };
    w.onerror = (e) => fail(new Error(e.message || t('The MP3 encoder could not start')));
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'error') { fail(new Error(m.message)); return; }
      if (m.parts) m.parts.forEach((p) => parts.push(p));
      if (m.type === 'done') { w.terminate(); resolve(parts); } else next().catch(fail);
    };
    w.postMessage({ type: 'start', rate: source.rate, bitrate: bitrate });
  });
}

function frame(id, chunks) {
  const size = chunks.reduce((n, c) => n + c.length, 0);
  return [ascii(id), new Uint8Array([size >>> 24, size >> 16 & 255, size >> 8 & 255, size & 255, 0, 0])].concat(chunks);
}
function textFrame(id, s) {
  const u = new Uint8Array(3 + s.length * 2);
  u.set([1, 0xff, 0xfe]);
  for (let i = 0; i < s.length; i++) { u[3 + 2 * i] = s.charCodeAt(i) & 255; u[4 + 2 * i] = s.charCodeAt(i) >> 8; }
  return frame(id, [u]);
}

// ID3v2.3 tag: title, date, cover picture, and our notes in a private field.
export function makeTag(title, date, jpeg, notes) {
  const frames = [].concat(
    textFrame('TIT2', title), textFrame('TPE1', appName()), textFrame('TSSE', 'Klankbeeld, LAME'),
    frame('TYER', [ascii('\0' + date.getFullYear())]), frame('TDAT', [ascii('\0' + two(date.getDate()) + two(date.getMonth() + 1))]),
    jpeg ? frame('APIC', [ascii('\0image/jpeg\0\x03\0'), jpeg]) : [],
    frame('PRIV', [ascii('klankbeeld\0'), packNotes(notes)]));
  const size = frames.reduce((n, c) => n + c.length, 0);
  return [ascii('ID3'), new Uint8Array([3, 0, 0, size >> 21 & 127, size >> 14 & 127, size >> 7 & 127, size & 127])].concat(frames);
}

/* ---------- Reading our notes back ---------- */

// Finds the notes in an MP3 or WAV made by Klankbeeld, or null.
export function readNotes(buffer) {
  const b = new Uint8Array(buffer), v = new DataView(buffer);
  const word = (p, n) => String.fromCharCode.apply(null, b.subarray(p, p + n));
  const parse = (from, to) => {
    let s = '';
    for (let i = from; i < to; i += 8192) s += word(i, Math.min(8192, to - i));
    try { return JSON.parse(s); } catch (e) { return null; }
  };
  if (b.length < 20) return null;
  if (word(0, 3) === 'ID3' && b[3] === 3) {
    const end = Math.min(b.length, 10 + (b[6] << 21 | b[7] << 14 | b[8] << 7 | b[9]));
    for (let p = 10; p + 10 < end && b[p];) {
      const size = v.getUint32(p + 4);
      if (word(p, 4) === 'PRIV' && word(p + 10, 11) === 'klankbeeld\0') return parse(p + 21, Math.min(end, p + 10 + size));
      p += 10 + size;
    }
  } else if (word(0, 4) === 'RIFF') {
    for (let p = 12; p + 8 <= b.length;) {
      const size = v.getUint32(p + 4, true);
      if (word(p, 4) === 'klnk') return parse(p + 8, Math.min(b.length, p + 8 + size));
      p += 8 + size + size % 2;
    }
  }
  return null;
}

/* ---------- The picture ---------- */

const jpegOrPng = (canvas, type) => new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(t('The picture could not be made')))), type, 0.92));

/*
 * The colour curve that suits a finished take: its quiet parts dark but visible,
 * its loudest sound bright. One curve for the whole take, so nothing jumps.
 */
export function fitLook(take) {
  const all = [];
  let loud = 0;
  take.segs.forEach((s) => {
    const step = Math.max(1, Math.floor((s.count - s.first) / 120)), F = s.layout.freqs;
    for (let i = s.first; i < s.count; i += step) {
      const r = Take.row(s, i);
      for (let b = 0; b < F.length; b += 3) { const v = r[0][r[1] + b]; if (F[b] < 30 || v < 10) continue; all.push(v); if (v > loud) loud = v; }
    }
  });
  if (!all.length) return { mid: -80, width: 16 };
  all.sort((a, b) => a - b);
  const quiet = KB.toDb(all[Math.floor(all.length * 0.4)]), width = Math.min(18, Math.max(9, (KB.toDb(loud) - quiet) / 4.2));
  return { mid: quiet + 1.5 * width, width: width };
}

/*
 * Draws a source as a picture. The sound is analysed afresh, so the result does
 * not depend on how the screen happened to be zoomed.
 */
export async function drawPicture(source, o, progress) {
  const c = analysisConfig(source.rate), seconds = source.length / source.rate;
  const canvas = document.createElement('canvas');
  canvas.width = o.width; canvas.height = o.height;
  const m = Math.round(Math.min(o.width, o.height * 1.2) / 28), head = m * 2.4, foot = m * 1.8, side = m * 3, plot = document.createElement('canvas');
  plot.width = Math.round(o.width - side); plot.height = Math.round(o.height - head - foot);
  c.hop = Math.max(32, Math.min(c.hop * 50, Math.round(source.length / plot.width)));
  c.hop = Math.max(c.hop, Math.round(source.rate * 0.005));
  c.maxBlocks = 16;
  const take = new Take(source.rate);
  await analyse(source, take, c, progress).done;
  const palette = getPalette(settings.palette), l = fitLook(take);
  const linear = settings.scale === 'linear', view = { f0: linear ? 0 : settings.low, f1: Math.min(settings.high, source.rate / 2), linear: linear };
  paintBlock(plot, take, view, 0, Math.max(0.01, take.end), makeLut(palette, { mid: l.mid - settings.brightness, width: l.width / settings.contrast }), settings.sharpness, true);

  const ctx = canvas.getContext('2d'), ink = css(colourAt(palette, 1)), dim = css(colourAt(palette, 1), 0.6);
  ctx.fillStyle = css(colourAt(palette, 0));
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(plot, side, head);
  const font = (w, s) => { ctx.font = `${w} ${Math.round(s)}px -apple-system, Roboto, "Segoe UI", system-ui, sans-serif`; };
  ctx.textBaseline = 'middle';
  font(600, m * 0.85); ctx.fillStyle = ink; ctx.fillText(fit(ctx, o.title, o.width * 0.62), side, head / 2);
  font(400, m * 0.6); ctx.fillStyle = dim; ctx.textAlign = 'right'; ctx.fillText(o.caption, o.width - m, head / 2);
  // It reads like writing: time to the right, high notes at the top.
  (linear ? [2000, 5000, 10000, 15000] : [50, 100, 200, 500, 1000, 2000, 5000, 10000]).forEach((f) => {
    if (f >= view.f1) return;
    const y = head + plot.height * (1 - xAt(view, f));
    ctx.fillStyle = dim;
    ctx.fillRect(side - m * 0.3, y, m * 0.25, Math.max(1, m / 20));
    ctx.fillText(f >= 1000 ? f / 1000 + 'k' : String(f), side - m * 0.5, y);
  });
  ctx.fillText('Hz', side - m * 0.5, head / 2);
  ctx.textAlign = 'center';
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200].find((s) => seconds / s <= 10) || 3600;
  for (let t = step; t < seconds - step * 0.2; t += step) {
    const x = side + plot.width * t / seconds;
    ctx.fillStyle = dim;
    ctx.fillRect(x, o.height - foot, Math.max(1, m / 20), m * 0.3);
    ctx.fillText(step < 1 ? t.toFixed(1) + ' s' : Math.floor(t / 60) + ':' + two(Math.floor(t % 60)), x, o.height - foot / 2 + m * 0.1);
  }
  return canvas;
}
function fit(ctx, s, width) {
  if (ctx.measureText(s).width <= width) return s;
  while (s.length > 1 && ctx.measureText(s + '…').width > width) s = s.slice(0, -1);
  return s + '…';
}

/* ---------- Saving ---------- */

/*
 * what: { source, started, title, section, bookmarks }. Returns [{ name, blob }].
 * progress(part, 0 to 1) reports on the way.
 */
export async function save(what, format, progress) {
  const name = fileName(what.started, what.title, what.section), src = what.source, seconds = src.length / src.rate;
  const title = what.title || name.slice(appName().length + 1);
  const notes = {
    app: 'Klankbeeld', version: 1, title: what.title || '', started: what.started.toISOString(), bookmarks: what.bookmarks || [],
    settings: ['fftSize', 'decimations', 'window', 'interval', 'scale', 'a4', 'palette'].reduce((o, k) => { o[k] = settings[k]; return o; }, {})
  };
  const d = what.started, caption = d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '  ' + two(d.getHours()) + ':' + two(d.getMinutes()) + '  ' + stamp(seconds) + 's';
  const picture = (w, h) => drawPicture(src, { width: w, height: h, title: title, caption: caption }, (p) => progress('Drawing the waterfall', p));

  if (format === 'mp3') {
    const art = new Uint8Array(await new Response(await jpegOrPng(await picture(1200, 1200), 'image/jpeg')).arrayBuffer());
    const sound = await encodeMp3(src, 192, (p) => progress('Making the MP3', p));
    return [{ name: name + '.mp3', blob: new Blob(makeTag(title, d, art, notes).concat(sound), { type: 'audio/mpeg' }) }];
  }
  const canvas = await picture(Math.round(Math.min(6000, Math.max(1920, seconds * 60))), 1200);
  const jpg = format === 'wav-jpg';
  return [
    { name: name + '.wav', blob: await makeWav(src, notes, (p) => progress('Writing the sound', p)) },
    { name: name + (jpg ? '.jpg' : '.png'), blob: await jpegOrPng(canvas, jpg ? 'image/jpeg' : 'image/png') }
  ];
}
