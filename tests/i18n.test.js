import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

globalThis.self = globalThis;
await import('../js/dsp.js');
const { NL, t, setLanguage } = await import('../js/i18n.js');
const { DEFS, PRESETS } = await import('../js/settings.js');
const { PALETTES } = await import('../js/palettes.js');
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const used = new Set();
for (const f of readdirSync(new URL('../js/', import.meta.url))) if (f !== 'i18n.js') for (const m of read('js/' + f).matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) used.add(m[1]);
for (const m of read('index.html').matchAll(/(?:aria-label|title)="([^"]+)"/g)) used.add(m[1]);
for (const m of read('index.html').split('<body>')[1].split('<noscript>')[0].matchAll(/>([^<>\n]*[A-Za-z]{2}[^<>\n]*)</g)) if (m[1] !== 'Klankbeeld') used.add(m[1]);
for (const m of read('js/files.js').match(/LABELS = \[(.*)\]/)[1].matchAll(/'([^']+)'/g)) used.add(m[1]);
DEFS.forEach((d) => {
  [d.group, d.label, d.more, typeof d.note === 'string' ? d.note : ''].forEach((s) => { if (s) used.add(s); });
  (d.options || d.many || []).forEach((o) => { if (d.id !== 'language' || o[0] === 'auto') used.add(o[1]); });
});
PRESETS.concat(PALETTES).forEach((p) => used.add(p.name));

// Numbers with units and proper names are the same in both languages.
const same = /^(A4|Viridis|Plasma|Delft|Raw|Blackman(-Harris)?|Hann|Hamming|MP3|WAV \+ (PNG|JPG)|[\d.]+( ?(k?Hz|k|ms|s|m|min))?)$/;

test('everything the interface says exists in Dutch', () => {
  assert.ok(used.size > 200, 'only found ' + used.size);
  assert.deepEqual(Array.from(used).filter((s) => !Object.prototype.hasOwnProperty.call(NL, s) && !same.test(s)), []);
});

test('no translation is left over, and each fills in the same values', () => {
  const holes = (s) => (s.match(/\{\d\}/g) || []).sort().join();
  assert.deepEqual(Object.keys(NL).filter((s) => !used.has(s) && !['filtered', 'unfiltered', 'unknown'].includes(s)), []);
  Object.keys(NL).forEach((s) => assert.equal(holes(NL[s]), holes(s), s));
});

test('the language can be switched, and follows the browser on its own', () => {
  assert.equal(setLanguage('nl'), 'nl');
  assert.equal(t('Opened {0}', 'a$&b'), 'a$&b geopend');
  assert.equal(setLanguage('en'), 'en');
  assert.equal(t('Opened {0}', 'x'), 'Opened x');
});

test('the version is the same everywhere, so that an update is loaded as a whole', async () => {
  const { VERSION } = await import('../js/settings.js');
  assert.equal(JSON.parse(read('package.json')).version, VERSION + '.0');
  assert.ok(read('sw.js').includes("'klankbeeld-" + VERSION + "'"));
  for (const f of readdirSync(new URL('../js/', import.meta.url))) assert.ok(read('sw.js').includes("'js/" + f + "'"), f + ' is not kept for offline use');
});
