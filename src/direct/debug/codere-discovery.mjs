import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { nowIso, saveJson } from '../common.mjs';

const initialUrl = process.env.CODERE_LIGAMX_URL ?? process.env.CODERE_SPORTS_URL ?? 'https://www.codere.mx/deportes';
await mkdir('output', { recursive: true });

const browser = await chromium.launch({ headless: process.env.HEADLESS !== 'false' });
const page = await browser.newPage({ locale: 'es-MX' });
const jsonResponses = [];

page.on('response', async (response) => {
  const contentType = response.headers()['content-type'] ?? '';
  if (!contentType.includes('json')) return;
  try {
    jsonResponses.push({
      url: response.url(),
      status: response.status(),
      contentType,
      body: await response.text(),
    });
  } catch {
    // Ignore unreadable response bodies.
  }
});

await page.goto(initialUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
await page.waitForTimeout(6_000);

const candidateLinks = await page.locator('a').evaluateAll((links) =>
  links
    .map((link) => ({ text: (link.textContent ?? '').trim(), href: link.href }))
    .filter((link) => /liga\s*mx|méxico|mexico/i.test(`${link.text} ${link.href}`)),
);

const html = await page.content();
const text = await page.locator('body').innerText();
await writeFile('output/codere-rendered.html', html, 'utf8');
await writeFile('output/codere-rendered.txt', text, 'utf8');
await page.screenshot({ path: 'output/codere-rendered.png', fullPage: true });
await saveJson('output/codere-candidate-links.json', {
  capturedAt: nowIso(),
  sourcePage: initialUrl,
  candidateCount: candidateLinks.length,
  candidateLinks,
});
await saveJson('output/codere-network-responses.json', {
  capturedAt: nowIso(),
  sourcePage: initialUrl,
  responseCount: jsonResponses.length,
  responses: jsonResponses,
});

await browser.close();

console.log(`Captured ${jsonResponses.length} JSON responses from Codere.`);
console.log(`Found ${candidateLinks.length} candidate Liga MX / Mexico links.`);
console.log('Inspect output/codere-candidate-links.json first. If a Liga MX URL appears, set CODERE_LIGAMX_URL in .env and run again.');
