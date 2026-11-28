import './env.js';
import { scanAll } from './scanner.js';
import { scanReviews } from './reviews.js';

// `npm run scan` refreshes products and reviews; `npm run scan -- --reviews-only` keeps the current products.
if (!process.argv.includes('--reviews-only')) {
  const result = await scanAll();
  console.log(`\nDone: ${result.items.length} leather bags saved to data/external.json`);
}
const reviews = await scanReviews();
console.log(`Done: reviews for ${Object.keys(reviews.products).length} products saved to data/reviews.json`);
