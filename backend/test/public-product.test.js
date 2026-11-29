import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicProduct } from '../src/public-product.js';

test('exposes shopper variant data without retailer costs or fulfilment details', () => {
  const product = publicProduct({
    id: 'bag-1',
    name: 'Everyday Tote',
    retailer: 'Shop',
    sourceUrl: 'https://shop.test/products/tote',
    sourcePrice: 400,
    sourceCurrency: 'SGD',
    variants: [{
      id: 'black-1',
      color: 'Black',
      price: 500,
      currency: 'SGD',
      stock: 3,
      available: true,
      image: 'https://cdn.shop.test/black.jpg',
      images: ['https://cdn.shop.test/black.jpg'],
      sourcePrice: 400,
      sourceCurrency: 'SGD',
      sourceUrl: 'https://shop.test/products/tote?variant=black',
    }],
  });

  assert.equal(product.sourcePrice, undefined);
  assert.equal(product.sourceUrl, undefined);
  assert.equal(product.retailer, undefined);
  assert.deepEqual(product.variants[0], {
    id: 'black-1',
    color: 'Black',
    price: 500,
    currency: 'SGD',
    stock: 3,
    available: true,
    image: 'https://cdn.shop.test/black.jpg',
    images: ['https://cdn.shop.test/black.jpg'],
  });
});
