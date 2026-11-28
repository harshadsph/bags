import { readFile, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DATA_DIR = process.env.DATA_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');

const file = (name) => path.join(DATA_DIR, `${name}.json`);

export async function load(name, fallback) {
  if (!existsSync(file(name))) return fallback;
  return JSON.parse(await readFile(file(name), 'utf8'));
}

// Write to a temp file then rename so a crash never leaves a half-written JSON file.
export async function save(name, data) {
  const tmp = `${file(name)}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2));
  await rename(tmp, file(name));
}
