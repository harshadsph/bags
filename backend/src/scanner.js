import { createHash } from 'node:crypto';
import { load, save } from './db.js';
import { isAllowed } from './robots.js';
import { loadSettings } from './pricing.js';

export const USER_AGENT = 'MasonRougeBot/1.0 (+https://masonrouge.com)';
const LEATHER = /\b(leather|cuir|pelle|leder|calfskin|lambskin|nappa|suede|saffiano)\b/i;
const BAG = /\b(bag|handbag|tote|clutch|satchel|backpack|crossbody|messenger|briefcase|wallet|hobo|shoulder|duffle|holdall|pouch|purse|weekender|duffel|portfolio|sac|cabas)(e?s)?\b/i;
const WOMEN = /\b(women|woman|ladies|lady|female)\b/i;
const MEN = /\b(men|man|gents|gentlemen|male)\b/i;
const COLOR_OPTION = /^(?:colou?r)(?:\s*(?:name|way))?$|^shade$/i;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shortHash = (v) => createHash('sha1').update(String(v)).digest('hex').slice(0, 10);

// First match wins, so more specific categories come before generic ones.
const CATEGORY_RULES = [
  ['wallets', /\b(wallet|card ?holder|card case|coin purse)s?\b/i],
  ['backpacks', /\b(backpack|rucksack)s?\b/i],
  ['travel', /\b(holdall|weekender|duffle|duffel|travel|carry[- ]?on|luggage|overnight)s?\b/i],
  ['briefcases', /\b(briefcase|brief|portfolio|laptop|attach[eé]|document|work ?bag|business)s?\b/i],
  ['clutches', /\b(clutch|pouch|evening|wristlet)(e?s)?\b/i],
  ['totes', /\b(tote|cabas|shopper)s?\b/i],
  ['crossbody', /\b(crossbody|cross[- ]body|sling|messenger|camera bag|saddle|belt bag|bum bag)s?\b/i],
  ['handbags', /\b(handbag|top[- ]?handle|shoulder|hobo|bucket|satchel|baguette|purse|sac)s?\b/i],
];

export function categorise(str, gender) {
  for (const [id, re] of CATEGORY_RULES) if (re.test(str)) return id;
  return gender === 'men' ? 'briefcases' : 'handbags';
}

// "Moon Sling - Chocolate Suede" -> "Chocolate Suede"
const colourFromTitle = (title) => title.split(/\s+[-–|]\s+/)[1]?.trim() || null;

const summarise = (str, max = 600) => {
  const t = str.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t;
};

function first(v) {
  return Array.isArray(v) ? v[0] : v;
}

function text(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) return v.map(text).join(' ');
  if (typeof v === 'object') return text(v.name ?? v['@value'] ?? '');
  return String(v);
}

function absolute(u, base) {
  try {
    if (!u) return null;
    const url = new URL(u, base);
    // Scraped URLs are rendered as links/images, so reject javascript:, data:, etc.
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function typeIs(node, t) {
  const types = [].concat(node?.['@type'] ?? []);
  return types.some((x) => String(x).toLowerCase() === t.toLowerCase());
}

// Walk any JSON-LD structure (arrays, @graph, ItemList, ProductGroup) and collect Product nodes.
export function collectProducts(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    node.forEach((n) => collectProducts(n, out));
    return out;
  }
  if (typeIs(node, 'Product')) out.push(node);
  for (const key of ['@graph', 'itemListElement', 'item', 'hasVariant', 'mainEntity']) {
    if (node[key]) collectProducts(node[key], out);
  }
  return out;
}

export function extractJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      blocks.push(JSON.parse(m[1].trim()));
    } catch {
      /* ignore malformed blocks */
    }
  }
  return blocks;
}

export function classifyGender(str, fallback = 'unisex') {
  const w = WOMEN.test(str);
  const m = MEN.test(str);
  if (w && !m) return 'women';
  if (m && !w) return 'men';
  return fallback;
}

