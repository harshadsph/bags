// Plans the "trend stories": which trends to feature, which real bags to show and which Singapore scene to use.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

// Each scene has a mood; `fits` matches trend names/keywords that suit it. Order = fallback preference.
export const SPOTS = [
  { id: 'marina-bay', name: 'Marina Bay', scene: 'the Marina Bay waterfront promenade with the Marina Bay Sands towers and city skyline across the water', light: 'blue hour, city lights reflecting on the calm bay', palette: 'deep navy, warm gold lights', fits: /clutch|pouch|evening|metallic|patent|hardware|chain|mini|micro|black|night/i },
  { id: 'joo-chiat', name: 'Joo Chiat', scene: 'the pastel Peranakan shophouses of Koon Seng Road in Joo Chiat, ornate facades with floral tiles and louvred windows', light: 'soft morning sunlight', palette: 'pastel pink, mint, cream and warm brown', fits: /suede|nubuck|chocolate|brown|cognac|caramel|tan|bucket|saddle|vintage|distressed|heritage/i },
  { id: 'gardens-by-the-bay', name: 'Gardens by the Bay', scene: 'the Supertree Grove at Gardens by the Bay surrounded by lush tropical planting', light: 'warm golden hour', palette: 'emerald green, olive and amber', fits: /olive|khaki|sage|green|woven|raffia|sustainab|travel|tote/i },
  { id: 'haji-lane', name: 'Haji Lane', scene: 'Haji Lane in Kampong Glam, colourful shopfronts and murals, the golden dome of Sultan Mosque softly visible at the end of the street', light: 'bright late-afternoon light', palette: 'vivid teal, mustard and coral', fits: /crossbody|sling|belt|mini|yellow|butter|colour|charm|fringe|stud/i },
  { id: 'jewel-changi', name: 'Jewel Changi Airport', scene: 'the Rain Vortex indoor waterfall at Jewel Changi Airport inside its glass dome, terraced forest valley around it', light: 'diffused daylight through the glass roof', palette: 'cool glass blue and fresh green', fits: /weekender|duffle|duffel|holdall|travel|backpack|luggage/i },
  { id: 'raffles-place', name: 'Raffles Place', scene: 'the Raffles Place business district, sleek glass towers beside the colonial Fullerton building and the Singapore River', light: 'crisp early-morning light', palette: 'steel grey, white stone and soft blue', fits: /brief|work|laptop|portfolio|messenger|grey|gray|taupe|quiet|logo/i },
  { id: 'botanic-gardens', name: 'Singapore Botanic Gardens', scene: 'the white Victorian bandstand in the Singapore Botanic Gardens among rain trees and manicured lawns', light: 'soft, hazy morning light', palette: 'ivory, sage and soft gold', fits: /cream|ivory|white|top.?handle|east.?west|baguette|shoulder|hobo|slouch|timeless|investment/i },
  { id: 'chinatown', name: 'Chinatown', scene: 'restored Chinatown shophouses strung with red lanterns', light: 'warm dusk glow', palette: 'lantern red, burgundy and gold', fits: /red|burgundy|oxblood|cherry|merlot|croc|snake/i },
  { id: 'orchard-road', name: 'Orchard Road', scene: 'the tree-lined Orchard Road boulevard during its festive Christmas light-up', light: 'night-time, glowing festive lights and bokeh', palette: 'warm white, gold and red', fits: /gift|holiday|christmas|festive|black friday/i },
];

const SCANNABLE = ['silhouette', 'material', 'colour', 'detail'];

export async function loadTrendReport({ site, token, file }) {
  if (token) {
    try {
      const res = await fetch(`${site}/api/admin/trends`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const { report } = await res.json();
        if (report) return report;
      }
    } catch {
      /* fall back to the data file */
    }
  }
  return existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : null;
}

function pickSpot(trend, used) {
  const text = `${trend.name} ${(trend.keywords || []).join(' ')}`;
  return SPOTS.find((s) => !used.has(s.id) && s.fits.test(text)) || SPOTS.find((s) => !used.has(s.id)) || SPOTS[0];
}

const rank = (a, b) => (b.rating ?? 0) * Math.log1p(b.reviewCount ?? 0) - (a.rating ?? 0) * Math.log1p(a.reviewCount ?? 0);

