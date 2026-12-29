/*
 * What a Pro look does to the names on the picture: their letters, colours, and how a note
 * makes its entrance. The menus and buttons are dressed in css/app.css.
 */
import { settings } from './settings.js';

const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Noto Serif", Georgia, serif';
const MONO = 'ui-monospace, "SF Mono", "Roboto Mono", Menlo, Consolas, monospace';
const ROUND = 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", Nunito, system-ui, sans-serif';

// ink: the colours of a letter from top to bottom. line: of what moves around it. glow: behind it.
const DRESS = {
  brass: { font: SERIF, dark: { ink: ['#fff3d2', '#e6c98d'], line: '236,208,150' }, light: { ink: ['#7a5a1c', '#4d370c'], line: '128,96,31' } },
  tube: { font: MONO, dark: { ink: ['#ffe9cf', '#ffb77c'], line: '255,150,70', glow: '255,110,30' }, light: { ink: ['#a8430f', '#6b2608'], line: '190,80,20', glow: '255,150,70' } },
  pearl: { font: ROUND, dark: { ink: ['#ffdcec', '#dcd6ff', '#c3f1f1'], line: '222,212,255' }, light: { ink: ['#94406f', '#5546ac', '#22707b'], line: '120,95,190' } }
};
const all = {};
Object.keys(DRESS).forEach((id) => ['dark', 'light'].forEach((side) => { all[id + side] = Object.assign({ id: id, font: DRESS[id].font }, DRESS[id][side]); }));

// The dress of now, or null without a Pro look.
export const dressFor = (light) => all[settings.look + (light ? 'light' : 'dark')] || null;

export function inkOf(ctx, dress, y, height) {
  const g = ctx.createLinearGradient(0, y - height / 2, 0, y + height / 2), n = dress.ink.length - 1;
  dress.ink.forEach((c, i) => g.addColorStop(i / n, c));
  return g;
}

/*
 * The entrance of a name of width w around x, y; k runs from 0 to 1. Draws what moves around
 * it and returns how large and how bright the name itself is by now.
 */
export const ENTRANCE = 750; // milliseconds
export function entrance(ctx, dress, x, y, w, k) {
  const out = 1 - Math.pow(1 - k, 3), left = 1 - k, r = w / 2;
  ctx.save();
  if (dress.id === 'brass') {
    // Struck like a bell: two rings that widen and fade.
    [0, 0.22].forEach((late) => {
      const q = (k - late) / (1 - late);
      if (q <= 0) return;
      ctx.strokeStyle = `rgba(${dress.line},${0.75 * (1 - q)})`; ctx.lineWidth = 1.4 * (1 - q) + 0.3;
      ctx.beginPath(); ctx.arc(x, y, r + 2 + 20 * (1 - Math.pow(1 - q, 2)), 0, 7); ctx.stroke();
    });
    ctx.restore();
    return { size: 1 + 0.3 * (1 - out), glow: 0 };
  }
  if (dress.id === 'tube') {
    // A filament that warms up: a flicker, a flare, and then a steady glow.
    const warm = k < 0.3 ? 0.55 + 0.45 * Math.sin(k * 75) : 1, reach = r + 18, g = ctx.createRadialGradient(x, y, 0, x, y, reach);
    g.addColorStop(0, `rgba(${dress.glow},${0.7 * left * warm})`); g.addColorStop(1, `rgba(${dress.glow},0)`);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, reach, 0, 7); ctx.fill();
    ctx.restore();
    return { size: 1, glow: left * warm };
  }
  // A bubble that opens, with a few pearls that drift off.
  const g = ctx.createLinearGradient(x - r - 10, y - r - 10, x + r + 10, y + r + 10);
  dress.ink.forEach((c, i) => g.addColorStop(i / (dress.ink.length - 1), c));
  ctx.globalAlpha = 0.8 * left; ctx.strokeStyle = ctx.fillStyle = g; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y, (r + 9) * (0.55 + 0.45 * out), 0, 7); ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + 0.4, d = r + 4 + 18 * out;
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, (i % 2 ? 1.2 : 1.9) * left + 0.2, 0, 7); ctx.fill();
  }
  ctx.restore();
  return { size: 1 + 0.35 * Math.sin(Math.PI * Math.min(1, k * 1.6)) * left, glow: 0 };
}
