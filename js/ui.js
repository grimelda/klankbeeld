/* Small building blocks for sheets, buttons and messages. */
import { DEFS, PRESETS, settings, change, resetAll } from './settings.js';
import { PALETTES, makeLut } from './palettes.js';
import { paintBlock } from './render.js';

export const $ = (id) => document.getElementById(id);

export function el(tag, props, children) {
  const e = document.createElement(tag);
  Object.keys(props || {}).forEach((k) => {
    if (k === 'class') e.className = props[k];
    else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), props[k]);
    else if (k in e && k !== 'list') e[k] = props[k];
    else e.setAttribute(k, props[k]);
  });
  (children || []).forEach((c) => { if (c) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
  return e;
}

const ICONS = {
  play: '<path d="M8 5.5v13l11-6.5z"/>', pause: '<path d="M9 6v12M15 6v12"/>', close: '<path d="M7 7l10 10M17 7L7 17"/>',
  mic: '<path d="M12 4a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-5 0v-5A2.5 2.5 0 0 1 12 4z"/><path d="M6.5 11.5a5.5 5.5 0 0 0 11 0M12 17v3"/>'
};
export function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.innerHTML = ICONS[name];
  return s;
}
export function setIcon(button, name) {
  if (button.dataset.icon === name) return;
  button.dataset.icon = name;
  const old = button.querySelector('svg');
  if (old) old.remove();
  button.insertBefore(icon(name), button.firstChild);
}

/* ---------- Messages ---------- */

let toastTimer = 0;
export function toast(text, ms) {
  const t = $('toast');
  t.textContent = '';
  t.appendChild(el('span', {}, [text]));
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), ms || 2200);
}

/* ---------- A tap does one thing, holding shows the explanation ---------- */

