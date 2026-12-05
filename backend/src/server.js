import './env.js';
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { load, save } from './db.js';
import { scanAll } from './scanner.js';
import { scanReviews } from './reviews.js';
import { runTrendAgent } from './trends/agent.js';
import { loadSettings, retailPrice, shippingFor } from './pricing.js';
import { createOrderLine, OrderLineError } from './order-lines.js';
import { publicProduct } from './public-product.js';
import { buildRobotsTxt, buildSitemapXml, normalizeSiteUrl, renderSeoDocument } from './seo.js';

const PORT = Number(process.env.PORT) || 4000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const SCAN_INTERVAL_HOURS = Number(process.env.SCAN_INTERVAL_HOURS) || 0;
const TREND_INTERVAL_HOURS = Number(process.env.TREND_INTERVAL_HOURS) || 0;
const SITE_URL = normalizeSiteUrl(process.env.PUBLIC_SITE_URL);
const STATIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'frontend', 'dist');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json' };

let own = { categories: [], products: [] };
let catalog = { categories: [], products: [], brands: [] };
let reviews = { products: {}, stores: {} };
let settings;
let scanning = null;
let trending = null;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Merges our own stock with the latest scan of curated retailer products, priced in the store currency.
async function buildCatalog() {
  settings = await loadSettings();
  own = await load('products', { categories: [], products: [] });
  const external = await load('external', { items: [], rates: null });
  reviews = await load('reviews', { products: {}, stores: {} });
  // Bags added by the trend agent's targeted scan, plus trend tags for every curated item.
  const picks = await load('trend-picks', { items: [], tags: {} });
  const urls = new Set(external.items.map((i) => i.sourceUrl));
  const curated = [...external.items, ...picks.items.filter((i) => !urls.has(i.sourceUrl))]
    .map((item) => {
      const variants = (item.variants || []).map((variant) => ({
        ...variant,
        price: retailPrice(variant.sourcePrice, variant.sourceCurrency, settings, external.rates),
        currency: settings.currency,
        stock: variant.available ? settings.curated.maxQtyPerOrder : 0,
      })).filter((variant) => variant.price);
      const defaultVariant = variants.find((variant) => variant.available) || variants[0];
      return {
        ...item,
        ...(variants.length ? { variants } : {}),
        price: defaultVariant?.price ?? retailPrice(item.sourcePrice, item.sourceCurrency, settings, external.rates),
        currency: settings.currency,
        stock: defaultVariant?.stock ?? settings.curated.maxQtyPerOrder,
        image: defaultVariant?.image || item.image,
        images: defaultVariant?.images?.length ? defaultVariant.images : item.images,
        color: defaultVariant?.color || item.color,
        curated: true,
        featured: false,
        trends: picks.tags?.[item.id] ?? item.trends ?? [],
        rating: reviews.products[item.id]?.summary?.rating ?? null,
        reviewCount: reviews.products[item.id]?.summary?.count ?? 0,
      };
    })
    .filter((p) => p.price);
  // Retailers are inconsistent with vendor casing ("MANSUR GAVRIEL" vs "Mansur Gavriel"); prefer the non-shouty spelling.
  const brandNames = new Map();
  for (const { brand } of curated) {
    const key = brand?.toLowerCase();
    if (key && (!brandNames.has(key) || brandNames.get(key) === brandNames.get(key).toUpperCase())) brandNames.set(key, brand);
  }
  curated.forEach((p) => p.brand && (p.brand = brandNames.get(p.brand.toLowerCase())));
  const products = [...own.products.map((p) => ({ ...p, curated: false })), ...curated];
  const used = new Set(products.map((p) => p.category));
  catalog = {
    products,
    categories: own.categories.filter((c) => used.has(c.id)),
    brands: brandList(products),
  };
  console.log(`Catalogue: ${own.products.length} own + ${curated.length} curated products (${settings.currency}, +${settings.markupPercent}% markup)`);
}

// Brand name, product count and website domain (for the logo); the full source URL stays admin-only.
function brandList(products) {
  const brands = new Map();
  for (const p of products) {
    if (!p.brand) continue;
    const entry = brands.get(p.brand) || { name: p.brand, count: 0, domain: null };
    entry.count += 1;
    if (!entry.domain && p.sourceUrl) entry.domain = new URL(p.sourceUrl).hostname.replace(/^www\./, '');
    brands.set(p.brand, entry);
  }
  return [...brands.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// Third-party reviews, always returned with the platform they came from so they're never passed off as our own.
function productReviews(product) {
  const r = reviews.products[product.id];
  const sourceId = Object.keys(reviews.stores || {}).find((id) => product.id.startsWith(`${id}-`));
  return {
    platform: r?.platform ?? null,
    summary: r?.summary ?? null,
    items: r?.reviews ?? [],
    store: sourceId ? reviews.stores[sourceId] : null,
  };
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1e5) throw new HttpError(413, 'Payload too large');
  }
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }
}

