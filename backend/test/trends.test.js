import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, pageviewGrowth } from '../src/trends/collect.js';
import { keywordRegex, sanitiseLlmTrends, extractTrends } from '../src/trends/extract.js';
import { scoreTrends } from '../src/trends/demand.js';
import { planTrendScan } from '../src/trends/automate.js';

const NOW = Date.parse('2026-11-26T00:00:00Z');
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();

test('parses RSS (CDATA, entities) and Atom feeds and rejects non-http links', () => {
  const rss = `<rss><channel><item><title><![CDATA[The East-West Bag &amp; Why It&#8217;s Back]]></title>
    <link>https://mag.test/a</link><pubDate>Tue, 24 Nov 2026 10:00:00 +0000</pubDate><category>Bags</category>
    <description><![CDATA[<p>Suede <b>everywhere</b>.</p>]]></description></item>
    <item><title>Bad</title><link>javascript:alert(1)</link></item></channel></rss>`;
  const [a, b] = parseFeed(rss, { id: 'm', name: 'Mag' });
  assert.equal(a.title, 'The East-West Bag & Why It’s Back');
  assert.equal(a.snippet, 'Suede everywhere .');
  assert.deepEqual([a.url, a.publishedAt, a.categories], ['https://mag.test/a', '2026-11-24T10:00:00.000Z', ['Bags']]);
  assert.equal(b.url, null);

  const atom = `<feed><entry><title>Bowling bags</title><link rel="alternate" href="https://blog.test/b"/><updated>2026-11-20T00:00:00Z</updated><summary>Hi</summary></entry></feed>`;
  assert.deepEqual(parseFeed(atom, { id: 'b', name: 'Blog' }).map((d) => [d.title, d.url]), [['Bowling bags', 'https://blog.test/b']]);
});

test('keyword regex matches whole phrases, plurals and hyphen/space variants only', () => {
  const re = keywordRegex(['east-west', 'hobo']);
  assert.ok(re.test('two east west bags'));
  assert.ok(re.test('the eastwest tote'));
  assert.ok(re.test('hobos are back'));
  assert.ok(!re.test('southeast-western'));
  assert.ok(!re.test('hobonichi planner'));
});

test('pageview growth compares the last 3 months with the 3 before', () => {
  const items = [100, 100, 100, 100, 100, 100, 150, 150, 150].map((views) => ({ views }));
  assert.deepEqual(pageviewGrowth(items), { recent: 150, prior: 100, growth: 0.5 });
  assert.equal(pageviewGrowth(items.slice(0, 4)).growth, null);
});

const docs = [
  { id: 'd1', source: 'a', sourceName: 'A', title: 'East-west bags are the shape of the season', snippet: '', categories: [], publishedAt: daysAgo(2) },
  { id: 'd2', source: 'b', sourceName: 'B', title: 'Why everyone wants an east west shoulder bag', snippet: '', categories: [], publishedAt: daysAgo(5) },
  { id: 'd3', source: 'c', sourceName: 'C', title: 'Suede is back for autumn', snippet: 'Chocolate suede bags', categories: [], publishedAt: daysAgo(40) },
];

test('LLM trends are validated and grounded in real documents', () => {
  const raw = {
    trends: [
      { name: 'East-west bags', type: 'silhouette', keywords: ['East-West', 'bag', 'leather'], evidence: ['d1', 'made-up'], sentiment: 3, summary: 'x' },
      { name: 'Hallucinated', type: 'colour', keywords: ['neon'], evidence: ['nope'] },
      { name: 'No keywords', type: 'weird', keywords: ['trend'], evidence: ['d1'] },
    ],
  };
  const out = sanitiseLlmTrends(raw, new Set(['d1', 'd2', 'd3']));
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].keywords, out[0].evidence, out[0].sentiment], [['east-west'], ['d1'], 1]);
});

