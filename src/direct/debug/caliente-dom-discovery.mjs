import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const OUTPUT_DIR = path.resolve("output");

const TARGET_URL =
  process.env.CALIENTE_URL ??
  "https://sports.caliente.mx/es_MX/Apuestas-Deportivas";

await mkdir(OUTPUT_DIR, { recursive: true });

const browser = await chromium.launch({
  headless: false,
});

const context = await browser.newContext({
  viewport: {
    width: 1600,
    height: 1200,
  },
  locale: "es-MX",
});

const page = await context.newPage();

try {
  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });

  await page.waitForTimeout(15_000);

  const nodes = await page.evaluate(() => {
    const relevantAttributePattern =
      /(event|ev[-_]?id|market|mkt[-_]?id|selection|seln[-_]?id|price|odds)/i;

    return [...document.querySelectorAll("*")]
      .map((element) => {
        const attributes = Object.fromEntries(
          [...element.attributes].map((attribute) => [
            attribute.name,
            attribute.value,
          ]),
        );

        const hasRelevantAttribute = Object.keys(attributes).some((name) =>
          relevantAttributePattern.test(name),
        );

        if (!hasRelevantAttribute) {
          return null;
        }

        return {
          tag: element.tagName,
          attributes,
          text: element.textContent?.replace(/\s+/g, " ").trim().slice(0, 500),
          outerHTML: element.outerHTML.slice(0, 2_000),
        };
      })
      .filter(Boolean);
  });

  await writeFile(
    path.join(OUTPUT_DIR, "caliente-dom-nodes.json"),
    JSON.stringify(nodes, null, 2),
    "utf8",
  );

  console.log(`Saved ${path.join(OUTPUT_DIR, "caliente-dom-nodes.json")}`);

  console.log(`Relevant DOM nodes: ${nodes.length}`);
} finally {
  await browser.close();
}
