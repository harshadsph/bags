import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Loads backend/.env (ADMIN_TOKEN, LLM_API_KEY, …) if present. Variables already set in the shell take precedence.
try {
  process.loadEnvFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.env'));
} catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
