import { load, save } from '../db.js';
import { median } from './demand.js';
import { loadSettings } from '../pricing.js';
import { collectFeeds, collectStores, collectWiki } from './collect.js';
import { extractTrends, llmConfig } from './extract.js';
import { scoreTrends } from './demand.js';
import { planTrendScan } from './automate.js';

export const DEFAULT_TREND_CONFIG = { lookbackDays: 60, recentDays: 14, feeds: [], wikipedia: [], llm: {}, scoring: {}, automation: {} };

// Full pipeline: collect → LLM trend extraction → demand evaluation → trend-driven scan.
// Writes data/trends.json (report), data/trend-picks.json (catalogue additions) and data/trends-history.json.
export async function runTrendAgent({ delayMs = 1500, log = console.log, scan = true, llm = llmConfig(), now = Date.now() } = {}) {
  const config = { ...DEFAULT_TREND_CONFIG, ...(await load('trend-sources', {})) };
  const { sources = [] } = await load('sources', { sources: [] });
  const external = await load('external', { items: [], rates: null });
  const reviews = await load('reviews', { products: {} });
  const orders = await load('orders', []);
  const history = await load('trends-history', []);
  const settings = await loadSettings();

  log('[trends] 1/4 collecting signals');
  const feeds = await collectFeeds(config, { delayMs, log, now });
  // Feeds only expose their latest items, so articles are kept across runs (within the lookback) to build history.
  const since = now - config.lookbackDays * 86400000;
  const stored = await load('trend-docs', []);
  const docMap = new Map([...stored, ...feeds.docs].filter((d) => !d.publishedAt || Date.parse(d.publishedAt) >= since).map((d) => [d.id, d]));
  const docs = [...docMap.values()];
  const storedIds = new Set(stored.map((d) => d.id));
  const newArticles = feeds.docs.filter((d) => !storedIds.has(d.id)).length;
  await save('trend-docs', docs);
  const stores = await collectStores(sources, { pages: config.automation.storePages ?? 2, delayMs, log });

  log(`[trends] 2/4 extracting trends from ${docs.length} articles (${newArticles} new) (${llm ? `LLM ${llm.model}` : 'lexicon — set LLM_API_KEY for LLM extraction'})`);
  const extracted = await extractTrends(docs, { llm, options: config.llm, log });
  const candidates = extracted.trends.sort((a, b) => b.evidence.length - a.evidence.length).slice(0, config.llm.maxTrends ?? 40);

  log('[trends] 3/4 evaluating market demand');
  const wikiArticles = [...config.wikipedia, ...candidates.map((t) => t.wiki)];
  const wiki = await collectWiki(wikiArticles, { delayMs, log, now });
  const growths = config.wikipedia.map((a) => wiki[a]?.growth).filter((g) => g != null);
  const searchBaseline = median(growths) ?? 0;
  const orderUnits = {};
  for (const o of orders.filter((x) => x.status !== 'cancelled')) for (const l of o.lines) orderUnits[l.id] = (orderUnits[l.id] ?? 0) + l.qty;
  const previous = history.at(-1)?.trends ?? {};
  const scored = scoreTrends(
    candidates,
    { docs, wiki, searchBaseline, storeProducts: stores.products, catalog: external.items, reviews: reviews.products, orderUnits, now, lookbackDays: config.lookbackDays, recentDays: config.recentDays },
    { weights: config.scoring.weights, previous, settings, rates: external.rates },
  );

  log('[trends] 4/4 planning the trend-driven scan');
  const plan = planTrendScan(scored, { storeProducts: stores.products, existing: external.items, sources, options: config.automation });
  if (scan) {
    await save('trend-picks', { generatedAt: new Date(now).toISOString(), activeTrends: plan.activeTrends, tags: plan.tags, items: plan.items });
  }

  const report = {
    generatedAt: new Date(now).toISOString(),
    mode: extracted.mode,
    llmError: extracted.error ?? null,
    articles: docs.length,
    newArticles,
    storeProducts: stores.products.length,
    market: { searchBaseline, articles: config.wikipedia.map((a) => wiki[a]).filter(Boolean) },
    trends: scored,
    automation: { applied: scan, activeTrends: plan.activeTrends, actions: plan.actions, added: plan.items.length, tagged: Object.keys(plan.tags).length },
    sourceSuggestions: plan.sourceSuggestions,
    collection: [...feeds.report, ...stores.report],
  };
  await save('trends', report);
  const snapshot = Object.fromEntries(scored.map((t) => [t.key, { demandScore: t.demandScore, mentions: t.mentions }]));
  await save('trends-history', [...history, { runAt: report.generatedAt, trends: snapshot }].slice(-52));
  return report;
}
