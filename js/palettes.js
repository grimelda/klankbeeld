/*
 * Colour palettes. Each is a handful of hand-picked colours; the steps between
 * them are blended in the OKLab colour space and spaced by their lightness, so
 * twice as loud always looks like the same step brighter.
 */

export const PALETTES = [
  { id: 'deep-water', name: 'Deep water', stops: ['#04070e', '#0a1c36', '#0d4562', '#1b8488', '#7acbab', '#f4f7dc'] },
  { id: 'ember', name: 'Ember', stops: ['#090506', '#320c1c', '#80182c', '#d04e2b', '#f4a347', '#fff2d2'] },
  { id: 'aurora', name: 'Aurora', stops: ['#05060f', '#1d1b48', '#23587a', '#2f9f80', '#a4da7c', '#fbfbda'] },
  { id: 'dusk', name: 'Dusk', stops: ['#07060f', '#221843', '#66296b', '#bc496b', '#ef9071', '#fdeac8'] },
  { id: 'delft', name: 'Delft', stops: ['#040812', '#0e2256', '#224da3', '#6a91d4', '#c0d4ee', '#fcfbf6'] },
  { id: 'orchid', name: 'Orchid', stops: ['#08060d', '#2a113d', '#66297d', '#b159a8', '#e9a4be', '#fff1ed'] },
  { id: 'moss', name: 'Moss', stops: ['#060807', '#152719', '#365439', '#7c9a50', '#d2c67f', '#faf6e3'] },
  { id: 'copper', name: 'Copper and patina', stops: ['#06090a', '#122d33', '#2c6866', '#889578', '#dba06f', '#fce8d2'] },
  { id: 'moonlight', name: 'Moonlight', stops: ['#060709', '#22262e', '#535a6a', '#939bab', '#f8f9fb'] },
  { id: 'ink', name: 'Ink on paper', light: true, stops: ['#f7f1e5', '#dccdb6', '#ab918a', '#5d587b', '#242a52', '#0a0c1e'] },
  { id: 'cyanotype', name: 'Cyanotype', light: true, stops: ['#f2f6f5', '#b7d2dc', '#679dbc', '#285d92', '#0d2852'] }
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

/*
 * Turns stored levels (0 to 255) into pixels. `floor` and `top` are in dB;
 * contrast above 1 keeps the quiet parts darker.
 */
export function makeLut(palette, floor, top, contrast) {
  const lut = new Uint32Array(LUT_SIZE);
  const f = (floor + 127.5) * 2, t = (top + 127.5) * 2;
  for (let i = 0; i < LUT_SIZE; i++) {
    const x = Math.min(1, Math.max(0, (i * 255 / (LUT_SIZE - 1) - f) / (t - f)));
    const c = colourAt(palette, Math.pow(x, contrast));
    lut[i] = (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0;
  }
  return lut;
}
