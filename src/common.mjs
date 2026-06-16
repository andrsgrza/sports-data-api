import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function loadEnv() {
  // Node 20.6+ supports --env-file. This fallback keeps the POC dependency-free.
  return process.env;
}

export async function saveJson(relativePath, payload) {
  const fullPath = path.resolve(relativePath);
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`Saved ${fullPath}`);
}

export function nowIso() {
  return new Date().toISOString();
}

export async function fetchText(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'user-agent': 'ligamx-odds-poc/0.1 (+manual research POC)',
      accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      ...options.headers,
    },
    ...options,
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
  }

  return response.text();
}
