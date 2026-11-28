import { load } from './db.js';

export const DEFAULT_SETTINGS = {
  currency: 'SGD',
  markupPercent: 20,
  shipping: { flat: 25, freeOver: 500 },
  curated: { maxQtyPerOrder: 3, leadTime: '7–14 business days' },
  // Used only if the live exchange-rate lookup fails during a scan. Base = currency above.
  fallbackRates: { USD: 0.775, GBP: 0.59, EUR: 0.705 },
};

export async function loadSettings() {
  const s = await load('settings', {});
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    shipping: { ...DEFAULT_SETTINGS.shipping, ...s.shipping },
    curated: { ...DEFAULT_SETTINGS.curated, ...s.curated },
  };
}

// Converts a retailer price into the store currency and applies the markup, rounded up to a whole unit.
export function retailPrice(sourcePrice, sourceCurrency, settings, rates) {
  if (!(sourcePrice > 0)) return null;
  let rate = 1;
  if (sourceCurrency !== settings.currency) {
    const live = rates?.base === settings.currency ? rates[sourceCurrency] : undefined;
    rate = live ?? settings.fallbackRates?.[sourceCurrency];
    if (!rate) return null;
  }
  return Math.ceil((sourcePrice / rate) * (1 + settings.markupPercent / 100));
}

export function shippingFor(subtotal, settings) {
  return subtotal === 0 || subtotal >= settings.shipping.freeOver ? 0 : settings.shipping.flat;
}