test('extractTrends merges LLM output with the lexicon and falls back when the LLM fails', async () => {
  const llm = { baseUrl: 'http://llm.test/v1', apiKey: 'k', model: 'test-model' };
  let request;
  const ok = async (url, init) => {
    request = { url, body: JSON.parse(init.body) };
    const content = JSON.stringify({ trends: [{ name: 'East-West Silhouettes', type: 'silhouette', keywords: ['east-west', 'elongated'], evidence: ['d1'], sentiment: 0.8, summary: 'Long, narrow bags.' }] });
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }));
  };
  const res = await extractTrends(docs, { llm, fetchImpl: ok });
  assert.equal(res.mode, 'llm:test-model');
  assert.equal(request.url, 'http://llm.test/v1/chat/completions');
  assert.equal(request.body.response_format.type, 'json_object');
  const ew = res.trends.find((t) => t.keywords.includes('east-west'));
  assert.equal(ew.name, 'East-West Silhouettes'); // LLM wording wins over the lexicon entry
  assert.deepEqual(ew.origins, ['llm', 'lexicon']);
  assert.deepEqual(ew.evidence.sort(), ['d1', 'd2']);

  const failing = async () => new Response('rate limited', { status: 429 });
  const fallback = await extractTrends(docs, { llm, fetchImpl: failing });
  assert.equal(fallback.mode, 'lexicon (LLM failed)');
  assert.ok(fallback.trends.some((t) => t.name === 'East-west bags'));
});

const product = (id, name, extra = {}) => ({
  id, name, sourceUrl: `https://shop.test/products/${id}`, sourceId: extra.sourceId ?? 's1', brand: 'Shop', category: 'handbags', color: null,
  description: '', image: 'https://shop.test/i.jpg', sourcePrice: 300, sourceCurrency: 'SGD', available: true, leather: true, bag: true, createdAt: daysAgo(10), ...extra,
});
const settings = { currency: 'SGD', markupPercent: 20, fallbackRates: {} };

test('demand score rewards recent buzz, launches and search growth; missing signals are re-weighted', () => {
  const trends = [
    { name: 'East-west bags', type: 'silhouette', keywords: ['east-west'], evidence: [], sentiment: null, wiki: 'East' },
    { name: 'Suede', type: 'material', keywords: ['suede'], evidence: [], sentiment: null },
  ];
  const storeProducts = [product('p1', 'East-West Bag'), product('p2', 'East West Tote', { sourceId: 's2' }), product('p3', 'Suede Hobo', { createdAt: daysAgo(400) })];
  const [first, second] = scoreTrends(
    trends,
    { docs, wiki: { East: { growth: 0.1 } }, searchBaseline: -0.3, storeProducts, catalog: [], now: NOW },
    { settings, previous: { 'east-west bags': { demandScore: 50 } } },
  );
  assert.equal(first.name, 'East-west bags');
  assert.deepEqual([first.mentions, first.sources, first.recentMentions, first.launches, first.coverage], [2, 2, 2, 2, 0]);
  assert.equal(first.searchGrowth, 0.4); // +10% vs a -30% baseline
  assert.ok(first.components.momentum > 50 && second.components.momentum < 50);
  assert.equal(second.components.search, null);
  assert.equal(first.change, first.demandScore - 50);
  assert.deepEqual(first.priceBand, { min: 360, median: 360, max: 360, currency: 'SGD' });
  assert.equal(first.recommendation, 'Expand range');
});

test('trend scan picks new, sellable matching bags with caps and never scans themes or brands', () => {
  const scored = [
    { name: 'East-west bags', type: 'silhouette', keywords: ['east-west'], demandScore: 80, coverage: 0 },
    { name: 'Gifting season', type: 'theme', keywords: ['gift'], demandScore: 90, coverage: 0 },
    { name: 'Khaite', type: 'brand', keywords: ['khaite'], demandScore: 70, mentions: 4 },
    { name: 'Suede', type: 'material', keywords: ['suede'], demandScore: 30, coverage: 0 },
  ];
  const existing = [product('old', 'East-West Classic')];
  const storeProducts = [
    existing[0],
    product('a', 'East-West Mini', { createdAt: daysAgo(1) }),
    product('b', 'East West Shoulder', { createdAt: daysAgo(3) }),
    product('c', 'East-West Tote', { createdAt: daysAgo(5) }), // over the per-source cap
    product('d', 'East-West Gift Box', { bag: false }),
    product('e', 'East-West Pouch', { sourceId: 's2', available: false }),
    product('f', 'Gift Suede Tote', { sourceId: 's2' }),
  ];
  const plan = planTrendScan(scored, { storeProducts, existing, sources: [{ name: 'Shop' }], options: { maxItemsPerSource: 2, minDemandScore: 45 } });
  assert.deepEqual(plan.activeTrends, ['East-west bags']);
  assert.deepEqual(plan.items.map((i) => i.id), ['a', 'b']);
  assert.ok(plan.items.every((i) => i.trendPick && !('leather' in i) && !('createdAt' in i)));
  assert.deepEqual(plan.tags, { old: ['East-west bags'], a: ['East-west bags'], b: ['East-west bags'] });
  assert.deepEqual(plan.sourceSuggestions.map((s) => s.brand), ['Khaite']);
});
