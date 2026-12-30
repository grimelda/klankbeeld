/* Small building blocks for sheets, buttons and messages. */
import { t, PLAY, appName } from './i18n.js';
import { LOOKS, owns, look, price, buy, applyLook } from './edition.js';
import { VERSION, DEFS, settings, change, resetAll, valueOf } from './settings.js';
import { PALETTES, getPalette, makeLut, colourAt, pitchColour, css, wheelOf } from './palettes.js';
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
  sine: '<path d="M3 12c3-9 6-9 9 0s6 9 9 0"/>', square: '<path d="M3 16.5v-9h9v9h9v-9"/>', sawtooth: '<path d="M3 16.5l9-9v9l9-9v9"/>',
  speaker: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6"/>',
  mark: '<path d="M7 4h10v16l-5-4-5 4z"/>', back: '<path d="M14.5 6L8.5 12l6 6"/>',
  line: '<path d="M3 18c3 0 3-10 6-10s3 6 5.5 6S18 5 21 5"/>', delta: '<path d="M12 5.5l7.5 13h-15z"/>',
  pin: '<path d="M9 4h6l-1 6 3 3.5H7L10 10zM12 13.5V20"/>',
  save: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>', pause: '<path d="M9 6v12M15 6v12"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11"/>', close: '<path d="M7 7l10 10M17 7L7 17"/>',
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
  const box = $('toast');
  box.textContent = '';
  box.appendChild(el('span', {}, [text]));
  box.classList.toggle('on', !!text);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove('on'), ms || 2200);
}

/* ---------- Explanations: point at a name, or tap it ---------- */

let tipTimer = 0, tipOf = null;
const tip = document.body.appendChild(el('div', { id: 'tip', role: 'status', hidden: true }));
function hideTip() { clearTimeout(tipTimer); tip.hidden = true; tipOf = null; }
function showTip(name, help) {
  clearTimeout(tipTimer);
  tipOf = name;
  tip.className = '';
  tip.textContent = help();
  tip.hidden = false;
  const r = name.getBoundingClientRect(), above = r.top - tip.offsetHeight - 5;
  tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left - 10)) + 'px';
  tip.style.top = (above > 8 ? above : r.bottom + 5) + 'px';
}

/*
 * Every icon says what it is and what it can do: when a mouse rests on it, or a finger holds it.
 * help has { id: () => [name, what it does, key] }; any other button tells its title.
 */
export function explainIcons(help) {
  const HOLD = 480;
  let over = null, title = '', timer = 0, held = false;
  const leave = () => { clearTimeout(timer); if (over && title) over.title = title; if (tipOf && tipOf === over) hideTip(); over = null; title = ''; };
  const show = (key) => {
    const text = help[over.id] ? help[over.id]() : [title], r = over.getBoundingClientRect();
    if (!r.width || !text[0]) return;
    showTip(over, () => '');
    tip.className = 'quiet';
    tip.appendChild(el('b', {}, [text[0]]));
    if (key && text[2]) tip.appendChild(el('kbd', {}, [text[2]]));
    if (text[1]) tip.appendChild(el('p', {}, [text[1]]));
    // Clear of the icons beside it: next to a column of them, above or below a row.
    const column = getComputedStyle(over.parentNode).flexDirection.indexOf('column') === 0 && r.left > tip.offsetWidth + 16, above = r.top - tip.offsetHeight - 7;
    const left = column ? r.left - tip.offsetWidth - 7 : r.left + (r.width - tip.offsetWidth) / 2, top = column ? r.top + (r.height - tip.offsetHeight) / 2 : above > 8 ? above : r.bottom + 7;
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, left)) + 'px';
    tip.style.top = Math.max(8, Math.min(innerHeight - tip.offsetHeight - 8, top)) + 'px';
  };
  const enter = (b, wait, then) => {
    leave();
    if (!b || !help[b.id] && !b.title || b.matches('.axis, #tuner-edge')) return;
    over = b;
    title = b.title;
    b.removeAttribute('title'); // or the browser shows its own as well
    timer = setTimeout(then, wait);
  };
  const buttonOf = (e) => (e.target.closest ? e.target.closest('button') : null);
  document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && !e.buttons && buttonOf(e) !== over) enter(buttonOf(e), 450, () => show(true)); });
  document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && over && !over.contains(e.relatedTarget)) leave(); });
  document.addEventListener('pointerdown', (e) => {
    held = false;
    if (e.pointerType === 'mouse') { clearTimeout(timer); if (tipOf === over) hideTip(); return; }
    const b = buttonOf(e);
    // Some buttons have another use for holding.
    enter(b && b.dataset.hold ? null : b, HOLD, () => { held = true; show(false); tipTimer = setTimeout(leave, 6000); });
  }, true);
  ['pointerup', 'pointercancel'].forEach((n) => document.addEventListener(n, (e) => { if (e.pointerType !== 'mouse') { if (held) setTimeout(() => { held = false; }, 60); else leave(); } }, true));
  // Holding only explains, it does not press.
  document.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('contextmenu', (e) => { if (held) e.preventDefault(); });
  document.addEventListener('keydown', () => { clearTimeout(timer); if (tipOf && tipOf === over) hideTip(); }, true);
}
$('sheet-body').addEventListener('scroll', () => { hideTip(); closeNote(); }, { passive: true });

