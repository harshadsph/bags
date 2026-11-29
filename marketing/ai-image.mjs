// AI background generation for the trend stories. Supports Gemini (native image models and Imagen) and
// OpenAI-compatible /images/generations. Results are cached on disk, so each scene is only paid for once.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function imageConfig(env = process.env) {
  // The LLM key is reused only when it belongs to a provider that can also make images (Gemini or OpenAI itself).
  const llmIsGemini = /generativelanguage\.googleapis\.com/.test(env.LLM_BASE_URL || '');
  const llm = env.LLM_API_KEY && (env.LLM_API_KEY.startsWith('AIza') || llmIsGemini || !env.LLM_BASE_URL || /api\.openai\.com/.test(env.LLM_BASE_URL)) ? env.LLM_API_KEY : '';
  const key = env.IMAGE_API_KEY || env.GEMINI_API_KEY || llm || env.OPENAI_API_KEY || '';
  const provider = env.IMAGE_PROVIDER || (key.startsWith('AIza') || env.GEMINI_API_KEY || (key === llm && llmIsGemini) ? 'gemini' : key ? 'openai' : null);
  if (!provider || !key) return null;
  const gemini = provider === 'gemini';
  return {
    provider,
    key,
    model: env.IMAGE_MODEL || (gemini ? 'gemini-3.1-flash-image' : 'gpt-image-1'),
    baseUrl: (env.IMAGE_BASE_URL || (gemini ? 'https://generativelanguage.googleapis.com/v1beta' : 'https://api.openai.com/v1')).replace(/\/$/, ''),
  };
}

async function post(url, headers, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.replace(/\s+/g, ' ').slice(0, 200)}`);
  return JSON.parse(text);
}

const ext = (mime) => (/png/.test(mime) ? 'png' : /webp/.test(mime) ? 'webp' : 'jpg');

export async function generateImage(prompt, cfg) {
  if (cfg.provider === 'gemini' && cfg.model.startsWith('imagen')) {
    const data = await post(`${cfg.baseUrl}/models/${cfg.model}:predict`, { 'x-goog-api-key': cfg.key }, { instances: [{ prompt }], parameters: { sampleCount: 1, aspectRatio: '9:16' } });
    const p = data.predictions?.[0];
    if (!p?.bytesBase64Encoded) throw new Error('No image returned (the prompt may have been blocked by safety filters)');
    return { data: Buffer.from(p.bytesBase64Encoded, 'base64'), ext: ext(p.mimeType || 'image/png') };
  }
  if (cfg.provider === 'gemini') {
    const data = await post(
      `${cfg.baseUrl}/models/${cfg.model}:generateContent`,
      { 'x-goog-api-key': cfg.key },
      { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '9:16' } } },
    );
    const part = data.candidates?.[0]?.content?.parts?.find((x) => x.inlineData || x.inline_data);
    const inline = part?.inlineData || part?.inline_data;
    if (!inline?.data) throw new Error(`No image returned (${data.candidates?.[0]?.finishReason || data.promptFeedback?.blockReason || 'unknown reason'})`);
    return { data: Buffer.from(inline.data, 'base64'), ext: ext(inline.mimeType || inline.mime_type) };
  }
  const dalle = cfg.model.startsWith('dall-e');
  const data = await post(
    `${cfg.baseUrl}/images/generations`,
    { Authorization: `Bearer ${cfg.key}` },
    { model: cfg.model, prompt, n: 1, size: dalle ? '1024x1792' : '1024x1536', ...(dalle ? { response_format: 'b64_json' } : {}) },
  );
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) throw new Error('No image returned');
  return { data: Buffer.from(b64, 'base64'), ext: 'png' };
}

// Order of preference: your own photo in marketing/backgrounds/<spot>.jpg|png|webp, a cached AI image, a new AI image.
// Returns null (→ placeholder background) when no provider is configured or generation fails.
export async function backgroundFor(spot, prompt, { ownDir, cacheDir, cfg, fresh = false, log = console.log }) {
  if (existsSync(ownDir)) {
    const own = (await readdir(ownDir)).find((f) => f.replace(/\.(jpe?g|png|webp)$/i, '') === spot.id);
    if (own) return { file: path.join(ownDir, own), source: 'own photo' };
  }
  const hash = createHash('sha1').update(`${cfg?.model}|${prompt}`).digest('hex').slice(0, 8);
  await mkdir(cacheDir, { recursive: true });
  const cached = (await readdir(cacheDir)).find((f) => f.startsWith(`${spot.id}-${hash}.`));
  if (cached && !fresh) return { file: path.join(cacheDir, cached), source: 'AI-generated', cached: true };
  if (!cfg) return null;
  try {
    log(`  … generating AI background "${spot.name}" with ${cfg.provider} ${cfg.model}`);
    const img = await generateImage(prompt, cfg);
    const file = path.join(cacheDir, `${spot.id}-${hash}.${img.ext}`);
    await writeFile(file, img.data);
    return { file, source: 'AI-generated' };
  } catch (err) {
    log(`  ! AI background for "${spot.name}" failed: ${err.message}`);
    return null;
  }
}
