import { createHash } from 'node:crypto';
import { isAllowed } from '../robots.js';
import { USER_AGENT, sleep, normaliseShopify, fetchJson } from '../scanner.js';

const BAGGY = /\b(bags?|handbags?|totes?|clutch(es)?|purses?|crossbody|satchels?|backpacks?|briefcases?|hobo|leather|suede|accessor(y|ies)|wallets?|pouch(es)?|holdalls?|weekenders?)\b/i;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };

export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const cdata = (s) => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
export const cleanText = (s, max = 400) => {
  const t = decodeEntities(cdata(s).replace(/<[^>]*>/g, ' ')).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t;
};

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}

function httpUrl(u) {
  try {
    const url = new URL(decodeEntities(cdata(u)).trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

// Parses RSS 2.0 <item> and Atom <entry> elements into plain documents.
export function parseFeed(xml, feed) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks
    .map((b) => {
      const title = cleanText(tag(b, 'title'), 200);
      const link = httpUrl(tag(b, 'link')) || httpUrl(b.match(/<link[^>]*href=["']([^"']+)["']/i)?.[1]) || httpUrl(tag(b, 'guid'));
      const date = new Date(cleanText(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date')));
      const categories = [...b.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)].map((m) => cleanText(m[1], 60)).filter(Boolean);
      const snippet = cleanText(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content:encoded') || tag(b, 'content'));
      return {
        id: createHash('sha1').update(link || title).digest('hex').slice(0, 10),
        source: feed.id,
        sourceName: feed.name,
        title,
        snippet,
        categories,
        url: link,
        publishedAt: Number.isNaN(date.getTime()) ? null : date.toISOString(),
      };
    })
    .filter((d) => d.title);
}

export const isRelevant = (doc, feed = {}) => feed.focus === 'bags' || BAGGY.test(`${doc.title} ${doc.snippet} ${doc.categories.join(' ')}`);

async function politeGet(url, accept) {
  if (!(await isAllowed(url, USER_AGENT))) throw new Error('Blocked by robots.txt — skipped');
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: accept }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

export async function collectFeeds(config, { delayMs, log, now = Date.now() }) {
  const since = now - config.lookbackDays * 86400000;
  const docs = new Map();
  const report = [];
  for (const feed of config.feeds.filter((f) => f.enabled !== false)) {
    const entry = { type: 'feed', source: feed.name, url: feed.url, items: 0, relevant: 0 };
    try {
      const xml = await (await politeGet(feed.url, 'application/rss+xml, application/atom+xml, application/xml, text/xml')).text();
      const items = parseFeed(xml, feed);
      entry.items = items.length;
      for (const d of items) {
        if (d.publishedAt && Date.parse(d.publishedAt) < since) continue;
        if (!isRelevant(d, feed) || docs.has(d.id)) continue;
        docs.set(d.id, d);
        entry.relevant += 1;
      }
    } catch (err) {
      entry.error = err.message;
    }
    log(`[trends] feed ${feed.name} → ${entry.error || `${entry.relevant}/${entry.items} relevant`}`);
    report.push(entry);
    await sleep(delayMs);
  }
  return { docs: [...docs.values()], report };
}

// Monthly Wikipedia pageviews as a free, open search-interest proxy: growth = last 3 months vs the 3 before.
export function pageviewGrowth(items) {
  const views = items.map((i) => i.views);
  if (views.length < 6) return { recent: null, prior: null, growth: null };
  const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const recent = avg(views.slice(-3));
  const prior = avg(views.slice(-6, -3));
  return { recent: Math.round(recent), prior: Math.round(prior), growth: prior ? recent / prior - 1 : null };
}

const month = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}01`;

export async function fetchWikiInterest(article, { now = Date.now() } = {}) {
  const end = new Date(now);
  end.setUTCDate(1);
  end.setUTCMonth(end.getUTCMonth() - 1); // last complete month
  const start = new Date(end);
  start.setUTCMonth(start.getUTCMonth() - 11);
  const title = encodeURIComponent(article.replace(/ /g, '_'));
  const url = `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${title}/monthly/${month(start)}/${month(end)}`;
  const { items = [] } = await fetchJson(url);
  return { article, ...pageviewGrowth(items) };
}

export async function collectWiki(articles, { delayMs, log, now }) {
  const out = {};
  for (const article of new Set(articles.filter(Boolean))) {
    try {
      const r = await fetchWikiInterest(article, { now });
      if (r.growth != null) out[article] = r;
      log(`[trends] wikipedia "${article}" → ${r.growth == null ? 'no data' : `${(r.growth * 100).toFixed(1)}% (3-mo)`}`);
    } catch (err) {
      log(`[trends] wikipedia "${article}" → ${err.message}`);
    }
    await sleep(Math.min(delayMs, 500));
  }
  return out;
}

// Store-wide Shopify feeds of the configured brands: supply-side signal (what brands launch) and the pool
// the trend-targeted scan picks from. Each origin is fetched once even if several sources share it.
export async function collectStores(sources, { pages = 2, delayMs, log }) {
  const byOrigin = new Map();
  for (const s of sources.filter((x) => x.enabled !== false && x.type === 'shopify' && x.urls?.length)) {
    const origin = new URL(s.urls[0]).origin;
    byOrigin.set(origin, [...(byOrigin.get(origin) || []), s]);
  }
  const products = [];
  const report = [];
  for (const [origin, group] of byOrigin) {
    const genders = new Set(group.map((s) => s.gender || 'unisex'));
    const source = { ...group[0], gender: genders.size === 1 ? [...genders][0] : 'unisex' };
    const entry = { type: 'store', source: source.name, url: origin, items: 0 };
    try {
      const meta = await fetchJson(`${origin}/meta.json`).catch(() => ({}));
      for (let page = 1; page <= pages; page++) {
        const { products: batch = [] } = await (await politeGet(`${origin}/products.json?limit=250&page=${page}`, 'application/json')).json();
        for (const p of batch) {
          products.push({
            ...normaliseShopify(p, `${origin}/collections/all`, source, meta.currency),
            sourceId: source.id,
            createdAt: p.published_at || p.created_at || null,
            tags: [].concat(p.tags || []).join(' '),
            productType: p.product_type || '',
          });
        }
        entry.items += batch.length;
        await sleep(delayMs);
        if (batch.length < 250) break;
      }
    } catch (err) {
      entry.error = err.message;
    }
    log(`[trends] store ${source.name} → ${entry.error || `${entry.items} products`}`);
    report.push(entry);
  }
  return { products, report };
}