export function tapAndHold(button, tap, hold) {
  let timer = 0, held = false;
  button.addEventListener('pointerdown', () => { held = false; timer = setTimeout(() => { held = true; hold(); }, 480); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => button.addEventListener(n, () => clearTimeout(timer)));
  button.addEventListener('click', () => { if (!held) tap(); held = false; });
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* ---------- Sheets ---------- */

let onClose = null, opener = null;
export function openSheet(title, body, options) {
  const o = options || {};
  if (onClose) { const f = onClose; onClose = null; f(); }
  if ($('sheet').hidden) opener = document.activeElement;
  $('sheet-title').textContent = title;
  const b = $('sheet-body');
  b.textContent = '';
  b.appendChild(body);
  b.scrollTop = 0;
  $('sheet').className = o.low ? 'low' : '';
  $('sheet').hidden = $('shade').hidden = false;
  onClose = o.onClose || null;
  $('sheet-close').focus({ preventScroll: true });
}
export function closeSheet() {
  if ($('sheet').hidden) return;
  $('sheet').hidden = $('shade').hidden = true;
  $('sheet-body').textContent = '';
  const f = onClose;
  onClose = null;
  if (f) f();
  if (opener && opener.focus) opener.focus({ preventScroll: true });
}
export const sheetOpen = () => !$('sheet').hidden;
$('sheet-close').addEventListener('click', closeSheet);
$('shade').addEventListener('click', closeSheet);

/* ---------- Settings ---------- */

function control(d, refresh) {
  const v = settings[d.id], set = (x) => { change({ [d.id]: x }); refresh(); };
  if (d.toggle) return el('input', { type: 'checkbox', checked: v, onchange: (e) => set(e.target.checked) });
  if (d.options) {
    return el('select', { onchange: (e) => set(d.options[e.target.selectedIndex][0]) },
      d.options.map((o) => el('option', { selected: o[0] === v }, [o[1]])));
  }
  return el('input', { type: 'range', min: d.range[0], max: d.range[1], step: d.range[2], value: v, oninput: (e) => set(+e.target.value) });
}

// info() gives { rate, bins, load }; focusId scrolls to one setting.
export function settingsSheet(info, focusId, locked) {
  const body = el('div'), updates = [];
  const refresh = () => updates.forEach((f) => f());

  body.appendChild(el('h3', {}, ['Presets']));
  body.appendChild(el('div', { class: 'choices' }, PRESETS.map((p) => el('button', { type: 'button', onclick: () => { change(p.set); openSheetAgain(); toast(p.name + ' preset'); } }, [p.name, el('small', {}, [p.note])]))));
  const openSheetAgain = () => openSheet('Settings', settingsSheet(info, null, locked).body, { onClose: stop });

  const bar = el('i'), text = el('p');
  body.appendChild(el('div', { class: 'row' }, [el('div', { class: 'top' }, [el('span', {}, ['Work for this device'])]), el('div', { class: 'meter' }, [bar]), text]));
  const meter = () => {
    const l = info().load;
    bar.style.width = Math.min(100, Math.max(1, l * 100)) + '%';
    text.textContent = l === null ? 'Starts when Klankbeeld listens.' : 'The analysis uses ' + (l * 100 < 1 ? 'less than 1' : Math.round(l * 100)) + '% of one processor core. ' + (l > 0.7 ? 'That is too much for a smooth picture: try a longer interval or a smaller FFT.' : 'Plenty of room left.');
  };
  meter();
  const timer = setInterval(meter, 600), stop = () => clearInterval(timer);

  let target = null;
  DEFS.forEach((d) => {
    if (d.group) { body.appendChild(el('h3', {}, [d.group])); return; }
    if (d.hidden) return;
    const c = control(d, refresh), slider = !!d.range, value = slider ? el('output') : null, live = d.live ? el('p', { class: 'live' }) : null;
    if (d.restart && locked) c.disabled = true;
    const row = el('div', { class: 'row' }, [
      el('label', {}, [el('span', {}, [d.label]), slider ? value : c]), slider ? c : null, live,
      d.what ? el('p', {}, [d.what]) : null,
      d.more ? el('p', {}, [(slider || d.options.length > 2 ? 'If you raise it: ' : 'If on: ') + d.more.charAt(0).toLowerCase() + d.more.slice(1)]) : null,
      d.cost ? el('p', {}, ['Performance cost: ' + d.cost.charAt(0).toLowerCase() + d.cost.slice(1)]) : null]);
    if (slider) c.setAttribute('aria-label', d.label);
    updates.push(() => {
      const i = info();
      if (value) value.textContent = d.show(settings[d.id]);
      if (live) live.textContent = d.live(settings, i.rate, i.bins);
      if (d.when) row.hidden = !d.when(settings);
      if (slider) c.value = settings[d.id];
    });
    if (d.id === focusId) { target = row; row.className += ' focus'; }
    body.appendChild(row);
  });
  body.appendChild(el('h3', {}, ['Start over']));
  body.appendChild(el('div', { class: 'choices' }, [el('button', { type: 'button', onclick: () => { resetAll(); openSheetAgain(); toast('All settings are back to normal'); } }, ['Reset all settings'])]));
  body.appendChild(el('p', {}, ['Klankbeeld 1.0. MP3s are made with LAME.']));
  refresh();
  return { body: body, target: target, stop: stop };
}

/* ---------- Colours ---------- */

// Each swatch shows the sound that is on screen now, in that palette.
export function paletteSheet(sample) {
  const grid = el('div', { class: 'swatches' });
  const buttons = PALETTES.map((p) => {
    const c = el('canvas', { width: 220, height: 136 });
    paintBlock(c, sample.take, sample.view, sample.t0, sample.t1, makeLut(p, sample.levels.floor, sample.levels.top, settings.contrast));
    const b = el('button', { type: 'button', 'aria-pressed': String(p.id === settings.palette), onclick: () => { change({ palette: p.id }); mark(); } }, [c, p.name]);
    b.dataset.id = p.id;
    grid.appendChild(b);
    return b;
  });
  const mark = () => buttons.forEach((b) => { const on = b.dataset.id === settings.palette; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', String(on)); });
  mark();
  return grid;
}
