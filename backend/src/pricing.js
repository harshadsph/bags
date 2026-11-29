import { load } from './db.js';

const MAX_MARKUP_PERCENT = 20;

export const DEFAULT_SETTINGS = {
  currency: 'SGD',
  markupPercent: MAX_MARKUP_PERCENT,
  shipping: { flat: 25, freeOver: 500 },
  curated: { maxQtyPerOrder: 3, leadTime: '7–14 business days' },
  // Used only if the live exchange-rate lookup fails during a scan. Base = currency above.
  fallbackRates: { USD: 0.775, GBP: 0.59, EUR: 0.705 },
};

export async function loadSettings() {
  const s = await load('settings', {});
  const markupPercent = Math.min(s.markupPercent ?? DEFAULT_SETTINGS.markupPercent, MAX_MARKUP_PERCENT);
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    markupPercent,
    shipping: { ...DEFAULT_SETTINGS.shipping, ...s.shipping },
    curated: { ...DEFAULT_SETTINGS.curated, ...s.curated },
  };
}

// Converts the retailer price, caps markup at 20%, then rounds down to cents.
export function retailPrice(sourcePrice, sourceCurrency, settings, rates) {
  if (!(sourcePrice > 0)) return null;
  let rate = 1;
  if (sourceCurrency !== settings.currency) {
    const live = rates?.base === settings.currency ? rates[sourceCurrency] : undefined;
    rate = live ?? settings.fallbackRates?.[sourceCurrency];
    if (!rate) return null;
  }
  const markupPercent = Math.min(settings.markupPercent, MAX_MARKUP_PERCENT);
  const markedUpPrice = (sourcePrice / rate) * (1 + markupPercent / 100);
  return Math.floor(markedUpPrice * 100) / 100;
}

export function shippingFor(subtotal, settings) {
  return subtotal === 0 || subtotal >= settings.shipping.freeOver ? 0 : settings.shipping.flat;
}
