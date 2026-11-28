import { isSellable, productsMatching } from './demand.js';

const DEFAULTS = { minDemandScore: 45, maxTrends: 8, maxItemsPerTrend: 6, maxItemsPerSource: 4 };
// Only trends that describe the product itself can drive the scanner; themes and brands are reported only.
export const SCANNABLE_TYPES = ['silhouette', 'material', 'colour', 'detail'];

// Turns the scored trends into scanner actions: picks in-stock leather bags matching the strongest product trends
// from the brands' full stores (beyond the configured collections) and tags catalogue items with their trends.
export function planTrendScan(scored, { storeProducts, existing, sources = [], options = {} }) {
  const o = { ...DEFAULTS, ...options };
  const active = scored.filter((t) => SCANNABLE_TYPES.includes(t.type) && t.demandScore >= o.minDemandScore).slice(0, o.maxTrends);
  const existingUrls = new Set(existing.map((p) => p.sourceUrl));
  const pool = storeProducts
    .filter((p) => isSellable(p) && !existingUrls.has(p.sourceUrl))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')); // newest launches first
  const picks = new Map();
  const perSource = {};
  const actions = [];

  for (const t of active) {
    let added = 0;
    for (const p of productsMatching(t, pool)) {
      if (added >= o.maxItemsPerTrend) break;
      const pick = picks.get(p.sourceUrl);
      if (pick) {
        pick.trends.push(t.name);
        continue;
      }
      if ((perSource[p.sourceId] ?? 0) >= o.maxItemsPerSource) continue;
      perSource[p.sourceId] = (perSource[p.sourceId] ?? 0) + 1;
      const { available, leather, bag, createdAt, tags, productType, sourceId, ...item } = p;
      picks.set(p.sourceUrl, { ...item, trendPick: true, trends: [t.name] });
      added += 1;
    }
    actions.push({ trend: t.name, demandScore: t.demandScore, recommendation: t.recommendation, keywords: t.keywords, added, alreadyStocked: t.coverage });
  }

  const items = [...picks.values()];
  const tags = {};
  for (const p of [...existing, ...items]) {
    const names = active.filter((t) => productsMatching(t, [p]).length).map((t) => t.name);
    if (names.length) tags[p.id] = names;
  }

  const configured = new Set(sources.map((s) => s.name.toLowerCase()));
  const sourceSuggestions = scored
    .filter((t) => t.type === 'brand' && t.mentions >= 3 && !configured.has(t.name.toLowerCase()))
    .map((t) => ({ brand: t.name, mentions: t.mentions, demandScore: t.demandScore, note: 'Not a configured source — check for a Shopify store and an affiliate/wholesale programme before adding.' }));

  return { activeTrends: active.map((t) => t.name), actions, items, tags, sourceSuggestions };
}
