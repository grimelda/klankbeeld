/*
 * Colour palettes. Each is a handful of hand-picked colours; the steps between
 * them are blended in the OKLab colour space and spaced by their lightness, so
 * twice as loud always looks like the same step brighter.
 */

export const PALETTES = [
  // In the first three the colour follows the pitch: low notes take the start of `pitch`,
  // high notes the end. The stops only dress the buttons. Viridis and Plasma are the scales
  // of matplotlib (public domain, CC0).
  { id: 'viridis', name: 'Viridis', byPitch: true, note: '#ffffff', pitch: ['#440154', '#482576', '#414487', '#355f8d', '#2a788e', '#21918c', '#22a884', '#42be71', '#7ad151', '#bddf26', '#fde725'],
    stops: ['#030106', '#440154', '#482576', '#414487', '#355f8d', '#2a788e', '#21918c', '#22a884', '#42be71', '#7ad151', '#bddf26', '#fde725', '#fffff2'] },
  { id: 'plasma', name: 'Plasma', byPitch: true, note: '#ffffff', pitch: ['#0d0887', '#43039e', '#6a00a8', '#8f0da4', '#b12a90', '#cc4778', '#e16462', '#f1834c', '#fca636', '#fcce25', '#f0f921'],
    stops: ['#020106', '#0d0887', '#43039e', '#6a00a8', '#8f0da4', '#b12a90', '#cc4778', '#e16462', '#f1834c', '#fca636', '#fcce25', '#f0f921', '#fffff2'] },
  { id: 'spectrum', name: 'Synesthesia', note: '#ffffff', byPitch: true, stops: ['#020206', '#12123a', '#2b3fa8', '#4b8cf2', '#9fd8f5', '#ffffff'] },
  { id: 'deep-water', name: 'Deep water', note: '#ffb870', stops: ['#04070e', '#0a1c36', '#0d4562', '#1b8488', '#7acbab', '#f4f7dc'] },
  { id: 'ember', name: 'Ember', note: '#86dcea', stops: ['#090506', '#320c1c', '#80182c', '#d04e2b', '#f4a347', '#fff2d2'] },
  { id: 'aurora', name: 'Aurora', note: '#ffa3b1', stops: ['#05060f', '#1d1b48', '#23587a', '#2f9f80', '#a4da7c', '#fbfbda'] },
  { id: 'dusk', name: 'Dusk', note: '#8fdaea', stops: ['#07060f', '#221843', '#66296b', '#bc496b', '#ef9071', '#fdeac8'] },
  { id: 'delft', name: 'Delft', note: '#ffc670', stops: ['#040812', '#0e2256', '#224da3', '#6a91d4', '#c0d4ee', '#fcfbf6'] },
  { id: 'orchid', name: 'Orchid', note: '#a9e6b4', stops: ['#08060d', '#2a113d', '#66297d', '#b159a8', '#e9a4be', '#fff1ed'] },
  { id: 'moss', name: 'Moss', note: '#ffa585', stops: ['#060807', '#152719', '#365439', '#7c9a50', '#d2c67f', '#faf6e3'] },
  { id: 'copper', name: 'Copper and patina', note: '#8fdcff', stops: ['#06090a', '#122d33', '#2c6866', '#889578', '#dba06f', '#fce8d2'] },
  { id: 'moonlight', name: 'Moonlight', note: '#ffc670', stops: ['#060709', '#22262e', '#535a6a', '#939bab', '#f8f9fb'] },
  { id: 'ink', name: 'Ink on paper', note: '#b8380c', light: true, stops: ['#f7f1e5', '#dccdb6', '#ab918a', '#5d587b', '#242a52', '#0a0c1e'] },
  { id: 'cyanotype', name: 'Cyanotype', note: '#b03a0a', light: true, stops: ['#f2f6f5', '#b7d2dc', '#679dbc', '#285d92', '#0d2852'] }
];

export function getPalette(id) {
  return PALETTES.find((p) => p.id === id) || PALETTES[0];
}

const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const toGamma = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