/* ---------- A note beside a switch, that goes away with a tap anywhere else ---------- */

let note = null;
export function closeNote() {
  if (!note) return false;
  note.remove();
  note = null;
  applyLook(); // it may have shown one to try
  return true;
}
function openNote(at, text, actions) {
  closeNote();
  hideTip();
  note = document.body.appendChild(el('div', { id: 'note', role: 'dialog', 'aria-label': text }, [
    el('button', { type: 'button', class: 'cross', 'aria-label': t('Close'), onclick: closeNote }, [icon('close')]), el('p', { role: 'status' }, [text.replace(' :)', '\u00a0:)')]),
    actions.length ? el('div', { class: 'acts' }, actions) : null]));
  const r = at.getBoundingClientRect(), above = r.top - note.offsetHeight - 6;
  note.style.left = Math.max(8, Math.min(innerWidth - note.offsetWidth - 8, r.right - note.offsetWidth + 6)) + 'px';
  note.style.top = (above > 8 ? above : r.bottom + 6) + 'px';
}
document.addEventListener('pointerdown', (e) => { if (note && !note.contains(e.target)) closeNote(); }, true);
window.addEventListener('resize', closeNote);

// One line of the settings. help() gives the explanation; below is what stands under the line.
export function settingRow(label, help, control, below) {
  const name = el('button', { type: 'button', class: 'name', onclick: () => { if (tipOf === name && !name.matches(':hover')) { hideTip(); return; } showTip(name, help); tipTimer = setTimeout(hideTip, 7000); }, onblur: hideTip }, [el('span', {}, [label])]);
  name.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { clearTimeout(tipTimer); tipTimer = setTimeout(() => showTip(name, help), 200); } });
  name.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideTip(); });
  return el('div', { class: 'row' }, [el('div', { class: 'line' }, [name, control]), below]);
}
export const moreOptions = (open) => el('button', { type: 'button', class: 'more', onclick: open }, ['… ' + t('More options')]);

/* ---------- A tap does one thing, holding shows the explanation ---------- */

export function tapAndHold(button, tap, hold) {
  let timer = 0, held = false;
  button.dataset.hold = 1;
  button.addEventListener('pointerdown', () => { held = false; timer = setTimeout(() => { held = true; hold(); }, 480); });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((n) => button.addEventListener(n, () => clearTimeout(timer)));
  button.addEventListener('click', () => { if (!held) tap(); held = false; });
  button.addEventListener('contextmenu', (e) => e.preventDefault());
}

/* ---------- Sheets ---------- */

