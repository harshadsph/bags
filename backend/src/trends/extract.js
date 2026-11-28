// Trend extraction: an LLM reads headlines/snippets and names the emerging bag trends; a fashion lexicon is the
// deterministic fallback (no API key) and also catches what the LLM misses. Every trend is then grounded by
// matching its keywords against the real documents, so a trend without evidence is dropped.

export const TREND_TYPES = ['silhouette', 'material', 'colour', 'detail', 'theme', 'brand'];

export const LEXICON = [
  // silhouettes
  { name: 'East-west bags', type: 'silhouette', keywords: ['east-west', 'east west'] },
  { name: 'Slouchy & hobo bags', type: 'silhouette', keywords: ['hobo', 'slouchy', 'slouch'], wiki: 'Hobo bag' },
  { name: 'Bowling bags', type: 'silhouette', keywords: ['bowling bag', 'bowler bag', 'bowling'] },
  { name: 'Doctor & frame bags', type: 'silhouette', keywords: ['doctor bag', "doctor's bag", 'frame bag', 'kiss-lock', 'kisslock'] },
  { name: 'Bucket bags', type: 'silhouette', keywords: ['bucket bag', 'bucket'] },
  { name: 'Top-handle bags', type: 'silhouette', keywords: ['top-handle', 'top handle', 'tophandle'] },
  { name: 'Oversized totes', type: 'silhouette', keywords: ['oversized', 'oversize', 'big bag', 'large tote', 'xl tote'] },
  { name: 'Mini & micro bags', type: 'silhouette', keywords: ['mini bag', 'micro bag', 'mini'] },
  { name: 'Crossbody & sling bags', type: 'silhouette', keywords: ['crossbody', 'cross-body', 'sling'] },
  { name: 'Shoulder bags', type: 'silhouette', keywords: ['shoulder bag'] },
  { name: 'Baguette bags', type: 'silhouette', keywords: ['baguette'] },
  { name: 'Saddle bags', type: 'silhouette', keywords: ['saddle bag', 'saddle'] },
  { name: 'Half-moon & crescent bags', type: 'silhouette', keywords: ['half-moon', 'half moon', 'crescent', 'moon bag'] },
  { name: 'Belt & waist bags', type: 'silhouette', keywords: ['belt bag', 'waist bag', 'bum bag', 'fanny pack'] },
  { name: 'Clutches & pouches', type: 'silhouette', keywords: ['clutch', 'pouch', 'wristlet'], wiki: 'Clutch (handbag)' },
  { name: 'Weekenders & duffles', type: 'silhouette', keywords: ['weekender', 'duffle', 'duffel', 'holdall', 'travel bag'] },
  { name: 'Work bags & briefcases', type: 'silhouette', keywords: ['briefcase', 'work bag', 'laptop bag', 'portfolio'], wiki: 'Briefcase' },
  { name: 'Leather backpacks', type: 'silhouette', keywords: ['backpack', 'rucksack'], wiki: 'Backpack' },
  { name: 'Messenger bags', type: 'silhouette', keywords: ['messenger'], wiki: 'Messenger bag' },
  { name: 'Camera bags', type: 'silhouette', keywords: ['camera bag'] },
  // materials
  { name: 'Suede', type: 'material', keywords: ['suede', 'nubuck'], wiki: 'Suede' },
  { name: 'Woven leather', type: 'material', keywords: ['woven', 'intrecciato', 'basket weave', 'braided', 'raffia'] },
  { name: 'Croc & snake-embossed', type: 'material', keywords: ['croc', 'crocodile', 'croc-embossed', 'python', 'snakeskin', 'snake-embossed'] },
  { name: 'Patent leather', type: 'material', keywords: ['patent'] },
  { name: 'Pebbled & grained leather', type: 'material', keywords: ['pebbled', 'pebble grain', 'grained leather', 'saffiano'] },
  { name: 'Shearling & fur trims', type: 'material', keywords: ['shearling', 'faux fur'] },
  { name: 'Full-grain & veg-tan leather', type: 'material', keywords: ['full-grain', 'full grain', 'vegetable-tanned', 'veg-tan', 'vegetable tanned'] },
  { name: 'Distressed & vintage-look leather', type: 'material', keywords: ['distressed', 'washed leather', 'worn-in', 'patina'] },
  // colours
  { name: 'Chocolate brown', type: 'colour', keywords: ['chocolate', 'espresso', 'dark brown', 'mocha', 'cocoa'] },
  { name: 'Burgundy & oxblood', type: 'colour', keywords: ['burgundy', 'oxblood', 'bordeaux', 'cherry red', 'merlot'] },
  { name: 'Butter yellow', type: 'colour', keywords: ['butter yellow', 'buttery', 'pale yellow'] },
  { name: 'Olive & khaki', type: 'colour', keywords: ['olive', 'khaki', 'moss', 'sage'] },
  { name: 'Cognac & caramel', type: 'colour', keywords: ['cognac', 'caramel', 'camel', 'tan'] },
  { name: 'Grey & taupe', type: 'colour', keywords: ['grey', 'gray', 'taupe'] },
  { name: 'Cream & ivory', type: 'colour', keywords: ['cream', 'ivory', 'off-white', 'ecru'] },
  { name: 'Metallics', type: 'colour', keywords: ['metallic', 'silver bag', 'gold bag', 'metallic leather'] },
  { name: 'Statement red', type: 'colour', keywords: ['red bag', 'scarlet', 'poppy', 'lipstick red'] },
  // details
  { name: 'Bag charms', type: 'detail', keywords: ['bag charm', 'bag charms', 'charms', 'keychain', 'keyring'], wiki: 'Bag charm' },
  { name: 'Statement hardware', type: 'detail', keywords: ['hardware', 'buckle', 'chain strap', 'clasp', 'turn-lock', 'turnlock'] },
  { name: 'Studs & grommets', type: 'detail', keywords: ['studded', 'studs', 'grommet', 'eyelet'] },
  { name: 'Fringe & tassels', type: 'detail', keywords: ['fringe', 'tassel'] },
  { name: 'Personalisation & monograms', type: 'detail', keywords: ['monogram', 'personalised', 'personalized', 'initials', 'engraving', 'embossing'] },
  // themes
  { name: 'Quiet luxury / logo-less', type: 'theme', keywords: ['quiet luxury', 'logo-less', 'logoless', 'stealth wealth', 'understated', 'minimalist'] },
  { name: 'Sustainable & traceable leather', type: 'theme', keywords: ['sustainable', 'sustainability', 'recycled', 'traceable', 'traceability', 'ethical', 'circular'] },
  { name: 'Resale & pre-loved', type: 'theme', keywords: ['resale', 'pre-owned', 'preowned', 'pre-loved', 'preloved', 'secondhand', 'second-hand', 'vintage bag'] },
  { name: 'Investment pieces', type: 'theme', keywords: ['investment bag', 'investment piece', 'timeless', 'heirloom', 'price increase', 'price hike'] },
  { name: 'Gifting season', type: 'theme', keywords: ['gift guide', 'gifts for', 'holiday gift', 'christmas gift', 'black friday', 'cyber monday'] },
  // brands (demand reference points; never scanned without a configured, permitted source)
  ...['Bottega Veneta', 'The Row', 'Khaite', 'Loewe', 'Miu Miu', 'Prada', 'Chanel', 'Hermès', 'Polène', 'Coach', 'Tory Burch', 'Mulberry', 'Celine', 'Alaïa', 'Toteme', 'Mansur Gavriel', 'DeMellier', 'Strathberry', 'Longchamp', 'Jacquemus', 'Savette', 'Gucci', 'Saint Laurent', 'Fendi', 'Balenciaga', 'Chloé', 'Dior', 'Louis Vuitton', 'Valentino', 'Proenza Schouler', 'Staud', 'Cuyana', 'Aspinal of London', 'Métier', 'Lemaire', 'Coperni', 'Ferragamo', 'Tod’s', 'Burberry'].map((b) => ({
    name: b,
    type: 'brand',
    keywords: [b, b.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace('’', "'")],
  })),
];

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'");
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One regex per trend: whole words/phrases, optional plural, hyphen/space-insensitive.
export function keywordRegex(keywords) {
  const parts = [...new Set(keywords.map(norm).map((k) => k.trim()).filter((k) => k.length > 1))]
    .sort((a, b) => b.length - a.length)
    .map((k) => escape(k).replace(/[-\s]+/g, '[-\\s]?'));
  return parts.length ? new RegExp(`(?<![\\w])(?:${parts.join('|')})(?:e?s)?(?![\\w])`, 'i') : null;
}

