import { keywordRegex, matchDocs, productText } from './extract.js';
import { retailPrice } from '../pricing.js';

const DAY = 86400000;
const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const round = (v, d = 0) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
export const median = (a) => {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
// Log-scaled 0-100 relative to the strongest trend in this run.
const relative = (v, max) => (max > 0 ? (100 * Math.log1p(v)) / Math.log1p(max) : 0);

export const isSellable = (p) => p.available !== false && p.sourcePrice > 0 && p.image && p.leather && p.bag;

export function productsMatching(trend, products) {
  const re = keywordRegex(trend.keywords);
  return re ? products.filter((p) => re.test(productText(p))) : [];
}

// Raw, per-trend market signals before normalisation.
export function trendSignals(trend, ctx) {
  const { docs, wiki = {}, searchBaseline = 0, storeProducts = [], catalog = [], reviews = {}, orderUnits = {}, now = Date.now(), lookbackDays = 60, recentDays = 14 } = ctx;
  const matched = matchDocs(trend, docs);
  const recentCut = now - recentDays * DAY;
  const recent = matched.filter((d) => d.publishedAt && Date.parse(d.publishedAt) >= recentCut).length;
  const dated = matched.filter((d) => d.publishedAt).length;
  const recentRate = recent / recentDays;
  const priorRate = (dated - recent) / Math.max(1, lookbackDays - recentDays);
  // +1 smoothing so a single new article doesn't look like infinite growth.
  const momentumRatio = (recentRate * recentDays + 1) / (priorRate * recentDays + 1);

  const launchCut = now - lookbackDays * 1.5 * DAY;
  const inStore = productsMatching(trend, storeProducts.filter(isSellable));
  const launches = inStore.filter((p) => p.createdAt && Date.parse(p.createdAt) >= launchCut);

  const ours = productsMatching(trend, catalog);
  const reviewCount = ours.reduce((s, p) => s + (reviews[p.id]?.summary?.count ?? 0), 0);
  const ratings = ours.map((p) => reviews[p.id]?.summary?.rating).filter((r) => r > 0);
  const units = ours.reduce((s, p) => s + (orderUnits[p.id] ?? 0), 0);

  const w = trend.wiki ? wiki[trend.wiki] : null;
  return {
    mentions: matched.length,
    sources: new Set(matched.map((d) => d.source)).size,
    recentMentions: recent,
    momentumRatio,
    // Relative to the median of the baseline articles, so site-wide Wikipedia traffic swings cancel out.
    searchGrowth: w?.growth == null ? null : w.growth - searchBaseline,
    launches: launches.length,
    launchBrands: new Set(launches.map((p) => p.brand)).size,
    storeMatches: inStore.length,
    coverage: ours.length,
    reviewCount,
    avgRating: ratings.length ? ratings.reduce((s, r) => s + r, 0) / ratings.length : null,
    orderUnits: units,
    evidence: matched
      .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
      .slice(0, 5)
      .map(({ title, url, sourceName, publishedAt }) => ({ title, url, source: sourceName, publishedAt })),
    _inStore: inStore,
    _ours: ours,
  };
}

export function recommend(score, coverage, available) {
  if (score >= 65 && coverage < 6 && available > coverage) return 'Expand range';
  if (score >= 65) return 'Promote';
  if (score >= 45) return 'Test & watch';
  return 'Low priority';
}

// Combines signals into a 0-100 demand score. Missing components (e.g. no Wikipedia article) are left out and the
// remaining weights re-normalised, so a trend isn't penalised for data we couldn't collect.
export function scoreTrends(trends, ctx, { weights, previous = {}, settings, rates } = {}) {
  const W = { buzz: 0.3, momentum: 0.2, search: 0.15, launches: 0.15, customers: 0.2, ...weights };
  const rows = trends.map((t) => ({ trend: t, s: trendSignals(t, ctx) }));
  const buzzRaw = (s) => s.mentions * (1 + 0.25 * Math.max(0, s.sources - 1));
  const custRaw = (s) => s.reviewCount + 20 * s.orderUnits;
  const maxBuzz = Math.max(0, ...rows.map((r) => buzzRaw(r.s)));
  const maxLaunch = Math.max(0, ...rows.map((r) => r.s.launches));
  const maxCust = Math.max(0, ...rows.map((r) => custRaw(r.s)));

  return rows
    .map(({ trend, s }) => {
      const components = {
        buzz: relative(buzzRaw(s), maxBuzz),
        momentum: clamp(50 + 25 * Math.log2(s.momentumRatio)),
        search: s.searchGrowth == null ? null : clamp(50 + 100 * s.searchGrowth),
        launches: maxLaunch ? relative(s.launches, maxLaunch) : null,
        customers: maxCust ? relative(custRaw(s), maxCust) * (s.avgRating ? s.avgRating / 5 : 1) : null,
      };
      if (trend.sentiment != null) components.momentum = clamp(components.momentum + 10 * trend.sentiment);
      const used = Object.entries(components).filter(([, v]) => v != null);
      const wsum = used.reduce((a, [k]) => a + W[k], 0);
      const demandScore = wsum ? used.reduce((a, [k, v]) => a + W[k] * v, 0) / wsum : 0;
      const prices = s._inStore.map((p) => retailPrice(p.sourcePrice, p.sourceCurrency, settings, rates)).filter(Boolean);
      const key = trend.name.toLowerCase();
      const prev = previous[key];
      const { _inStore, _ours, ...signals } = s;
      return {
        key,
        name: trend.name,
        type: trend.type,
        keywords: trend.keywords,
        summary: trend.summary ?? null,
        origins: trend.origins ?? [trend.origin],
        wiki: trend.wiki ?? null,
        demandScore: round(demandScore),
        change: prev?.demandScore != null ? round(demandScore - prev.demandScore) : null,
        components: Object.fromEntries(Object.entries(components).map(([k, v]) => [k, round(v)])),
        confidence: s.mentions >= 8 && s.sources >= 3 && used.length >= 4 ? 'high' : s.mentions >= 3 && s.sources >= 2 ? 'medium' : 'low',
        priceBand: prices.length ? { min: Math.min(...prices), median: median(prices), max: Math.max(...prices), currency: settings?.currency } : null,
        recommendation:
          trend.type === 'brand' ? (demandScore >= 65 ? 'Consider sourcing' : 'Monitor')
          : trend.type === 'theme' ? (demandScore >= 65 ? 'Run campaign' : 'Monitor')
          : recommend(demandScore, s.coverage, s.storeMatches),
        ...signals,
        momentumRatio: round(s.momentumRatio, 2),
        searchGrowth: round(s.searchGrowth, 3),
        avgRating: round(s.avgRating, 2),
      };
    })
    .sort((a, b) => b.demandScore - a.demandScore || b.mentions - a.mentions);
}
