import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOrderLine, OrderLineError } from '../src/order-lines.js';

const product = {
  id: 'bag-1',
  name: 'Everyday Tote',
  brand: 'Maison',
  curated: true,
  stock: 3,
  price: 500,
  sourcePrice: 400,
  sourceCurrency: 'SGD',
  sourceUrl: 'https://shop.test/products/tote',
  variants: [
    { id: 'black-1', color: 'Black', available: true, stock: 3, price: 500, sourcePrice: 400, sourceCurrency: 'SGD' },
    { id: 'tan-1', color: 'Tan', available: false, stock: 0, price: 520, sourcePrice: 416, sourceCurrency: 'SGD' },
  ],
};

test('creates an order line using the selected variant price and source cost', () => {
  const line = createOrderLine(product, { id: product.id, variantId: 'black-1', qty: 2 });
  assert.deepEqual(
    { id: line.id, variantId: line.variantId, color: line.color, price: line.price, qty: line.qty, subtotal: line.subtotal, sourcePrice: line.sourcePrice },
    { id: 'bag-1', variantId: 'black-1', color: 'Black', price: 500, qty: 2, subtotal: 1000, sourcePrice: 400 },
  );
});

test('rejects missing, unknown or sold-out variants and enforces selected variant stock', () => {
  for (const [item, status] of [
    [{ id: product.id, qty: 1 }, 409],
    [{ id: product.id, variantId: 'unknown', qty: 1 }, 409],
    [{ id: product.id, variantId: 'tan-1', qty: 1 }, 409],
    [{ id: product.id, variantId: 'black-1', qty: 4 }, 409],
  ]) {
    assert.throws(
      () => createOrderLine(product, item),
      (error) => error instanceof OrderLineError && error.status === status,
    );
  }
});

test('keeps the existing order-line behavior for products without variants', () => {
  const line = createOrderLine({ ...product, variants: undefined }, { id: product.id, qty: 1 });
  assert.equal(line.price, product.price);
  assert.equal(line.color, undefined);
  assert.equal(line.sourcePrice, product.sourcePrice);
});