export function normalise(p, pageUrl, source) {
  const offer = first(p.offers?.offers ?? p.offers ?? {}) || {};
  const priceSpec = first(offer.priceSpecification) || {};
  const price = Number(offer.price ?? offer.lowPrice ?? priceSpec.price);
  const name = text(p.name).trim();
  const url = absolute(offer.url || p.url, pageUrl) || pageUrl;
  const description = text(p.description);
  const haystack = `${name} ${description} ${text(p.material)} ${text(p.category)} ${text(p.audience?.suggestedGender)} ${url}`;
  const gender = classifyGender(haystack, source.gender || 'unisex');
  const images = [].concat(p.image ?? []).map((i) => absolute(i?.url ?? i, pageUrl)).filter(Boolean).slice(0, 4);
  return {
    id: `${source.id}-${shortHash(p.sku || p.productID || url)}`,
    name,
    brand: text(p.brand).trim() || source.name,
    category: categorise(`${name} ${text(p.category)}`, gender),
    gender,
    color: colourFromTitle(name),
    material: 'Leather',
    description: summarise(description),
    image: images[0] ?? null,
    images,
    retailer: source.name,
    sourceUrl: url,
    sourcePrice: Number.isFinite(price) ? price : null,
    sourceCurrency: offer.priceCurrency || priceSpec.priceCurrency || source.currency || 'USD',
    leather: LEATHER.test(haystack),
    bag: BAG.test(haystack),
  };
}

