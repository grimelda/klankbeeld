/*
 * Which edition this is. Klankbeeld is the page itself and the app from GitHub or F-Droid.
 * In Soundfall, the app from Google Play, Android offers a shop that sells the Pro looks one
 * by one: see android/src/soundfall. A look is only a finer finish, see css/app.css and js/dress.js;
 * every edition can do the same.
 */
import { settings, find } from './settings.js';

const shop = self.AndroidShop;
export const LOOKS = find('look').options.filter((o) => o[0] !== 'off');

const owned = () => (shop ? shop.owned().split(',') : LOOKS.map((l) => l[0]));
export const owns = (id) => id === 'off' || owned().indexOf(id) >= 0;
export const look = () => (owns(settings.look) ? settings.look : 'off');
export const price = (id) => shop.price(id);
export const buy = (id) => shop.buy(id);

let on = 'off';
export const worn = () => on;

// Dresses the app. With an id it tries that look on, whether it was bought or not.
export function applyLook(id) {
  const now = on = id || look();
  document.body.classList.toggle('pro', now !== 'off');
  LOOKS.forEach((l) => document.body.classList.toggle(l[0], l[0] === now));
}

let known = LOOKS.filter((l) => owns(l[0]));
// The look that was bought since the last time, if any.
export function justBought() {
  const before = known;
  known = LOOKS.filter((l) => owns(l[0]));
  const added = known.filter((l) => before.indexOf(l) < 0);
  return added.length ? added[added.length - 1][0] : null;
}