function hexToLab(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = toLinear((n >> 16) / 255), g = toLinear(((n >> 8) & 255) / 255), b = toLinear((n & 255) / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function labToRgb(L, a, b) {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
    .map((v) => Math.round(255 * Math.min(1, Math.max(0, toGamma(v)))));
}

const cache = {};

// [r, g, b] at position 0 (silent) to 1 (loudest).
export function colourAt(palette, x) {
  const labs = cache[palette.id] || (cache[palette.id] = palette.stops.map(hexToLab));
  const first = labs[0][0], range = labs[labs.length - 1][0] - first;
  const L = first + Math.min(1, Math.max(0, x)) * range;
  let i = 0;
  while (i < labs.length - 2 && (labs[i + 1][0] - L) * range < 0) i++;
  const p = labs[i], q = labs[i + 1], t = (L - p[0]) / (q[0] - p[0]);
  return labToRgb(L, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t);
}

export const css = (rgb, alpha) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha === undefined ? 1 : alpha})`;

export const LUT_SIZE = 1024;
const MIN = -127.5;

/*
 * From level to brightness, like the log curve of a film camera or a compressor:
 * steepest around `mid`, with a long toe and shoulder. A part of it always rises
 * evenly from silence to full scale, so however high the contrast, quiet sound keeps
 * its colour and loud sound its detail.
 */
const STEEP = 0.62;
export function tone(db, look) {
  const s = (d) => 1 / (1 + Math.exp(-(d - look.mid) / look.width));
  const a = s(MIN), b = s(0), even = (db - MIN) / -MIN;
  return Math.pow(Math.max(0, (1 - STEEP) * even + STEEP * (s(db) - a) / (b - a)), 1.2);
}

/* ---------- Colour by pitch ---------- */

export const HUES = 128;
const LOW = 30, HIGH = 16000;
// Hue in degrees, from violet lows by way of blue, green and yellow to red highs.
const WHEEL = [308, 288, 266, 244, 210, 170, 144, 122, 108, 98, 84, 54, 26];

// Which of the hues belongs to a frequency. A pitch keeps its colour at any zoom.
export function hueOf(f) {
  return Math.round(Math.min(1, Math.max(0, Math.log(Math.max(1, f) / LOW) / Math.log(HIGH / LOW))) * (HUES - 1));
}

const inside = (L, a, b) => {
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].every((v) => v > -1e-6 && v < 1.0001);
};

const STEPS = 256;
const wheels = {};

// The strongest colour the screen can show at lightness L in a given direction.
function strongest(L, ca, sa) {
  let lo = 0, hi = 0.4;
  for (let k = 0; k < 11; k++) { const c = (lo + hi) / 2; if (L > 0.01 && inside(L, c * ca, c * sa)) lo = c; else hi = c; }
  return lo;
}

/*
 * For each pitch a path from black, through its own colour, to white. Lightness
 * rises all the way, so louder is always lighter, whatever the pitch. Dark colours
 * are lifted part of the way to an even lightness, or loud bass would stay dark.
 */
function pitchColours(palette) {
  if (wheels[palette.id]) return wheels[palette.id];
  const wheel = wheels[palette.id] = new Uint8Array(HUES * STEPS * 3), labs = palette.pitch && palette.pitch.map(hexToLab);
  const between = (list, h) => { const w = h / (HUES - 1) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(w)); return [list[i], list[i + 1], w - i]; };
  for (let h = 0; h < HUES; h++) {
    let angle, middle, own = 0;
    const limit = [];
    if (labs) {
      const [p, q, t] = between(labs, h), L = p[0] + (q[0] - p[0]) * t, A = p[1] + (q[1] - p[1]) * t, B = p[2] + (q[2] - p[2]) * t;
      angle = Math.atan2(B, A);
      middle = 0.64 + 0.5 * (L - 0.64);
      own = Math.hypot(A, B) * Math.max(1, middle / L); // as saturated as the original
    } else { const [p, q, t] = between(WHEEL, h); angle = (p + (q - p) * t) * Math.PI / 180; }
    const ca = Math.cos(angle), sa = Math.sin(angle);
    let full = 0.5, chroma = 0;
    for (let k = 0; k <= 40; k++) { const c = strongest(k / 40, ca, sa); limit.push(c); if (c > chroma) { chroma = c; full = k / 40; } }
    if (!labs) middle = 0.6 + 0.45 * (full - 0.6);
    for (let n = 0; n < STEPS; n++) {
      // White is kept for the loudest quarter.
      const x = n / (STEPS - 1), over = Math.max(0, (x - 0.76) / 0.24);
      const L = over ? middle + (1 - middle) * over : 0.06 + (middle - 0.06) * Math.pow(x / 0.76, 1.15);
      const at = Math.min(39.999, L * 40), room = limit[Math.floor(at)] * (1 - at % 1) + limit[Math.floor(at) + 1] * (at % 1);
      const c = labs ? Math.min(room, own * Math.min(1, L / middle) * (1 - over)) : room * 0.88 * Math.min(1, 0.45 + x) * (1 - 0.25 * over);
      wheel.set(labToRgb(L, c * ca, c * sa), (h * STEPS + n) * 3);
    }
  }
  // The screen's range has a sharp corner at blue; averaging neighbours rounds it off.
  const row = STEPS * 3, raw = wheel.slice();
  for (let i = 0; i < raw.length; i++) {
    let sum = 0, count = 0;
    for (let d = -2; d <= 2; d++) { const j = i + d * row; if (j >= 0 && j < raw.length) { sum += raw[j]; count++; } }
    wheel[i] = Math.round(sum / count);
  }
  return wheel;
}

// The palette as a small round wheel, for buttons.
export function wheelOf(p) {
  const round = p.byPitch ? [40, 120, 300, 800, 2000, 5000, 12000, 40].map((f) => pitchColour(p, f, 0.6)) : [0.2, 0.4, 0.6, 0.8, 0.95, 0.2].map((x) => colourAt(p, x));
  return 'conic-gradient(' + round.map((c) => css(c)).join(',') + ')';
}

// Colour of a frequency at position x, for lines and names.
export function pitchColour(palette, f, x) {
  if (!palette.byPitch) return colourAt(palette, x);
  const at = (hueOf(f) * STEPS + Math.round(x * (STEPS - 1))) * 3;
  return Array.from(pitchColours(palette).subarray(at, at + 3));
}

/*
 * Turns stored levels (0 to 255) into pixels. look: { mid, width } in dB. With
 * colour by pitch it holds one row of LUT_SIZE for each hue, otherwise just one.
 */
export function makeLut(palette, look) {
  const hues = palette.byPitch ? HUES : 1, lut = new Uint32Array(LUT_SIZE * hues), all = hues > 1 ? pitchColours(palette) : null;
  for (let i = 0; i < LUT_SIZE; i++) {
    const x = tone(MIN - MIN * i / (LUT_SIZE - 1), look);
    if (!all) { const c = colourAt(palette, x); lut[i] = (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0; continue; }
    const p = x * (STEPS - 1), n = Math.min(STEPS - 2, Math.floor(p)), u = p - n;
    for (let h = 0; h < hues; h++) {
      const o = (h * STEPS + n) * 3, mix = (k) => Math.round(all[o + k] + (all[o + k + 3] - all[o + k]) * u);
      lut[h * LUT_SIZE + i] = (255 << 24 | mix(2) << 16 | mix(1) << 8 | mix(0)) >>> 0;
    }
  }
  return lut;
}
