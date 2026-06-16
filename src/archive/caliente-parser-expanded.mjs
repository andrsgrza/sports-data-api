import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const OUTPUT_DIR = path.resolve("output");

const TARGET_URL =
  process.env.CALIENTE_URL ??
  "https://sports.caliente.mx/es_MX/Apuestas-Deportivas";

const headless = process.env.HEADLESS !== "false";

const MAX_EXPANSIONS = Number(process.env.CALIENTE_MAX_EXPANSIONS ?? "20");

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

function getRowKey(row) {
  return [row.eventId, row.marketId, row.selectionId].join(":");
}

async function parseVisibleOdds() {
  const capturedAt = new Date().toISOString();

  return page.evaluate(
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
}

async function getCollapsedEvents() {
  return page.evaluate(() => {
    return [
      ...document.querySelectorAll(
        ".expander.event.expander-collapsed.load-on-click[data-mkt_id]",
      ),
    ].map((container) => ({
      marketId: Number(container.dataset.mkt_id),
      title:
        container.querySelector("h6[title]")?.getAttribute("title") ??
        "(unknown event)",
    }));
  });
}

async function expandMarket(marketId) {
  return page.evaluate(
    ({ marketId }) => {
      const container = document.querySelector(
        `.expander.event.expander-collapsed.load-on-click[data-mkt_id="${marketId}"]`,
      );

      if (!container) {
        return false;
      }

      const button = container.querySelector(":scope > h6.expander-button");

      if (!button) {
        return false;
      }

      button.click();

      return true;
    },
    { marketId },
  );
}

try {
  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });

  await page.waitForTimeout(15_000);

  const oddsByKey = new Map();

  function mergeOdds(rows) {
    for (const row of rows) {
      oddsByKey.set(getRowKey(row), row);
    }
  }

  const initialOdds = await parseVisibleOdds();

  mergeOdds(initialOdds);

  console.log(`Initial odds records: ${initialOdds.length}`);

  const attemptedMarketIds = new Set();

  let successfulExpansions = 0;

  for (let index = 0; index < MAX_EXPANSIONS; index += 1) {
    const collapsedEvents = await getCollapsedEvents();

    const nextEvent = collapsedEvents.find(
      (event) => !attemptedMarketIds.has(event.marketId),
    );

    if (!nextEvent) {
      break;
    }

    attemptedMarketIds.add(nextEvent.marketId);

    console.log(`Expanding market ${nextEvent.marketId}: ${nextEvent.title}`);

    try {
      const expanded = await expandMarket(nextEvent.marketId);

      if (!expanded) {
        console.log("Skipped: event disappeared before it could be expanded.");
        continue;
      }

      await page.waitForTimeout(800);

      const currentOdds = await parseVisibleOdds();

      mergeOdds(currentOdds);

      successfulExpansions += 1;
    } catch (error) {
      console.log(
        `Could not expand event: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  const odds = [...oddsByKey.values()];

  const outputPath = path.join(OUTPUT_DIR, "caliente-odds-expanded.json");

  await writeFile(outputPath, JSON.stringify(odds, null, 2), "utf8");

  await page.screenshot({
    path: path.join(OUTPUT_DIR, "caliente-parser-expanded-page.png"),
    fullPage: true,
  });

  console.log("");
  console.log(`Saved ${outputPath}`);
  console.log(`Attempted expansions: ${attemptedMarketIds.size}`);
  console.log(`Successful expansions: ${successfulExpansions}`);
  console.log(`Odds records: ${odds.length}`);
  console.log(`Events: ${new Set(odds.map((row) => row.eventId)).size}`);
  console.log(`Markets: ${new Set(odds.map((row) => row.marketId)).size}`);
  console.log(
    `Sports: ${[...new Set(odds.map((row) => row.sport))].join(", ")}`,
  );
} finally {
  await browser.close();
}