// Stories are for premium bags: leave out wallets, small leather goods and low-priced accessories.
const NOT_A_BAG = /wallet|airtag|card ?holder|key ?(ring|chain|fob)|charm|ornament|coin|passport|strap only|tag holder/i;
export const storyWorthy = (p, minPrice = 100) => p.image && p.price >= minPrice && p.category !== 'wallets' && !NOT_A_BAG.test(p.name);

// Up to `n` bags, one per brand first, best rated first.
function choose(list, n) {
  const sorted = list.filter((p) => storyWorthy(p)).sort(rank);
  const out = [];
  for (const p of sorted) if (out.length < n && !out.some((o) => o.brand === p.brand)) out.push(p);
  for (const p of sorted) if (out.length < n && !out.includes(p)) out.push(p);
  return out;
}

// Strongest product trends with at least `minProducts` tagged bags, plus a gift edit when gifting is trending.
export function planStories(report, products, { max = 4, minProducts = 2, minScore = 45 } = {}) {
  const used = new Set();
  const stories = [];
  for (const trend of report.trends.filter((t) => SCANNABLE.includes(t.type) && t.demandScore >= minScore)) {
    if (stories.length >= max) break;
    const bags = choose(products.filter((p) => p.trends?.includes(trend.name)), 3);
    if (bags.length < minProducts) continue;
    const spot = pickSpot(trend, used);
    used.add(spot.id);
    stories.push({ id: trend.key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), trend, bags, spot, kind: 'trend' });
  }
  const gifting = report.trends.find((t) => t.type === 'theme' && /gift/i.test(t.name) && t.demandScore >= minScore);
  if (gifting && stories.length) {
    const featuredTrends = new Set(stories.map((story) => story.trend.name));
    const bags = choose(products.filter((p) => p.rating >= 4.5 && p.reviewCount >= 10 && p.trends?.some((name) => featuredTrends.has(name))), 3);
    if (bags.length >= minProducts) stories.push({ id: 'gift-edit', trend: gifting, bags, spot: SPOTS.find((s) => s.id === 'orchard-road'), kind: 'gift' });
  }
  return stories;
}

export function promptFor(story) {
  const { spot, trend } = story;
  const palette = trend.type === 'colour' ? `${trend.name.toLowerCase()} accents with ${spot.palette}` : spot.palette;
  return [
    'Photorealistic editorial fashion-campaign background photograph, vertical 9:16 composition.',
    `Location: ${spot.scene}, Singapore. Lighting: ${spot.light}.`,
    `Colour mood: ${palette}. Style the scene and a fictional adult fashion model for the "${trend.name}" trend in premium leather bags.`,
    'Show one adult model in a natural, candid lifestyle moment, positioned on the right side with their face clearly visible; keep the upper-left area and lower half uncluttered for story copy and real catalogue product photos.',
    'Use shallow depth of field with gentle bokeh and a luxury fashion magazine aesthetic.',
    'The model must not hold or wear a bag. Do not generate any bags, handbags or accessories; real catalogue bag photos will be overlaid separately.',
    'No text, signage, logos, watermarks or recognizable brand marks.',
    'Medium-format camera look, natural colours, luxury fashion magazine aesthetic.',
  ].join(' ');
}

const HOOKS = {
  silhouette: (n) => `${n}: the shape everyone is reaching for this season.`,
  material: (n) => `${n} is the texture of the season — soft, rich and made to last.`,
  colour: (n) => `${n} is the shade of the season. Here's how to wear it.`,
  detail: (n) => `${n}: the finishing touch the fashion world can't stop talking about.`,
};

export function storyCopy(story) {
  const { trend, kind } = story;
  if (kind === 'gift') {
    return { eyebrow: 'The gift edit · Singapore', title: 'Gifts they’ll<br>carry for years', hook: 'Top-rated leather bags, loved by thousands of the brands’ own customers.' };
  }
  const titles = { silhouette: trend.name, material: `${trend.name} season`, colour: `In ${trend.name.toLowerCase()}`, detail: trend.name };
  return {
    eyebrow: 'Trending now · Singapore',
    title: titles[trend.type] ?? trend.name,
    hook: trend.summary || HOOKS[trend.type]?.(trend.name) || '',
    proof: trend.mentions >= 2 ? `Featured in ${trend.mentions} fashion stories across ${trend.sources} publications` : null,
  };
}
