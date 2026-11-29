import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonLd, normalise, normaliseShopify, classifyGender, categorise } from '../src/scanner.js';
import { retailPrice, shippingFor, DEFAULT_SETTINGS } from '../src/pricing.js';
import { parseRobots, isAllowedByRules } from '../src/robots.js';
import { parseJudgeMe, parseStamped, parseOkendo, reviewsFromJsonLd } from '../src/reviews.js';

const html = `<html><head>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
  {"@type":"ItemList","itemListElement":[{"@type":"ListItem","item":{"@type":"Product","name":"Women's Leather Tote Bag","sku":"T1",
   "image":["/img/t1.jpg"],"brand":{"@type":"Brand","name":"Acme"},"offers":{"@type":"Offer","price":"299.00","priceCurrency":"EUR","url":"/p/t1"}}}]}
]}</script>
<script type="application/ld+json">{ not valid json </script>
</head></html>`;

test('extracts and normalises Product JSON-LD nested in @graph/ItemList', () => {
  const blocks = extractJsonLd(html);
  assert.equal(blocks.length, 1);
  const product = blocks[0]['@graph'][0].itemListElement[0].item;
  const n = normalise(product, 'https://shop.test/women/bags', { id: 's', name: 'Shop' });
  assert.deepEqual(
    { name: n.name, brand: n.brand, sourcePrice: n.sourcePrice, sourceCurrency: n.sourceCurrency, sourceUrl: n.sourceUrl, image: n.image, category: n.category, gender: n.gender, leather: n.leather, bag: n.bag },
    { name: "Women's Leather Tote Bag", brand: 'Acme', sourcePrice: 299, sourceCurrency: 'EUR', sourceUrl: 'https://shop.test/p/t1', image: 'https://shop.test/img/t1.jpg', category: 'totes', gender: 'women', leather: true, bag: true },
  );
});

test('drops non-http URLs from scraped data', () => {
  const n = normalise({ name: 'Leather Bag', url: 'javascript:alert(1)', image: 'data:image/png;base64,xx' }, 'https://shop.test/bags', { id: 's', name: 'Shop' });
  assert.equal(n.sourceUrl, 'https://shop.test/bags');
  assert.equal(n.image, null);
});

test('normalises Shopify products.json items (null description, handbag product type)', () => {
  const p = {
    id: 42, title: 'Numéro Un', handle: 'numero-un', vendor: 'Polène', product_type: 'Handbags', body_html: null,
    tags: ['Women', 'material_leather'], images: [{ src: 'https://cdn.shopify.com/s/files/1/bag.jpg?v=1' }],
    variants: [{ price: '420.00', available: false }, { price: '450.00', available: true }],
  };
  const n = normaliseShopify(p, 'https://shop.test/collections/bags', { id: 's', name: 'Shop', gender: 'unisex' }, 'EUR');
  assert.deepEqual(
    { id: n.id, sourceUrl: n.sourceUrl, sourcePrice: n.sourcePrice, sourceCurrency: n.sourceCurrency, category: n.category, gender: n.gender, leather: n.leather, bag: n.bag, available: n.available, image: n.image },
    { id: 's-42', sourceUrl: 'https://shop.test/products/numero-un', sourcePrice: 450, sourceCurrency: 'EUR', category: 'handbags', gender: 'women', leather: true, bag: true, available: true, image: 'https://cdn.shopify.com/s/files/1/bag.jpg?v=1&width=480' },
  );
});

test('extracts Shopify colour variants with their stock, price and variant images', () => {
  const p = {
    id: 43, title: 'The Everyday Tote', handle: 'everyday-tote', product_type: 'Tote Bags',
    options: [{ name: 'Color', values: ['Black', 'Tan'] }],
    images: [
      { src: 'https://cdn.shopify.com/black.jpg', variant_ids: [101] },
      { src: 'https://cdn.shopify.com/tan.jpg', variant_ids: [102] },
    ],
    variants: [
      { id: 101, option1: 'Black', price: '420.00', available: true },
      { id: 102, option1: 'Tan', price: '435.00', available: false },
    ],
  };
  const n = normaliseShopify(p, 'https://shop.test/collections/bags', { id: 's', name: 'Shop' }, 'EUR');
  assert.deepEqual(n.variants.map(({ id, color, sourcePrice, available, image, images }) => ({
    id, color, sourcePrice, available, image, images,
  })), [
    { id: '101', color: 'Black', sourcePrice: 420, available: true, image: 'https://cdn.shopify.com/black.jpg?width=900', images: ['https://cdn.shopify.com/black.jpg?width=900'] },
    { id: '102', color: 'Tan', sourcePrice: 435, available: false, image: 'https://cdn.shopify.com/tan.jpg?width=900', images: ['https://cdn.shopify.com/tan.jpg?width=900'] },
  ]);
  assert.equal(n.color, 'Black');
  assert.equal(n.sourcePrice, 420);
  assert.equal(n.image, 'https://cdn.shopify.com/black.jpg?width=900');
});

test('does not expose a colour-only picker when Shopify has other selectable options', () => {
  const p = {
    id: 44, title: 'Leather Tote', handle: 'leather-tote', product_type: 'Tote Bags',
    options: [{ name: 'Color', values: ['Black', 'Tan'] }, { name: 'Size', values: ['Small', 'Large'] }],
    variants: [
      { id: 201, option1: 'Black', option2: 'Small', price: '200', available: true },
      { id: 202, option1: 'Tan', option2: 'Large', price: '220', available: true },
    ],
    images: [{ src: 'https://cdn.shopify.com/tote.jpg' }],
  };
  const n = normaliseShopify(p, 'https://shop.test/collections/bags', { id: 's', name: 'Shop' }, 'USD');
  assert.equal(n.variants, undefined);
});

