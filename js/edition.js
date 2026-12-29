/*
 * Which edition this is. Klankbeeld is the page itself and the app from GitHub or F-Droid.
 * In Soundfall, the app from Google Play, Android offers a shop to upgrade to Pro:
 * see android/src/soundfall. Pro is only a finer finish; every edition can do the same.
 */
import { settings } from './settings.js';

const shop = self.AndroidShop;

// Whether the Pro look can be switched on: always, except in Soundfall before it is bought.
export const ownsPro = () => !shop || shop.isPro();
export const isPro = () => ownsPro() && settings.pro;
export const price = () => shop.price();
export const upgrade = () => shop.buy();

export function applyEdition() { document.body.classList.toggle('pro', isPro()); }
