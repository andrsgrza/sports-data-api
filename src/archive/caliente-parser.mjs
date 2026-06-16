import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const OUTPUT_DIR = path.resolve("output");

const TARGET_URL =
  process.env.CALIENTE_URL ??
  "https://sports.caliente.mx/es_MX/Apuestas-Deportivas";

const headless = process.env.HEADLESS !== "false";

await mkdir(OUTPUT_DIR, { recursive: true });

const browser = await chromium.launch({
  headless,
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

  const capturedAt = new Date().toISOString();

  const odds = await page.evaluate(
    ({ capturedAt }) => {
      function extractIdFromClass(className, prefix) {
        const match = className.match(
          new RegExp(`(?:^|\\s)${prefix}-(\\d+)(?:\\s|$)`),
        );

        return match ? Number(match[1]) : null;
      }

      return [...document.querySelectorAll(".expander.event[data-mkt_id]")]
        .flatMap((eventContainer) => {
          const className = eventContainer.className;

          const marketId = Number(eventContainer.dataset.mkt_id);

          const marketCode =
            className.match(/(?:^|\s)mkt-sort-([A-Z0-9_-]+)/)?.[1] ?? null;

          const sport =
            className.match(/(?:^|\s)sport-([A-Z0-9_-]+)/)?.[1] ?? null;

          const eventName =
            eventContainer.querySelector("h6[title]")?.getAttribute("title") ??
            null;

          const eventNode = eventContainer.querySelector("[data-ev_id]");

          const eventId = eventNode?.dataset.ev_id
            ? Number(eventNode.dataset.ev_id)
            : null;

          const clock =
            eventContainer.querySelector(".clock")?.textContent?.trim() ?? null;

          const period =
            eventContainer.querySelector(".period")?.textContent?.trim() ??
            null;

          const score =
            eventContainer.querySelector(".score")?.textContent?.trim() ?? null;

          const inplay =
            eventContainer.classList.contains("inplay") ||
            Boolean(eventNode?.classList.contains("inplay")) ||
            Boolean(clock) ||
            Boolean(period) ||
            Boolean(score);

          return [
            ...eventContainer.querySelectorAll(
              'button[name="add-to-slip"][class*="seln-"]',
            ),
          ].map((button) => {
            const buttonClassName = button.className;

            return {
              bookmaker: "Caliente",
              sport,
              eventId,
              event: eventName,
              marketId,
              marketCode,
              selectionId: extractIdFromClass(buttonClassName, "seln"),
              selection:
                button.querySelector(".seln-name")?.textContent?.trim() ?? null,
              fractionalOdds:
                button.querySelector(".price.frac")?.textContent?.trim() ??
                null,
              decimalOdds:
                button.querySelector(".price.dec")?.textContent?.trim() ?? null,
              americanOdds:
                button.querySelector(".price.us")?.textContent?.trim() ?? null,
              inplay,
              clock,
              period,
              score,
              capturedAt,
            };
          });
        })
        .filter((row) => row.selectionId !== null);
    },
    { capturedAt },
  );

  const outputPath = path.join(OUTPUT_DIR, "caliente-odds-normalized.json");

  await writeFile(outputPath, JSON.stringify(odds, null, 2), "utf8");

  await page.screenshot({
    path: path.join(OUTPUT_DIR, "caliente-parser-page.png"),
    fullPage: true,
  });

  console.log(`Saved ${outputPath}`);
  console.log(`Odds records: ${odds.length}`);
  console.log(`Events: ${new Set(odds.map((row) => row.eventId)).size}`);
  console.log(`Markets: ${new Set(odds.map((row) => row.marketId)).size}`);
  console.log(
    `Sports: ${[...new Set(odds.map((row) => row.sport))].join(", ")}`,
  );

  if (odds.length === 0) {
    console.log("");
    console.log("No odds were parsed.");
    console.log(`Current URL: ${page.url()}`);
    console.log(`Page title: ${await page.title()}`);
    console.log(
      "Inspect output/caliente-parser-page.png to confirm whether Cloudflare blocked the page.",
    );
  }
} finally {
  await browser.close();
}