let onClose = null, opener = null;
export function openSheet(title, body, options) {
  const o = options || {};
  hideTip();
  closeOver();
  closeNote();
  if (onClose) { const f = onClose; onClose = null; f(); }
  if ($('sheet').hidden) opener = document.activeElement;
  $('sheet-title').textContent = title;
  const b = $('sheet-body');
  b.textContent = '';
  b.appendChild(body);
  b.scrollTop = 0;
  $('sheet').className = o.low ? 'low' : o.dock ? 'dock' : '';
  // Docked, the picture stays visible and usable beside the settings.
  document.body.classList.toggle('docked', !!o.dock);
  $('sheet').hidden = false;
  $('shade').hidden = !!o.dock;
  onClose = o.onClose || null;
  $('sheet-close').focus({ preventScroll: true });
}
export function closeSheet() {
  if ($('sheet').hidden) return;
  hideTip();
  closeNote();
  closeOver();
  $('sheet').hidden = $('shade').hidden = true;
  document.body.classList.remove('docked');
  $('sheet-body').textContent = '';
  const f = onClose;
  onClose = null;
  if (f) f();
  if (opener && opener.focus) opener.focus({ preventScroll: true });
}
// A second sheet on top of the open one, which stays as it is underneath.
export function openOver(title, body) {
  closeOver();
  hideTip();
  const back = el('button', { type: 'button', class: 'back', onclick: closeOver }, [icon('back'), $('sheet-title').textContent]);
  $('sheet').appendChild(el('div', { class: 'over', onclick: (e) => { if (e.target === e.currentTarget) closeOver(); } }, [
    el('section', { role: 'dialog', 'aria-label': title }, [el('div', { class: 'over-head' }, [back, el('h2', {}, [title])]), el('div', { class: 'over-body' }, [body])])]));
  back.focus({ preventScroll: true });
}
export function closeOver() {
  const o = $('sheet').querySelector('.over');
  if (o) o.remove();
  return !!o;
}
export const sheetOpen = () => !$('sheet').hidden;
$('sheet-close').addEventListener('click', closeSheet);
$('shade').addEventListener('click', closeSheet);

/* ---------- Settings ---------- */

const coffee = 'https://ko-fi.com/sillysystems', code = 'https://github.com/grimelda/klankbeeld', site = 'https://grimelda.github.io/klankbeeld/';
const link = (href, label) => el('a', { href: href, target: '_blank', rel: 'noopener' }, [label]);

// A look that is not bought yet can be seen for as long as its price is.
function offerLook(at, id, name) {
  openNote(at, t('Please consider unlocking {0}. You support the development, and get a simple visual upgrade :)', name), [
    el('button', { type: 'button', class: 'offer', onclick: () => { closeNote(); buy(id); } }, [el('span', {}, [t('Unlock {0}', name)]), el('span', { class: 'cost' }, [price(id)])])]);
  applyLook(id);
}

// Dressing up brings a word of thanks, or of what it takes to keep this going.
function lookNote(at) {
  // Google Play allows no link that can lead to another way to pay, so words only there.
  if (PLAY) openNote(at, t('Thank you for supporting the development of silly sound systems :)') + ' ' + t('Want to help it grow? Look for “klankbeeld” on GitHub, to share ideas, report bugs or help with the code.'), []);
  else openNote(at, t('Looking good :) Please consider supporting the development of Klankbeeld.'), [link(coffee, t('Buy us a coffee')), link(code, t('Contribute on GitHub'))]);
}

function control(d, refresh) {
  const v = settings[d.id], set = (x) => { change({ [d.id]: x }); refresh(); toast(t(d.label) + ': ' + valueOf(d)); };
  if (d.id === 'look') return el('div', { class: 'tags' }, d.options.map((o) => el('button', { type: 'button', onclick: (e) => {
    const at = e.currentTarget, plain = look() === 'off';
    if (!owns(o[0])) { offerLook(at, o[0], t(o[1])); return; }
    set(o[0]);
    if (plain && o[0] !== 'off') lookNote(at);
  } }, [t(o[1])])));
  if (d.toggle) return el('input', { type: 'checkbox', checked: v, onchange: (e) => set(e.target.checked) });
  // Steps along a scale: a slider with a notch for each. What takes work waits until it is let go.
  if (d.notches) {
    const n = d.options.length - 1, c = el('input', { type: 'range', class: 'notched', min: 0, max: n, step: 1, value: d.options.findIndex((o) => o[0] === v),
      oninput: (e) => { c.dataset.busy = 1; c.previousSibling.textContent = t(d.options[+e.target.value][1]); },
      onchange: (e) => { delete c.dataset.busy; set(d.options[+e.target.value][0]); } });
    c.style.setProperty('--notches', n);
    return c;
  }
  if (d.options) return el('div', { class: 'tags' }, d.options.map((o) => el('button', { type: 'button', onclick: () => set(o[0]) }, [t(o[1])])));
  if (d.many) {
    const flip = (x) => { const on = settings[d.id].split(',').filter(Boolean); set(d.many.map((o) => o[0]).filter((k) => (k === x) !== (on.indexOf(k) >= 0)).join(',')); };
    return el('div', { class: 'tags' }, d.many.map((o) => el('button', { type: 'button', onclick: () => flip(o[0]) }, [t(o[1])])));
  }
  // What takes work waits until the slider is let go.
  const c = el('input', { type: 'range', min: d.range[0], max: d.range[1], step: d.range[2], value: v,
    oninput: (e) => { if (!d.release) { set(+e.target.value); return; } c.dataset.busy = 1; c.previousSibling.textContent = d.show(+e.target.value); },
    onchange: (e) => { delete c.dataset.busy; if (d.release) set(+e.target.value); } });
  return c;
}

