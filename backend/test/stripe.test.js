import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createCheckoutSession, toStripeAmount, verifyStripeSignature } from '../src/stripe.js';

test('converts SGD prices to Stripe minor units and rejects invalid amounts', () => {
  assert.equal(toStripeAmount(28.5, 'SGD'), 2850);
  assert.throws(() => toStripeAmount(0, 'SGD'), /positive/);
  assert.throws(() => toStripeAmount(10, 'S$G'), /currency/);
});

test('creates a hosted card checkout using server-calculated order totals', async () => {
  let request;
  const order = {
    id: 'AB12CD34',
    currency: 'SGD',
    customer: { email: 'buyer@example.com' },
    lines: [{ name: 'Leather Tote', brand: 'Atelier', color: 'Black', price: 250.5, qty: 2 }],
    shipping: 25,
  };
  const session = await createCheckoutSession(order, {
    secretKey: 'sk_test_example',
    siteUrl: 'https://masonrouge.com',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return { ok: true, json: async () => ({ id: 'cs_test_123', url: 'https://checkout.stripe.test/session' }) };
    },
  });

  const params = new URLSearchParams(request.options.body);
  assert.equal(session.id, 'cs_test_123');
  assert.equal(request.url, 'https://api.stripe.com/v1/checkout/sessions');
  assert.equal(params.get('line_items[0][price_data][unit_amount]'), '25050');
  assert.equal(params.get('line_items[0][quantity]'), '2');
  assert.equal(params.get('line_items[1][price_data][unit_amount]'), '2500');
  assert.equal(params.get('allowed_payment_method_types[0]'), 'card');
  assert.equal(params.has('payment_method_types[0]'), false);
  assert.equal(params.get('metadata[order_id]'), order.id);
  assert.ok(Number(params.get('expires_at')) > Math.floor(Date.now() / 1000));
  assert.match(params.get('success_url'), /session_id=\{CHECKOUT_SESSION_ID\}/);
});

test('verifies Stripe signatures, timestamp tolerance, and raw payload bytes', () => {
  const payload = Buffer.from('{"id":"evt_test","type":"checkout.session.completed"}');
  const now = 1_800_000_000_000;
  const timestamp = String(Math.floor(now / 1000));
  const signature = createHmac('sha256', 'whsec_test').update(`${timestamp}.`).update(payload).digest('hex');
  const header = `t=${timestamp},v1=${signature}`;

  assert.equal(verifyStripeSignature(payload, header, 'whsec_test', now), true);
  assert.equal(verifyStripeSignature(Buffer.from(`${payload} `), header, 'whsec_test', now), false);
  assert.equal(verifyStripeSignature(payload, header, 'whsec_other', now), false);
  assert.equal(verifyStripeSignature(payload, header, 'whsec_test', now + 301_000), false);
});
