import './env.js';
import { runTrendAgent } from './trends/agent.js';

// `npm run trends` runs the market-trend agent; `-- --dry-run` writes the report without changing the catalogue.
const report = await runTrendAgent({ scan: !process.argv.includes('--dry-run') });

const pad = (s, n) => String(s).padEnd(n).slice(0, n);
console.log(`\nMarket trends (${report.mode}) from ${report.articles} articles and ${report.storeProducts} brand-store products\n`);
console.log(`${pad('Trend', 32)} ${pad('Type', 10)} ${pad('Demand', 7)} ${pad('Mentions', 9)} ${pad('Launches', 9)} ${pad('Stocked', 8)} Action`);
for (const t of report.trends.slice(0, 20)) {
  console.log(`${pad(t.name, 32)} ${pad(t.type, 10)} ${pad(t.demandScore, 7)} ${pad(`${t.mentions}/${t.sources}src`, 9)} ${pad(t.launches, 9)} ${pad(t.coverage, 8)} ${t.recommendation}`);
}
const a = report.automation;
console.log(`\nTrend-driven scan${a.applied ? '' : ' (dry run)'}: ${a.added} new bags for ${a.activeTrends.join(', ') || 'no trends above threshold'}; ${a.tagged} catalogue items tagged.`);
if (report.sourceSuggestions.length) console.log(`Brands to consider as sources: ${report.sourceSuggestions.map((s) => s.brand).join(', ')}`);
console.log('Saved data/trends.json and data/trend-picks.json — restart the server (or use /admin) to refresh the catalogue.');
