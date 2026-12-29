/*
 * The Pro looks. A look is only a finer finish, never a feature, and free in every edition:
 * the page itself, Klankbeeld for Android, and Soundfall in Google Play. See css/app.css and js/dress.js.
 */
import { settings, find } from './settings.js';

const LOOKS = find('look').options.filter((o) => o[0] !== 'off');

// Dresses the app.
export function applyLook() {
  document.body.classList.toggle('pro', settings.look !== 'off');
  LOOKS.forEach((l) => document.body.classList.toggle(l[0], l[0] === settings.look));
}