/*
 * One line per setting, that explains itself when you point at its name. info() gives { rate, bins,
 * load }, focusId opens one setting, actions are { copy, save, load, fit }.
 */
export function settingsSheet(info, focusId, actions) {
  const body = el('div', { class: 'compact' }), updates = [];
  const refresh = () => { const i = info(); updates.forEach((f) => f(i)); };
  const button = (label, f) => el('button', { type: 'button', onclick: f }, [label]);

  if (PLAY) {
    // Google Play allows no link that can lead to another way to pay, and GitHub leads to the coffee: words only.
    body.appendChild(el('p', { class: 'intro' }, [t('{0} is called {1} in Dutch, which means “sound image”.', 'Soundfall', 'Klankbeeld'), ' ', t('Made in the open: look for “klankbeeld” on GitHub.'), ' ', link(site + 'privacy.html', t('Privacy')), ' · ', link(site + 'terms.html', t('Terms'))]));
    const offer = el('button', { type: 'button', class: 'offer', onclick: () => { const row = body.querySelector('.looks'); row.scrollIntoView({ block: 'center' }); row.classList.add('focus'); } }, [t('Unlock a Pro look')]), note = el('p', { class: 'intro' });
    body.appendChild(offer);
    body.appendChild(note);
    updates.push(() => {
      const bought = LOOKS.filter((l) => owns(l[0])).length;
      offer.hidden = bought === LOOKS.length;
      note.textContent = bought ? t('Thank you for your support.') : t('Finer finishes for the app; everything else is the same. Buying one encourages active development. Feature ideas and feedback are welcome on GitHub!');
    });
  } else {
    body.appendChild(el('p', { class: 'intro' }, [t('Klankbeeld (Dutch: “sound image”) is a project by'), ' ', link('https://sillysystems.org', 'Silly Sound Systems'), '. ',
      t('It’s a tuner, BPM counter, and it does sound spectrum analysis recognising peaks and dips, all lightweight from your browser.'), ' ',
      t('Enjoying it? Buy us'), ' ', link('https://ko-fi.com/sillysystems', t('a coffee')), t(', or contribute'), ' ', link(code, t('via GitHub')), '.']));
  }

  // Each group is a card: its heading, and the rows that belong to it.
  let target = null, card = null;
  const group = (head) => { card = el('section', { class: 'card' }, [head]); body.appendChild(card); };
  DEFS.forEach((d) => {
    if (d.group) {
      const head = el('h3', {}, [t(d.group)]);
      if (d.group === 'Analysis') {
        const load = head.appendChild(el('small'));
        updates.push((i) => { load.textContent = i.load === null ? '' : i.load > 0.7 ? t('too much work for this device') : i.load < 0.01 ? t('uses under 1% of one core') : t('uses {0}% of one core', Math.round(i.load * 100)); });
      }
      if (d.group === 'Picture') head.appendChild(button(t('Fit to this sound'), () => { actions.fit(); refresh(); }));
      group(head);
      if (d.group === 'Input') card.appendChild(actions.input());
      if (d.group === 'Picture') {
        const name = el('output'), pots = el('div', { class: 'pots' }, PALETTES.map((p) => { const pot = el('i'); pot.style.background = wheelOf(p); return el('button', { type: 'button', 'aria-label': t(p.name), title: t(p.name), onclick: () => { change({ palette: p.id }); refresh(); toast(t('Colours') + ': ' + t(p.name)); } }, [pot]); }));
        updates.push(() => { name.textContent = t(getPalette(settings.palette).name); Array.from(pots.children).forEach((b, k) => b.setAttribute('aria-pressed', String(PALETTES[k].id === settings.palette))); });
        card.appendChild(settingRow(t('Colours'), () => t('In most palettes the colour follows the pitch, and louder is lighter.'), name, el('div', {}, [pots, moreOptions(actions.palettes)])));
      }
      return;
    }
    if (d.hidden) return;
    const c = control(d, refresh), value = d.range || d.notches ? el('output') : null, chips = d.many || d.options && !d.notches;
    const help = () => { const i = info(); return [t(d.help), d.now ? d.now(settings, i.rate, i.bins) : ''].filter(Boolean).join('\n'); };
    c.setAttribute('aria-label', t(d.label));
    const row = settingRow(t(d.label), help, chips ? c : el('span', { class: 'set' + (d.toggle ? '' : ' slide') }, [value, c]));
    updates.push(() => {
      const v = d.id === 'look' ? look() : settings[d.id];
      if (d.id === 'look') Array.from(c.children).forEach((b, k) => {
        const locked = !owns(d.options[k][0]);
        if (locked === b.classList.contains('locked')) return;
        b.classList.toggle('locked', locked);
        if (locked) b.appendChild(icon('lock')); else b.querySelector('svg').remove();
      });
      if (d.many) Array.from(c.children).forEach((b, k) => b.setAttribute('aria-pressed', String(v.split(',').indexOf(d.many[k][0]) >= 0)));
      else if (chips) Array.from(c.children).forEach((b, k) => b.setAttribute('aria-pressed', String(d.options[k][0] === v)));
      else if (d.notches) { if (c.dataset.busy) return; const at = d.options.findIndex((o) => o[0] === v); c.value = at; value.textContent = t(d.options[at][1]); }
      else if (value) { if (c.dataset.busy) return; value.textContent = d.show(v); c.value = v; } else c.checked = v;
    });
    if (d.id === 'look') row.className += ' looks';
    if (d.id === focusId) { target = row; row.className += ' focus'; }
    card.appendChild(row);
  });
  group(el('h3', {}, [t('Share and reset')]));
  card.appendChild(el('div', { class: 'choices' }, [button(t('Copy settings'), actions.copy), button(t('Save as file'), actions.save), button(t('Load file'), actions.load), button(t('Reset'), () => { resetAll(); refresh(); toast(t('All settings are back to normal')); })]));
  body.appendChild(el('p', {}, [appName() + ' ' + VERSION + '. ', t('MP3s are made with LAME.')]));
  refresh();
  const timer = setInterval(refresh, 700);
  return { body: body, target: target, stop: () => clearInterval(timer) };
}

/* ---------- Colours ---------- */

// Each swatch shows the sound that is on screen now, in that palette.
export function paletteSheet(sample) {
  const grid = el('div', { class: 'swatches' });
  const buttons = PALETTES.map((p) => {
    const c = el('canvas', { width: 220, height: 136 });
    if (sample.take) paintBlock(c, sample.take, sample.view, sample.t0, sample.t1, makeLut(p, sample.look), settings.sharpness, sample.lying);
    else {
      const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, c.width, 0);
      for (let i = 0; i <= 12; i++) g.addColorStop(i / 12, css(p.byPitch ? pitchColour(p, 30 * Math.pow(500, i / 12), 0.6) : colourAt(p, i / 12)));
      x.fillStyle = g;
      x.fillRect(0, 0, c.width, c.height);
    }
    const b = el('button', { type: 'button', 'aria-pressed': String(p.id === settings.palette), onclick: () => { change({ palette: p.id }); mark(); } }, [c, t(p.name)]);
    b.dataset.id = p.id;
    grid.appendChild(b);
    return b;
  });
  const mark = () => buttons.forEach((b) => { const on = b.dataset.id === settings.palette; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', String(on)); });
  mark();
  return grid;
}