export const docText = (d) => norm(`${d.title} ${d.snippet} ${(d.categories || []).join(' ')}`);
// Descriptions are left out on purpose: boilerplate like "comes with a dust pouch" causes false matches.
export const productText = (p) => norm(`${p.name} ${p.category} ${p.color ?? ''} ${p.tags ?? ''} ${p.productType ?? ''}`);

export function matchDocs(trend, docs) {
  const re = keywordRegex(trend.keywords);
  const evidence = new Set(trend.evidence || []);
  return docs.filter((d) => evidence.has(d.id) || (re && re.test(docText(d))));
}

export function heuristicTrends(docs, { minMentions = 2 } = {}) {
  return LEXICON.map((entry) => ({ ...entry, origin: 'lexicon', evidence: matchDocs(entry, docs).map((d) => d.id) }))
    .filter((t) => t.evidence.length >= minMentions)
    .map((t) => ({ ...t, summary: null, sentiment: null }));
}

const SYSTEM_PROMPT = `You are a senior fashion market analyst for a premium leather bag retailer.
From the numbered news/blog documents, identify EMERGING or currently strong trends that affect demand for premium leather bags
(silhouettes, leather types/finishes, colours, details/hardware, consumer themes, and brands gaining heat).
Rules:
- Only report trends supported by at least one document; cite their ids in "evidence".
- "keywords": 2-8 lowercase words/phrases a shopper or product title would use (e.g. "east-west", "suede", "bowling bag"). No generic words like "bag", "leather", "fashion", "trend".
- "type": one of silhouette, material, colour, detail, theme, brand.
- "sentiment": -1 (declining/negative) to 1 (rising/positive).
- "summary": one sentence explaining the trend and why it matters for a leather bag seller.
- "wiki": an exact English Wikipedia article title for the concept if one clearly exists, else null.
Respond with JSON only: {"trends":[{"name":"","type":"","keywords":[],"evidence":[],"sentiment":0,"summary":"","wiki":null}]}`;

