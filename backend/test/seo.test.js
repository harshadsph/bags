import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRobotsTxt, buildSitemapXml, normalizeSiteUrl, renderSeoDocument } from '../src/seo.js';

const shell = '<!doctype html><html><head><title>Old title</title><meta name="description" content="old"></head><body><div id="root"></div></body></html>';

test('normalizes the public site URL and rejects unsupported protocols', () => {
  assert.equal(normalizeSiteUrl('https://masonrouge.com/path?x=1'), 'https://masonrouge.com');
  assert.throws(() => normalizeSiteUrl('javascript:alert(1)'), /HTTP or HTTPS/);
});

test('robots file points crawlers to the public sitemap', () => {
  assert.match(buildRobotsTxt('https://masonrouge.com'), /Allow: \//);
  assert.match(buildRobotsTxt('https://masonrouge.com'), /Sitemap: https:\/\/masonrouge\.com\/sitemap\.xml/);
});

test('sitemap contains public pages and escaped product URLs', () => {
  const xml = buildSitemapXml([{ id: 'bag&one' }], 'https://masonrouge.com');
  assert.match(xml, /https:\/\/masonrouge\.com\/terms/);
  assert.match(xml, /product\/bag%26one/);
});

test('product response includes crawlable content, canonical metadata, and accurate Product data', () => {
  const { document, status } = renderSeoDocument(shell, '/product/bag-1', {
    id: 'bag-1',
    name: 'The Rouge Tote',
    brand: 'Mason Rouge',
    category: 'Tote',
    description: 'A practical <leather> tote.',
    currency: 'SGD',
    price: 250,
    stock: 2,
    image: 'https://images.example/bag.jpg',
  }, 'https://masonrouge.com');

  assert.equal(status, 200);
  assert.match(document, /<h1>The Rouge Tote<\/h1>/);
  assert.match(document, /canonical" href="https:\/\/masonrouge\.com\/product\/bag-1"/);
  assert.match(document, /application\/ld\+json/);
  assert.match(document, /https:\/\/schema\.org\/InStock/);
  assert.match(document, /A practical &lt;leather&gt; tote\./);
});

test('missing products return a non-indexable not-found page', () => {
  const { document, status } = renderSeoDocument(shell, '/product/missing', null, 'https://masonrouge.com');
  assert.equal(status, 404);
  assert.match(document, /name="robots" content="noindex,follow"/);
});