function requireAdmin(req) {
  if (!ADMIN_TOKEN) throw new HttpError(503, 'Admin is disabled: set the ADMIN_TOKEN environment variable');
  const given = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from(`Bearer ${ADMIN_TOKEN}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new HttpError(401, 'Unauthorized');
}

function listProducts(q) {
  let items = catalog.products;
  const category = q.get('category');
  const gender = q.get('gender');
  const brand = q.get('brand');
  const search = q.get('q')?.toLowerCase().trim();
  if (category && category !== 'all') items = items.filter((p) => p.category === category);
  if (gender && gender !== 'all') items = items.filter((p) => p.gender === gender || p.gender === 'unisex');
  if (brand && brand !== 'all') items = items.filter((p) => p.brand === brand);
  if (search) items = items.filter((p) => `${p.name} ${p.brand} ${p.description} ${p.color} ${p.category}`.toLowerCase().includes(search));
  const sorters = {
    'price-asc': (a, b) => a.price - b.price,
    'price-desc': (a, b) => b.price - a.price,
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0),
    featured: (a, b) => Number(b.featured) - Number(a.featured) || Number(Boolean(b.trends?.length)) - Number(Boolean(a.trends?.length)),
  };
  const sort = sorters[q.get('sort')] || sorters.featured;
  return [...items].sort(sort).map(publicProduct);
}

async function createOrder(body) {
  const { items, customer } = body;
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'Cart is empty');
  for (const f of ['name', 'email', 'address']) {
    if (!customer?.[f] || typeof customer[f] !== 'string') throw new HttpError(400, `Missing customer ${f}`);
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer.email)) throw new HttpError(400, 'Invalid email');

  // Prices and stock are always taken from the server catalogue, never trusted from the client.
  const lines = items.map((item) => {
    const { id } = item;
    const product = catalog.products.find((p) => p.id === id);
    if (!product) throw new HttpError(409, `An item in your cart is no longer available. Please remove it and try again.`);
    try {
      return createOrderLine(product, item);
    } catch (error) {
      if (error instanceof OrderLineError) throw new HttpError(error.status, error.message);
      throw error;
    }
  });

  const subtotal = lines.reduce((s, l) => s + l.subtotal, 0);
  const shipping = shippingFor(subtotal, settings);
  const order = {
    id: randomUUID().slice(0, 8).toUpperCase(),
    createdAt: new Date().toISOString(),
    status: 'new',
    currency: settings.currency,
    customer: { name: customer.name.trim(), email: customer.email.trim(), address: customer.address.trim() },
    lines,
    subtotal,
    shipping,
    total: subtotal + shipping,
  };

  // Only our own inventory has tracked stock; curated items are bought from the retailer per order.
  for (const l of lines.filter((x) => !x.curated)) {
    own.products.find((p) => p.id === l.id).stock -= l.qty;
    catalog.products.find((p) => p.id === l.id).stock -= l.qty;
  }
  const orders = await load('orders', []);
  orders.push(order);
  await save('orders', orders);
  if (lines.some((l) => !l.curated)) await save('products', own);
  return {
    id: order.id,
    total: order.total,
    currency: order.currency,
    customer: { email: order.customer.email },
    hasCurated: lines.some((l) => l.curated),
  };
}

function triggerScan() {
  if (!scanning) {
    scanning = scanAll()
      .then(() => scanReviews())
      .then(buildCatalog)
      .finally(() => (scanning = null));
  }
  return scanning;
}

// Market-trend agent: collect signals → LLM trend extraction → demand scoring → trend-driven scan, then refresh.
function triggerTrends() {
  if (!trending) {
    trending = runTrendAgent()
      .then(buildCatalog)
      .finally(() => (trending = null));
  }
  return trending;
}

async function serveStatic(req, res, pathname) {
  try {
    let file = path.join(STATIC_DIR, path.normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(STATIC_DIR) || !(await stat(file).catch(() => null))?.isFile()) file = path.join(STATIC_DIR, 'index.html'); // SPA fallback
    let data = await readFile(file, 'utf8');
    let status = 200;
    if (path.basename(file) === 'index.html') {
      const productMatch = pathname.match(/^\/product\/([\w-]+)$/);
      const product = productMatch
        ? catalog.products.find((item) => item.id === decodeURIComponent(productMatch[1]))
        : null;
      const result = renderSeoDocument(data, pathname, product, SITE_URL);
      data = result.document;
      status = result.status;
    }
    const cache = file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
    res.writeHead(status, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Frontend not built. Run `npm run build` in /frontend or use the Vite dev server.');
  }
}

async function handle(req, res) {
  const { pathname, searchParams } = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (req.method === 'GET' && pathname === '/robots.txt') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    return res.end(buildRobotsTxt(SITE_URL));
  }
  if (req.method === 'GET' && pathname === '/sitemap.xml') {
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' });
    return res.end(buildSitemapXml(catalog.products, SITE_URL));
  }
  if (!pathname.startsWith('/api/')) return serveStatic(req, res, pathname);

  const route = `${req.method} ${pathname}`;
  if (route === 'GET /api/health') return send(res, 200, { ok: true });
  if (route === 'GET /api/settings') {
    return send(res, 200, { currency: settings.currency, shipping: settings.shipping, curatedLeadTime: settings.curated.leadTime });
  }
  if (route === 'GET /api/categories') return send(res, 200, catalog.categories);
  if (route === 'GET /api/brands') return send(res, 200, catalog.brands);
  if (route === 'GET /api/products') return send(res, 200, listProducts(searchParams));

  const productMatch = pathname.match(/^\/api\/products\/([\w-]+)$/);
  if (req.method === 'GET' && productMatch) {
    const product = catalog.products.find((p) => p.id === productMatch[1]);
    if (!product) return send(res, 404, { error: 'Product not found' });
    return send(res, 200, { ...publicProduct(product), reviews: productReviews(product) });
  }

  if (route === 'POST /api/orders') return send(res, 201, await createOrder(await readJson(req)));

  if (route === 'GET /api/admin/orders') {
    requireAdmin(req);
    return send(res, 200, (await load('orders', [])).reverse());
  }

  const statusMatch = pathname.match(/^\/api\/admin\/orders\/([\w-]+)$/);
  if (req.method === 'PATCH' && statusMatch) {
    requireAdmin(req);
    const { status } = await readJson(req);
    if (!['new', 'sourcing', 'shipped', 'delivered', 'cancelled'].includes(status)) throw new HttpError(400, 'Invalid status');
    const orders = await load('orders', []);
    const order = orders.find((o) => o.id === statusMatch[1]);
    if (!order) throw new HttpError(404, 'Order not found');
    order.status = status;
    await save('orders', orders);
    return send(res, 200, order);
  }

  if (route === 'GET /api/admin/scan') {
    requireAdmin(req);
    const data = await load('external', { scannedAt: null, report: [], items: [], rates: null });
    const rev = await load('reviews', { scannedAt: null, report: [] });
    return send(res, 200, {
      scanning: Boolean(scanning),
      scannedAt: data.scannedAt,
      rates: data.rates,
      report: data.report,
      curatedCount: data.items.length,
      reviews: { scannedAt: rev.scannedAt, report: rev.report },
    });
  }

  if (route === 'POST /api/admin/scan') {
    requireAdmin(req);
    triggerScan().catch((e) => console.error('[scan] failed', e));
    return send(res, 202, { started: true });
  }

  if (route === 'GET /api/admin/trends') {
    requireAdmin(req);
    return send(res, 200, { running: Boolean(trending), report: await load('trends', null) });
  }

  if (route === 'POST /api/admin/trends') {
    requireAdmin(req);
    triggerTrends().catch((e) => console.error('[trends] failed', e));
    return send(res, 202, { started: true });
  }

  throw new HttpError(404, 'Not found');
}

await buildCatalog();

const server = http.createServer((req, res) =>
  handle(req, res).catch((err) => {
    if (!(err instanceof HttpError)) console.error(err);
    send(res, err.status || 500, { error: err instanceof HttpError ? err.message : 'Internal server error' });
  }),
);

server.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
  if (!ADMIN_TOKEN) console.warn('⚠️  ADMIN_TOKEN not set — the admin page and scan endpoint are disabled.');
  if (SCAN_INTERVAL_HOURS > 0) {
    setInterval(() => triggerScan().catch(console.error), SCAN_INTERVAL_HOURS * 3600 * 1000);
  }
  if (TREND_INTERVAL_HOURS > 0) {
    setInterval(() => triggerTrends().catch(console.error), TREND_INTERVAL_HOURS * 3600 * 1000);
  }
});