function docLine(d) {
  return `[${d.id}] (${d.sourceName}${d.publishedAt ? `, ${d.publishedAt.slice(0, 10)}` : ''}) ${d.title} — ${d.snippet.slice(0, 240)}`;
}

export function llmConfig(env = process.env) {
  const apiKey = env.LLM_API_KEY || env.OPENAI_API_KEY || '';
  const baseUrl = (env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
  // A local OpenAI-compatible server (e.g. Ollama) needs no key.
  const local = /^https?:\/\/(localhost|127\.0\.0\.1)/.test(baseUrl);
  return apiKey || local ? { apiKey, baseUrl, model: env.LLM_MODEL || 'gpt-4o-mini' } : null;
}

// Validates and normalises the model output; anything malformed or not grounded in a real document is dropped.
export function sanitiseLlmTrends(raw, docIds) {
  const list = Array.isArray(raw?.trends) ? raw.trends : [];
  return list
    .map((t) => ({
      name: String(t?.name ?? '').trim().slice(0, 60),
      type: TREND_TYPES.includes(t?.type) ? t.type : 'theme',
      keywords: [].concat(t?.keywords ?? []).map((k) => String(k).toLowerCase().trim()).filter((k) => k.length > 1 && k.length < 40 && !/^(bags?|leather|fashion|trends?|style)$/.test(k)).slice(0, 8),
      evidence: [].concat(t?.evidence ?? []).map(String).filter((id) => docIds.has(id)),
      sentiment: Number.isFinite(Number(t?.sentiment)) ? Math.max(-1, Math.min(1, Number(t.sentiment))) : null,
      summary: t?.summary ? String(t.summary).slice(0, 300) : null,
      wiki: t?.wiki ? String(t.wiki).slice(0, 80) : null,
      origin: 'llm',
    }))
    .filter((t) => t.name && t.keywords.length && t.evidence.length);
}

export async function callLlm(messages, cfg, fetchImpl = fetch) {
  const res = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
    body: JSON.stringify({ model: cfg.model, temperature: 0.2, response_format: { type: 'json_object' }, messages }),
    signal: AbortSignal.timeout(120000),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const content = data.choices?.[0]?.message?.content ?? '';
  return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
}

export async function llmTrends(docs, cfg, { batchSize = 60, maxDocs = 240, log = () => {}, fetchImpl } = {}) {
  const sample = [...docs].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, maxDocs);
  const ids = new Set(sample.map((d) => d.id));
  const out = [];
  for (let i = 0; i < sample.length; i += batchSize) {
    const batch = sample.slice(i, i + batchSize);
    const raw = await callLlm(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Documents:\n${batch.map(docLine).join('\n')}` },
      ],
      cfg,
      fetchImpl,
    );
    const trends = sanitiseLlmTrends(raw, ids);
    log(`[trends] LLM batch ${i / batchSize + 1}: ${trends.length} trends`);
    out.push(...trends);
  }
  return out;
}

const overlap = (a, b) => {
  const A = new Set(a.keywords.map(norm));
  return b.keywords.some((k) => A.has(norm(k)));
};

// Merges trends that share a name or keyword (LLM batches, LLM + lexicon). LLM wording/summary wins.
export function mergeTrends(trends) {
  const merged = [];
  for (const t of trends) {
    const hit = merged.find((m) => norm(m.name) === norm(t.name) || (m.type === t.type && overlap(m, t)));
    if (!hit) {
      merged.push({ ...t, keywords: [...t.keywords], evidence: [...t.evidence], origins: [t.origin] });
      continue;
    }
    hit.keywords = [...new Set([...hit.keywords, ...t.keywords])].slice(0, 12);
    hit.evidence = [...new Set([...hit.evidence, ...t.evidence])];
    hit.summary ??= t.summary;
    hit.wiki ??= t.wiki;
    hit.sentiment = hit.sentiment == null ? t.sentiment : t.sentiment == null ? hit.sentiment : (hit.sentiment + t.sentiment) / 2;
    if (!hit.origins.includes(t.origin)) hit.origins.push(t.origin);
  }
  return merged;
}

export async function extractTrends(docs, { llm = llmConfig(), options = {}, log = () => {}, fetchImpl } = {}) {
  const lexicon = heuristicTrends(docs);
  if (!llm) return { mode: 'lexicon', trends: mergeTrends(lexicon) };
  try {
    const fromLlm = await llmTrends(docs, llm, { ...options, log, fetchImpl });
    return { mode: `llm:${llm.model}`, trends: mergeTrends([...fromLlm, ...lexicon]) };
  } catch (err) {
    log(`[trends] LLM extraction failed (${err.message}) — falling back to the lexicon`);
    return { mode: 'lexicon (LLM failed)', error: err.message, trends: mergeTrends(lexicon) };
  }
}