test('classifies gender without confusing "women" with "men"', () => {
  assert.equal(classifyGender("Women's leather clutch"), 'women');
  assert.equal(classifyGender("Men's leather briefcase"), 'men');
  assert.equal(classifyGender('Leather weekender', 'unisex'), 'unisex');
});

test('robots.txt: longest matching rule wins, agent-specific group preferred', () => {
  const rules = parseRobots('User-agent: *\nDisallow: /\n\nUser-agent: MasonRougeBot\nDisallow: /checkout\nAllow: /checkout/bags\n', 'MasonRougeBot/1.0');
  assert.equal(isAllowedByRules(rules, '/women/bags'), true);
  assert.equal(isAllowedByRules(rules, '/checkout/cart'), false);
  assert.equal(isAllowedByRules(rules, '/checkout/bags/1'), true);
  assert.equal(isAllowedByRules(parseRobots('User-agent: *\nDisallow: /\n', 'OtherBot'), '/x'), false);
});

test('categorises bags from their titles, falling back by gender', () => {
  assert.equal(categorise('The Leather Weekender'), 'travel');
  assert.equal(categorise('Slim Leather Briefcase'), 'briefcases');
  assert.equal(categorise('Mini Crossbody Bag'), 'crossbody');
  assert.equal(categorise('Card Holder in Calfskin'), 'wallets');
  assert.equal(categorise('The Classic', 'men'), 'briefcases');
  assert.equal(categorise('The Classic', 'women'), 'handbags');
});

test('retail price converts to the store currency and applies the markup', () => {
  const s = { ...DEFAULT_SETTINGS, markupPercent: 20 };
  assert.equal(retailPrice(100, 'SGD', s, null), 120);
  assert.equal(retailPrice(1.03, 'SGD', s, null), 1.23);
  assert.ok(retailPrice(1.03, 'SGD', s, null) <= 1.03 * 1.2);
  assert.equal(retailPrice(100, 'SGD', { ...s, markupPercent: 25 }, null), 120);
  assert.equal(retailPrice(77.5, 'USD', s, { base: 'SGD', USD: 0.775 }), 120);
  assert.equal(retailPrice(59, 'GBP', s, { base: 'USD', GBP: 0.8 }), 120); // wrong base -> fallback rate
  assert.equal(retailPrice(100, 'JPY', s, null), null);
  assert.equal(shippingFor(100, s), 25);
  assert.equal(shippingFor(500, s), 0);
});

test('parseJudgeMe handles both the JSON and the HTML widget formats', () => {
  const json = parseJudgeMe({
    number_of_reviews: 217,
    average_rating: '4.96',
    reviews: [{ reviewer_name: '. D. Robinson', rating: 5, title: 'Great', body_html: '<p>Lovely &amp; sturdy</p>', verified_buyer: true, created_at: '2025-01-02' }],
  });
  assert.deepEqual(json.summary, { rating: 5, count: 217 });
  assert.equal(json.reviews[0].author, 'D. Robinson');
  assert.equal(json.reviews[0].body, 'Lovely & sturdy');
  assert.equal(json.reviews[0].verified, true);

  const html = parseJudgeMe({
    total_count: 3,
    html: `<div class='jdgm-rev ' data-verified-buyer='true' data-score='4'><span class='jdgm-rev__author'>Ann</span><time datetime='2025-03-01'></time><b class='jdgm-rev__title'>Nice</b><div class='jdgm-rev__body'><p>Soft leather</p></div></div>`,
  });
  assert.equal(html.count, 3);
  assert.deepEqual(
    { author: html.reviews[0].author, rating: html.reviews[0].rating, title: html.reviews[0].title, body: html.reviews[0].body, verified: html.reviews[0].verified },
    { author: 'Ann', rating: 4, title: 'Nice', body: 'Soft leather', verified: true },
  );
});

test('parseStamped maps reviews and summary', () => {
  const r = parseStamped({ total: 67, rating: 4.68, data: [{ author: 'Jo', reviewRating: 5, reviewTitle: 'Love it', reviewMessage: 'Beautiful bag', dateCreated: '2024-05-01' }] });
  assert.deepEqual(r.summary, { rating: 4.7, count: 67 });
  assert.equal(r.reviews[0].title, 'Love it');
});

test('parseOkendo reads server-rendered widget reviews', () => {
  const page = `<script type="application/json" data-oke-metafield-data="">{"averageRating":"4.9","reviewCount":201}</script>
    <li class="oke-w-reviews-list-item"><span class="oke-w-reviewer-name">Ilias T.</span><span class="oke-w-reviewer-verified">Verified</span>
    <span>Rated 5 out of 5</span><div class="oke-reviewContent-date"><span>1 year ago</span></div>
    <div class="oke-reviewContent-title">Amazing bag</div><div class="oke-reviewContent-body"><p>Feels great</p></div></li>`;
  const r = parseOkendo(page);
  assert.deepEqual(r.summary, { rating: 4.9, count: 201 });
  assert.equal(r.reviews.length, 1);
  assert.equal(r.reviews[0].author, 'Ilias T.');
  assert.equal(r.reviews[0].rating, 5);
});

test('reviewsFromJsonLd finds ratings on a nested ProductGroup', () => {
  const r = reviewsFromJsonLd([{ '@graph': [{ '@type': 'ProductGroup', aggregateRating: { ratingValue: 4.8, reviewCount: 101 } }] }]);
  assert.deepEqual(r.summary, { rating: 4.8, count: 101 });
});
