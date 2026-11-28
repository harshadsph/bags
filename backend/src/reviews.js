// Collects customer reviews for curated products from the review platforms the brands' own stores use
// (Judge.me, Stamped, Okendo, schema.org JSON-LD) plus store-level Trustpilot ratings. Every review keeps
// its original platform so it can be attributed honestly on the product page.
import { load, save } from './db.js';
import { isAllowed } from './robots.js';
import { USER_AGENT, extractJsonLd, fetchJson, fetchPage, sleep } from './scanner.js';

const MAX_REVIEWS = 5;
const TRUSTPILOT_TEMPLATE = '53aa8807dec7e10d38f59f32'; // public "mini" TrustBox data

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function toText(html, max = 800) {
  const text = String(html ?? '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
      if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1)));
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text;
}

const round1 = (n) => Math.round(n * 10) / 10;
const pick = (re, str) => str.match(re)?.[1]?.trim() || null;
const valid = (r) => r.rating >= 1 && r.rating <= 5 && (r.body || r.title);

// Identifies which review platform a product page uses and the public keys needed to query it.
export function detectPlatforms(html) {
  const shop = pick(/Shopify\.shop\s*=\s*["']([^"']+)["']/, html);
  return {
    shop,
    productId: pick(/"product"\s*:\s*\{\s*"id"\s*:\s*(\d+)/, html) || pick(/shopify-(\d{6,})/, html),
    judgeme: /jdgmSettings\s*=/.test(html) && shop ? shop : null,
    stamped: pick(/(pubkey-[A-Za-z0-9]{20,})/, html),
    okendo: /data-oke-metafield-data/.test(html),
    trustpilot: pick(/businessunit-id=["']([a-f0-9]{24})["']/i, html),
  };
}

// Judge.me answers in one of two widget formats: structured JSON (newer) or pre-rendered HTML (older).
export function parseJudgeMe(data) {
  if (Array.isArray(data?.reviews)) {
    const reviews = data.reviews
      .map((r) => ({
        author: r.is_anonymous_reviewer ? 'Anonymous' : toText(r.reviewer_name).replace(/^[^\p{L}\p{N}]+/u, '') || 'Anonymous',
        rating: Number(r.rating),
        title: toText(r.title, 140),
        body: toText(r.body_html),
        date: r.created_at || null,
        verified: Boolean(r.verified_buyer),
        location: r.location || null,
      }))
      .filter(valid);
    const count = Number(data.number_of_reviews) || 0;
    return { summary: count ? { rating: round1(Number(data.average_rating)), count } : null, reviews };
  }
  const reviews = String(data?.html ?? '')
    .split(/<div class=['"]jdgm-rev /)
    .slice(1)
    .map((chunk) => ({
      author: toText(pick(/jdgm-rev__author['"]>([^<]*)</, chunk)) || 'Anonymous',
      rating: Number(pick(/data-score=['"](\d(?:\.\d)?)['"]/, chunk)),
      title: toText(pick(/jdgm-rev__title['"]>([^<]*)</, chunk), 140),
      body: toText(pick(/jdgm-rev__body['"]>([\s\S]*?)<\/div>/, chunk)),
      date: pick(/datetime=['"]([^'"]+)['"]/, chunk),
      verified: /data-verified-buyer=['"]true['"]/.test(chunk),
    }))
    .filter(valid);
  const count = Number(data?.total_count) || 0;
  return { summary: null, count, reviews };
}

export function parseOkendo(html) {
  const meta = pick(/data-oke-metafield-data[^>]*>\s*(\{[^<]*\})/, html);
  let summary = null;
  try {
    const m = JSON.parse(meta);
    if (Number(m.reviewCount) > 0) summary = { rating: round1(Number(m.averageRating)), count: Number(m.reviewCount) };
  } catch {
    /* no aggregate on page */
  }
  const seen = new Set();
  const reviews = html
    .split(/<li class="oke-w-reviews-list-item">/)
    .slice(1)
    .map((chunk) => ({
      author: toText(pick(/oke-w-reviewer-name">([^<]*)</, chunk)) || 'Anonymous',
      rating: Number(pick(/Rated (\d(?:\.\d)?) out of 5/, chunk)),
      title: toText(pick(/oke-reviewContent-title[^>]*>([^<]*)</, chunk), 140),
      body: toText(pick(/oke-reviewContent-body[^>]*>([\s\S]*?)<\/div>/, chunk)),
      dateText: toText(pick(/oke-reviewContent-date"><span>([^<]*)</, chunk)),
      verified: /oke-w-reviewer-verified/.test(chunk),
    }))
    .filter((r) => valid(r) && !seen.has(r.author + r.title) && seen.add(r.author + r.title));
  return { summary, reviews };
}

export function parseStamped(data) {
  const reviews = (data?.data || [])
    .map((r) => ({
      author: toText(r.author) || 'Anonymous',
      rating: Number(r.reviewRating),
      title: toText(r.reviewTitle, 140),
      body: toText(r.reviewMessage),
      date: r.dateCreated || null,
      location: r.location || null,
    }))
    .filter(valid);
  const count = Number(data?.total) || 0;
  return { summary: count ? { rating: round1(Number(data.rating)), count } : null, reviews };
}

// Any node carrying ratings (Product, ProductGroup, …), anywhere in the JSON-LD tree.
function ratedNodes(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => ratedNodes(n, out));
  else if (node && typeof node === 'object') {
    if (node.aggregateRating || node.review) out.push(node);
    Object.values(node).forEach((v) => typeof v === 'object' && ratedNodes(v, out));
  }
  return out;
}

export function reviewsFromJsonLd(blocks) {
  for (const product of ratedNodes(blocks)) {
    const agg = product.aggregateRating;
    const count = Number(agg?.reviewCount ?? agg?.ratingCount);
    const reviews = []
      .concat(product.review ?? [])
      .map((r) => ({
        author: toText(r.author?.name ?? r.author) || 'Anonymous',
        rating: Number(r.reviewRating?.ratingValue),
        title: toText(r.name, 140),
        body: toText(r.reviewBody ?? r.description),
        date: r.datePublished || null,
      }))
      .filter(valid);
    if (count > 0 || reviews.length) {
      return { summary: count > 0 ? { rating: round1(Number(agg.ratingValue)), count } : null, reviews, platform: toText(agg?.description) || null };
    }
  }
  return { summary: null, reviews: [] };
}

async function politeGet(url, kind, delayMs) {
  if (!(await isAllowed(url, USER_AGENT))) throw new Error(`robots.txt disallows ${new URL(url).host}`);
  await sleep(delayMs);
  return kind === 'json' ? fetchJson(url) : fetchPage(url);
}

async function productReviews(item, shopifyId, delayMs) {
  const html = await politeGet(item.sourceUrl, 'html', delayMs);
  const found = detectPlatforms(html);
  const ld = reviewsFromJsonLd(extractJsonLd(html));
  const productId = shopifyId || found.productId;
  let result = { platform: null, summary: null, reviews: [] };

  if (found.stamped && productId && found.shop) {
    const url = `https://stamped.io/api/widget/reviews?productId=${productId}&apiKey=${found.stamped}&storeUrl=${found.shop}&take=${MAX_REVIEWS}`;
    result = { platform: 'Stamped', ...parseStamped(await politeGet(url, 'json', delayMs)) };
  } else if (found.judgeme && productId) {
    const url = `https://judge.me/reviews/reviews_for_widget?url=${found.judgeme}&shop_domain=${found.judgeme}&platform=shopify&page=1&per_page=${MAX_REVIEWS}&product_id=${productId}`;
    const { summary, count, reviews } = parseJudgeMe(await politeGet(url, 'json', delayMs));
    // The HTML format has no average, so fall back to the page's JSON-LD (or the shown reviews).
    const rating = ld.summary?.rating ?? (reviews.length ? round1(reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) : 0);
    result = { platform: 'Judge.me', summary: summary ?? (count && rating ? { rating, count } : null), reviews };
  } else if (found.okendo) {
    result = { platform: 'Okendo', ...parseOkendo(html) };
  }
  // Some themes put the store-wide Trustpilot score in product JSON-LD; that isn't a product rating (it's shown as the store rating).
  const storeWide = /trustpilot/i.test(ld.platform || '');
  if (!storeWide && !result.summary && !result.reviews.length && (ld.summary || ld.reviews.length)) {
    result = { platform: ld.platform?.replace(/\s*reviews?$/i, '') || 'Brand website', summary: ld.summary, reviews: ld.reviews };
  }
  return { ...result, reviews: result.reviews.slice(0, MAX_REVIEWS), trustpilot: found.trustpilot };
}

async function trustpilotRating(businessUnitId, delayMs) {
  const url = `https://widget.trustpilot.com/trustbox-data/${TRUSTPILOT_TEMPLATE}?businessUnitId=${businessUnitId}&locale=en-US`;
  const { businessUnit: bu } = await politeGet(url, 'json', delayMs);
  if (!bu?.numberOfReviews?.total) return null;
  return { platform: 'Trustpilot', name: bu.displayName, rating: bu.trustScore, count: bu.numberOfReviews.total, url: `https://www.trustpilot.com/review/${bu.identifyingName}` };
}

export async function scanReviews({ delayMs = 1000, log = console.log } = {}) {
  const { sources } = await load('sources', { sources: [] });
  const external = await load('external', { items: [] });
  const picks = await load('trend-picks', { items: [] });
  const items = [...external.items, ...picks.items.filter((p) => !external.items.some((e) => e.id === p.id))];
  // Longest id first so "von-baer-women" wins over a hypothetical "von-baer" prefix.
  const byPrefix = [...sources].sort((a, b) => b.id.length - a.id.length);
  const products = {};
  const stores = {};
  const report = {};

  for (const item of items) {
    const source = byPrefix.find((s) => item.id.startsWith(`${s.id}-`));
    const sourceId = source?.id ?? 'unknown';
    const shopifyId = source?.type === 'shopify' ? item.id.slice(sourceId.length + 1) : null;
    report[sourceId] ??= { source: source?.name ?? sourceId, products: 0, withReviews: 0, platform: null, errors: 0 };
    report[sourceId].products++;
    try {
      const { trustpilot, ...r } = await productReviews(item, shopifyId, delayMs);
      if (r.summary || r.reviews.length) {
        products[item.id] = r;
        report[sourceId].withReviews++;
        report[sourceId].platform ??= r.platform;
      }
      if (trustpilot && !(sourceId in stores)) {
        stores[sourceId] = await trustpilotRating(trustpilot, delayMs).catch(() => null);
      }
    } catch (err) {
      report[sourceId].errors++;
      report[sourceId].lastError = err.message;
    }
  }
  for (const r of Object.values(report)) log(`[reviews] ${r.source}: ${r.withReviews}/${r.products} products with reviews${r.platform ? ` (${r.platform})` : ''}${r.errors ? `, ${r.errors} errors: ${r.lastError}` : ''}`);

  const result = { scannedAt: new Date().toISOString(), report: Object.values(report), products, stores: Object.fromEntries(Object.entries(stores).filter(([, v]) => v)) };
  await save('reviews', result);
  return result;
}
