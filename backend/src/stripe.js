import { createHmac, timingSafeEqual } from 'node:crypto';

const STRIPE_API = 'https://api.stripe.com/v1';
const SIGNATURE_TOLERANCE_SECONDS = 300;

export class StripeError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

export function toStripeAmount(amount, currency) {
  if (!/^[a-z]{3}$/i.test(currency || '')) throw new Error('Unsupported currency code');
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) throw new Error('Payment amount must be positive');
  const minorUnits = Math.round(value * 100);
  if (!Number.isSafeInteger(minorUnits)) throw new Error('Payment amount is out of range');
  return minorUnits;
}

export async function createCheckoutSession(order, { secretKey, siteUrl, fetchImpl = fetch }) {
  const params = new URLSearchParams();
  const currency = order.currency.toLowerCase();
  params.set('mode', 'payment');
  params.set('success_url', `${siteUrl}/order/${encodeURIComponent(order.id)}?session_id={CHECKOUT_SESSION_ID}`);
  params.set('cancel_url', `${siteUrl}/checkout?payment=cancelled`);
  params.set('customer_email', order.customer.email);
  params.set('client_reference_id', order.id);
  params.set('allowed_payment_method_types[0]', 'card');
  params.set('metadata[order_id]', order.id);
  params.set('expires_at', String(Math.ceil(Date.now() / 1000) + 30 * 60));

  order.lines.forEach((line, index) => {
    params.set(`line_items[${index}][price_data][currency]`, currency);
    params.set(`line_items[${index}][price_data][unit_amount]`, String(toStripeAmount(line.price, order.currency)));
    params.set(`line_items[${index}][price_data][product_data][name]`, `${line.brand ? `${line.brand} ` : ''}${line.name}${line.color ? ` — ${line.color}` : ''}`);
    params.set(`line_items[${index}][quantity]`, String(line.qty));
  });
  if (order.shipping > 0) {
    const index = order.lines.length;
    params.set(`line_items[${index}][price_data][currency]`, currency);
    params.set(`line_items[${index}][price_data][unit_amount]`, String(toStripeAmount(order.shipping, order.currency)));
    params.set(`line_items[${index}][price_data][product_data][name]`, 'Shipping');
    params.set(`line_items[${index}][quantity]`, '1');
  }

  let response;
  try {
    response = await fetchImpl(`${STRIPE_API}/checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new StripeError('Could not connect to Stripe to start checkout');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new StripeError(result.error?.message || `Stripe could not start checkout (${response.status})`);
  }
  if (!result.id || !result.url) throw new StripeError('Stripe returned an invalid checkout session');
  return { id: result.id, url: result.url };
}

export async function retrieveCheckoutSession(sessionId, { secretKey, fetchImpl = fetch }) {
  let response;
  try {
    response = await fetchImpl(`${STRIPE_API}/checkout/sessions/${encodeURIComponent(sessionId)}`, {
      headers: { Authorization: `Bearer ${secretKey}` },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new StripeError('Could not connect to Stripe to verify payment');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new StripeError(result.error?.message || `Stripe could not verify the checkout session (${response.status})`);
  }
  return result;
}

export function verifyStripeSignature(payload, signatureHeader, secret, now = Date.now()) {
  const parts = String(signatureHeader || '').split(',').map((part) => part.split('='));
  const timestamp = parts.find(([key]) => key === 't')?.[1];
  const signatures = parts.filter(([key]) => key === 'v1').map(([, value]) => value);
  if (!timestamp || !/^\d+$/.test(timestamp) || !signatures.length) return false;
  if (Math.abs(Math.floor(now / 1000) - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return false;

  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(payload).digest();
  return signatures.some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    const actual = Buffer.from(signature, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  });
}
