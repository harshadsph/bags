import assert from 'node:assert/strict';
import test from 'node:test';
import { imageConfig } from '../ai-image.mjs';
import { planStories, promptFor } from '../trend-stories.mjs';

test('image generation can reuse the configured Gemini LLM key', () => {
  const config = imageConfig({
    LLM_API_KEY: 'test-key',
    LLM_BASE_URL: 'https://generativelanguage.googleapis.com/v1beta/openai',
  });

  assert.equal(config.provider, 'gemini');
  assert.equal(config.key, 'test-key');
});

const bag = (id, trends, rating = 4.8) => ({
  id,
  name: `Bag ${id}`,
  brand: `Brand ${id}`,
  category: 'handbags',
  image: `https://example.com/${id}.jpg`,
  price: 500,
  rating,
  reviewCount: 20,
  trends,
});

test('trend and gift stories include only bags tagged to a featured product trend', () => {
  const report = {
    trends: [
      { name: 'Suede', key: 'suede', type: 'material', demandScore: 80 },
      { name: 'Gifting season', key: 'gifting-season', type: 'theme', demandScore: 70 },
    ],
  };
  const products = [
    bag('suede-one', ['Suede']),
    bag('suede-two', ['Suede']),
    bag('suede-three', ['Suede']),
    bag('popular-only', []),
  ];

  const stories = planStories(report, products);
  const trendNames = new Set(stories.filter((story) => story.kind === 'trend').map((story) => story.trend.name));

  assert.ok(stories.some((story) => story.kind === 'gift'));
  for (const story of stories) {
    for (const product of story.bags) {
      assert.ok(product.trends.some((name) => trendNames.has(name)));
    }
  }
  assert.ok(stories.every((story) => story.bags.every((product) => product.id !== 'popular-only')));
});

test('trend-scene prompt features a fictional adult model in Singapore and leaves bags to product photos', () => {
  const prompt = promptFor({
    trend: { name: 'Suede', type: 'material' },
    spot: { scene: 'Joo Chiat shophouses', light: 'morning light', palette: 'warm neutrals' },
  });

  assert.match(prompt, /fictional adult fashion model/);
  assert.match(prompt, /Singapore/);
  assert.match(prompt, /real catalogue bag photos will be overlaid separately/);
  assert.match(prompt, /Do not generate any bags/);
});