export async function fetchPage(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const stripHtml = (html) => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

// Shopify CDN images accept a width parameter; request a thumbnail instead of the full-size original.
function shopifyThumb(src, width = 480) {
  const url = absolute(src);
  if (!url) return null;
  const u = new URL(url);
  if (u.hostname.endsWith('shopify.com') || u.pathname.includes('/cdn/shop/')) u.searchParams.set('width', String(width));
  return u.href;
}

export function normaliseShopify(p, collectionUrl, source, currency) {
  const origin = new URL(collectionUrl).origin;
  const sourceVariants = p.variants || [];
  const variant = sourceVariants.find((v) => v.available) || sourceVariants[0] || {};
  const colorOptionIndex = (p.options || []).findIndex((option) => COLOR_OPTION.test(String(option.name || '').trim()));
  const hasOtherVariantOptions = (p.options || []).some((option, index) => (
    index !== colorOptionIndex && new Set(option.values || []).size > 1
  ));
  const productImages = (p.images || [])
    .map((image) => ({ id: image.id, src: shopifyThumb(image.src, 900), variantIds: image.variant_ids || [] }))
    .filter((image) => image.src);
  const colorVariants = colorOptionIndex < 0 || hasOtherVariantOptions
    ? []
    : sourceVariants.map((sourceVariant) => {
      const color = String(sourceVariant[`option${colorOptionIndex + 1}`] || '').trim();
      const variantImages = productImages
        .filter((image) => image.variantIds.some((id) => String(id) === String(sourceVariant.id)))
        .map((image) => image.src);
      const featuredImage = shopifyThumb(sourceVariant.featured_image?.src, 900);
      const images = [...new Set([featuredImage, ...variantImages].filter(Boolean))];
      return {
        id: String(sourceVariant.id),
        color,
        sourcePrice: Number.isFinite(Number(sourceVariant.price)) ? Number(sourceVariant.price) : null,
        sourceCurrency: source.currency || currency || 'USD',
        available: Boolean(sourceVariant.available),
        image: images[0] || null,
        images,
      };
    }).filter((item) => item.color);
  const uniqueColorVariants = [...colorVariants.reduce((byColor, item) => {
    const current = byColor.get(item.color);
    if (!current || (!current.available && item.available)) byColor.set(item.color, item);
    return byColor;
  }, new Map()).values()];
  const variants = new Set(uniqueColorVariants.map((item) => item.color)).size > 1 ? uniqueColorVariants : [];
  const defaultVariant = variants.find((item) => item.available) || variants[0];
  const name = String(p.title || '').trim();
  const tags = [].concat(p.tags || []).join(' ').replace(/[_-]/g, ' '); // e.g. "material_leather", "type_sacs"
  const description = stripHtml(p.body_html);
  const haystack = `${name} ${description} ${tags} ${p.product_type} ${collectionUrl.replace(/[_-]/g, ' ')}`;
  const gender = classifyGender(`${name} ${p.product_type} ${tags}`, source.gender || 'unisex');
  const images = productImages.slice(0, 10).map((image) => image.src);
  const selectedImages = defaultVariant?.images.length ? defaultVariant.images : images;
  return {
    id: `${source.id}-${p.id}`,
    name,
    brand: p.vendor || source.name,
    category: categorise(`${name} ${p.product_type || ''} ${collectionUrl.split('/').pop().replace(/[_-]/g, ' ')}`, gender),
    gender,
    color: defaultVariant?.color || colourFromTitle(name),
    material: 'Leather',
    description: summarise(description),
    image: defaultVariant?.image || shopifyThumb(p.images?.[0]?.src) || images[0] || null,
    images: selectedImages,
    ...(variants.length ? { variants } : {}),
    retailer: source.name,
    sourceUrl: `${origin}/products/${p.handle}`,
    sourcePrice: Number.isFinite(Number(defaultVariant?.sourcePrice ?? variant.price)) ? Number(defaultVariant?.sourcePrice ?? variant.price) : null,
    sourceCurrency: source.currency || currency || 'USD',
    leather: LEATHER.test(haystack),
    bag: BAG.test(haystack),
    available: sourceVariants.some((v) => v.available),
  };
}

// Shopify stores expose a public JSON feed per collection at /collections/<handle>/products.json.
async function scanShopify(source, url) {
  const feedUrl = `${url.replace(/\/$/, '')}/products.json?limit=250`;
  if (!(await isAllowed(feedUrl, USER_AGENT))) throw new Error('Blocked by robots.txt — skipped');
  const meta = await fetchJson(`${new URL(url).origin}/meta.json`).catch(() => ({}));
  const { products = [] } = await fetchJson(feedUrl);
  return products.map((p) => normaliseShopify(p, url, source, meta.currency));
}

async function scanJsonLd(source, url) {
  if (!(await isAllowed(url, USER_AGENT))) throw new Error('Blocked by robots.txt — skipped');
  const html = await fetchPage(url);
  return extractJsonLd(html)
    .flatMap((b) => collectProducts(b))
    .map((p) => ({ ...normalise(p, url, source), available: true }));
}

// Interleave sources so one large store doesn't dominate the catalogue.
function roundRobin(groups) {
  const out = [];
  for (let i = 0; groups.some((g) => i < g.length); i++) groups.forEach((g) => i < g.length && out.push(g[i]));
  return out;
}

// Exchange rates with the store currency as base, e.g. { base: 'SGD', USD: 0.77 } means 1 SGD = 0.77 USD.
export async function fetchRates(base) {
  const data = await fetchJson(`https://open.er-api.com/v6/latest/${base}`);
  if (data.result !== 'success') throw new Error('Rate lookup failed');
  return { base, updatedAt: data.time_last_update_utc, ...data.rates };
}

export async function scanAll({ delayMs = 2000, log = console.log } = {}) {
  const config = await load('sources', { sources: [] });
  const settings = await loadSettings();
  const groups = [];
  const seen = new Set();
  const report = [];

  for (const source of config.sources.filter((s) => s.enabled !== false)) {
    const items = [];
    for (const url of source.urls || []) {
      const entry = { source: source.name, url, products: 0 };
      try {
        const found = await (source.type === 'shopify' ? scanShopify(source, url) : scanJsonLd(source, url));
        const kept = found.filter(
          (p) => p.name && p.sourcePrice > 0 && p.available !== false && p.image && (source.assumeLeatherBags || (p.leather && p.bag)) && !seen.has(p.id),
        );
        kept.forEach((p) => seen.add(p.id));
        items.push(...kept);
        entry.products = kept.length;
      } catch (err) {
        entry.error = err.message;
      }
      log(`[scan] ${entry.source} ${url} → ${entry.error || `${entry.products} products`}`);
      report.push(entry);
      await sleep(delayMs); // be polite to remote servers
    }
    groups.push(items.slice(0, source.maxItems ?? 12).map(({ available, leather, bag, ...item }) => item));
  }

  let rates = null;
  try {
    rates = await fetchRates(settings.currency);
  } catch (err) {
    log(`[scan] exchange rates unavailable (${err.message}) — using fallbackRates from settings.json`);
  }

  const result = { scannedAt: new Date().toISOString(), rates, report, items: roundRobin(groups) };
  await save('external', result);
  return result;
}
