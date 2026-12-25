/*
 * Which edition this is. Klankbeeld is the page itself and the app from GitHub or F-Droid.
 * In Soundfall, the app from Google Play, Android offers a shop to upgrade to Pro:
 * see android/src/soundfall. Pro is only a finer finish; every edition can do the same.
 */
import { settings } from './settings.js';

const shop = self.AndroidShop;

export const isPro = () => (shop ? shop.isPro() : settings.pro);
export const price = () => shop.price();
export const upgrade = () => shop.buy();

export function applyEdition() { document.body.classList.toggle('pro', isPro()); }
