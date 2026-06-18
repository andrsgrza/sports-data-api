import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { normalizeCalienteRowsToCanonical } from "../odds/normalize/caliente.mjs";

const OUTPUT_DIR = path.resolve("output");

const TARGET_URL =
  process.env.CALIENTE_URL ??
  "https://sports.caliente.mx/es_MX/Apuestas-Deportivas";

const headless = process.env.HEADLESS !== "false";

const WAIT_AFTER_PAGE_LOAD_MS = Number(
  process.env.CALIENTE_WAIT_AFTER_PAGE_LOAD_MS ?? "15000",
);

const WAIT_AFTER_EXPANSION_MS = Number(
  process.env.CALIENTE_WAIT_AFTER_EXPANSION_MS ?? "3000",
);

const WAIT_AFTER_TAB_CLICK_MS = Number(
  process.env.CALIENTE_WAIT_AFTER_TAB_CLICK_MS ?? "2000",
);

const CALIENTE_TIMEZONE_OFFSET =
  process.env.CALIENTE_TIMEZONE_OFFSET ?? "-06:00";

function getArgument(name) {
  const index = process.argv.indexOf(name);

  if (index === -1) {
    return null;
  }

  return process.argv[index + 1] ?? null;
}

function hasArgument(name) {
  return process.argv.includes(name);
}

function normalizeText(value) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function slugify(value) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function buildStartDateTime(startDate, startTime, capturedAt) {
  if (!startDate || !startTime) {
    return null;
  }

  const monthNumbers = {
    Ene: "01",
    Feb: "02",
    Mar: "03",
    Abr: "04",
    May: "05",
    Jun: "06",
    Jul: "07",
    Ago: "08",
    Sep: "09",
    Oct: "10",
    Nov: "11",
    Dic: "12",
  };

  const match = startDate.match(
    /^(\d{1,2})\s+(Ene|Feb|Mar|Abr|May|Jun|Jul|Ago|Sep|Oct|Nov|Dic)$/i,
  );

  if (!match) {
    return null;
  }

  const day = match[1].padStart(2, "0");

  const normalizedMonth =
    match[2][0].toUpperCase() + match[2].slice(1).toLowerCase();

  const month = monthNumbers[normalizedMonth];

  if (!month) {
    return null;
  }

  const capturedDate = new Date(capturedAt);

  let year = capturedDate.getUTCFullYear();

  const candidateDate = new Date(
    `${year}-${month}-${day}T${startTime}:00${CALIENTE_TIMEZONE_OFFSET}`,
  );

  const sixMonthsInMilliseconds = 180 * 24 * 60 * 60 * 1000;

  if (
    candidateDate.getTime() <
    capturedDate.getTime() - sixMonthsInMilliseconds
  ) {
    year += 1;
  }

  return `${year}-${month}-${day}T${startTime}:00${CALIENTE_TIMEZONE_OFFSET}`;
}

function flattenStandardEvents(events) {
  return events.flatMap((event) =>
    event.markets.flatMap((market) =>
      market.selections.map((selection) => ({
        bookmaker: event.bookmaker,
        category: event.category,
        capturedAt: event.capturedAt,
        eventId: event.eventId,
        event: event.event,
        teams: event.teams,
        startDate: event.startDate,
        startTime: event.startTime,
        startDateTime: event.startDateTime,
        marketId: market.marketId,
        rawMarketCode: market.rawMarketCode,
        marketCode: market.marketCode,
        marketName: market.marketName,
        selectionId: selection.selectionId,
        selection: selection.selection,
        team: selection.team,
        pitcher: selection.pitcher,
        fractionalOdds: selection.fractionalOdds,
        decimalOdds: selection.decimalOdds,
        americanOdds: selection.americanOdds,
      })),
    ),
  );
}

function flattenWorldCup(worldCup) {
  const groupWinnerRows = worldCup.tabs.groups.groups.flatMap((group) =>
    group.teams
      .filter((team) => team.odds)
      .map((team) => ({
        bookmaker: worldCup.bookmaker,
        category: worldCup.category,
        capturedAt: worldCup.capturedAt,
        tabId: worldCup.tabs.groups.tabId,
        tabName: worldCup.tabs.groups.tabName,
        marketCode: worldCup.tabs.groups.marketCode,
        marketName: worldCup.tabs.groups.marketName,
        group: group.group,
        team: team.team,
        position: team.position,
        played: team.played,
        wins: team.wins,
        draws: team.draws,
        losses: team.losses,
        goalsFor: team.goalsFor,
        goalsAgainst: team.goalsAgainst,
        goalDifference: team.goalDifference,
        points: team.points,
        eventId: team.odds.eventId,
        marketId: team.odds.marketId,
        selectionId: team.odds.selectionId,
        fractionalOdds: team.odds.fractionalOdds,
        decimalOdds: team.odds.decimalOdds,
        americanOdds: team.odds.americanOdds,
      })),
  );

  const championRows = worldCup.tabs.champion.selections.map((selection) => ({
    bookmaker: worldCup.bookmaker,
    category: worldCup.category,
    capturedAt: selection.capturedAt,
    tabId: worldCup.tabs.champion.tabId,
    tabName: worldCup.tabs.champion.tabName,
    marketCode: worldCup.tabs.champion.marketCode,
    marketName: worldCup.tabs.champion.marketName,
    group: null,
    team: selection.team,
    position: selection.position,
    eventId: selection.eventId,
    marketId: selection.marketId,
    selectionId: selection.selectionId,
    fractionalOdds: selection.fractionalOdds,
    decimalOdds: selection.decimalOdds,
    americanOdds: selection.americanOdds,
  }));

  return [...groupWinnerRows, ...championRows];
}

function printUsage() {
  console.log(`
Usage:

  List available categories:

    HEADLESS=false node --env-file=.env \\
      src/direct/caliente-category-parser.mjs \\
      --list-categories

  Parse one standard category:

    HEADLESS=false node --env-file=.env \\
      src/direct/caliente-category-parser.mjs \\
      --category "LIGA MX"

    HEADLESS=false node --env-file=.env \\
      src/direct/caliente-category-parser.mjs \\
      --category "MUNDIAL 2026 – PARTIDOS"

    HEADLESS=false node --env-file=.env \\
      src/direct/caliente-category-parser.mjs \\
      --category "MLB"

  Parse Mundial 2026 groups and tournament-winner odds:

    HEADLESS=false node --env-file=.env \\
      src/direct/caliente-category-parser.mjs \\
      --category "MUNDIAL 2026"
`);
}

const requestedCategory = getArgument("--category");
const shouldListCategories = hasArgument("--list-categories");

if (!requestedCategory && !shouldListCategories) {
  printUsage();
  process.exit(1);
}

await mkdir(OUTPUT_DIR, {
  recursive: true,
});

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

async function getCategories() {
  return page.evaluate(() => {
    function cleanText(value) {
      return value?.replace(/\s+/g, " ").trim() ?? "";
    }

    return [...document.querySelectorAll(".fragment.expander")]
      .map((section, index) => {
        const directHeader =
          section.querySelector(":scope > h4.expander-button") ??
          section.querySelector(":scope > .expander-button");

        const title =
          cleanText(
            directHeader?.querySelector(".title-wrapper")?.textContent,
          ) || cleanText(directHeader?.textContent);

        if (!title) {
          return null;
        }

        return {
          index,
          title,
          collapsed: section.classList.contains("expander-collapsed"),
        };
      })
      .filter(Boolean);
  });
}

async function findCategory(categoryName) {
  const normalizedRequestedCategory = normalizeText(categoryName);

  const categories = await getCategories();

  const exactMatch = categories.find(
    (category) => normalizeText(category.title) === normalizedRequestedCategory,
  );

  if (exactMatch) {
    return exactMatch;
  }

  const partialMatches = categories.filter((category) =>
    normalizeText(category.title).includes(normalizedRequestedCategory),
  );

  if (partialMatches.length === 1) {
    return partialMatches[0];
  }

  if (partialMatches.length > 1) {
    throw new Error(
      [
        `More than one category matches "${categoryName}":`,
        ...partialMatches.map((category) => `  - ${category.title}`),
        "",
        "Use the exact category title.",
      ].join("\n"),
    );
  }

  throw new Error(
    [
      `Category not found: "${categoryName}"`,
      "",
      "Run with --list-categories to inspect the available titles.",
    ].join("\n"),
  );
}

async function expandCategory(categoryIndex) {
  return page.evaluate(
    ({ categoryIndex }) => {
      const sections = [...document.querySelectorAll(".fragment.expander")];

      const section = sections[categoryIndex];

      if (!section) {
        throw new Error(`Category index not found: ${categoryIndex}`);
      }

      if (!section.classList.contains("expander-collapsed")) {
        return {
          clicked: false,
          reason: "Category was already expanded.",
        };
      }

      const header =
        section.querySelector(":scope > h4.expander-button") ??
        section.querySelector(":scope > .expander-button");

      if (!header) {
        throw new Error("Category header could not be found.");
      }

      header.click();

      return {
        clicked: true,
        reason: "Category header clicked.",
      };
    },
    { categoryIndex },
  );
}

async function clickStandingsTab(categoryIndex, tabId) {
  const section = page.locator(".fragment.expander").nth(categoryIndex);

  const button = section.locator(
    `button.standings-tab[data-tab-id="${tabId}"]`,
  );

  if ((await button.count()) === 0) {
    throw new Error(`Tab button not found: ${tabId}`);
  }

  await button.click();

  await page.waitForFunction(
    ({ categoryIndex, tabId }) => {
      const sections = [...document.querySelectorAll(".fragment.expander")];

      const section = sections[categoryIndex];

      const activeTab = section?.querySelector("button.standings-tab.active");

      const activeContent = section?.querySelector(
        `.standings-tab-content[data-tab-id="${tabId}"]`,
      );

      return (
        activeTab?.getAttribute("data-tab-id") === tabId &&
        activeContent &&
        !activeContent.classList.contains("hidden")
      );
    },
    {
      categoryIndex,
      tabId,
    },
    {
      timeout: 5_000,
    },
  );

  await page.waitForTimeout(WAIT_AFTER_TAB_CLICK_MS);
}

async function parseStandardCategory(categoryTitle) {
  const capturedAt = new Date().toISOString();
  const normalizedCategoryTitle = normalizeText(categoryTitle);

  return page.evaluate(
    ({ capturedAt, normalizedCategoryTitle }) => {
      function normalizeTextInBrowser(value) {
        return value
          .normalize("NFD")
          .replace(/\p{Diacritic}/gu, "")
          .replace(/\s+/g, " ")
          .trim()
          .toUpperCase();
      }

      function cleanText(value) {
        return value?.replace(/\s+/g, " ").trim() ?? null;
      }

      function extractNumericId(className, prefix) {
        const match = className.match(
          new RegExp(`(?:^|\\s)${prefix}-(\\d+)(?:\\s|$)`),
        );

        return match ? Number(match[1]) : null;
      }

      function extractSectionTitle(section) {
        const directHeader =
          section.querySelector(":scope > h4.expander-button") ??
          section.querySelector(":scope > .expander-button");

        return (
          cleanText(
            directHeader?.querySelector(".title-wrapper")?.textContent,
          ) || cleanText(directHeader?.textContent)
        );
      }

      function extractRawMarketCode(button) {
        const marketCell = button.closest('[class*="mkt-sort-"]');

        if (!marketCell) {
          return null;
        }

        return (
          marketCell.className.match(/(?:^|\s)mkt-sort-([A-Z0-9_-]+)/)?.[1] ??
          null
        );
      }

      function mapMarketCode(rawMarketCode, selections) {
        const directMappings = {
          HHTT: "MONEYLINE",
          FHOT: "RUN_LINE",
          FTPO: "TOTAL_RUNS",
        };

        if (rawMarketCode && directMappings[rawMarketCode]) {
          return directMappings[rawMarketCode];
        }

        const normalizedSelections = selections.map((selection) =>
          normalizeTextInBrowser(selection.selection ?? ""),
        );

        const hasDraw = normalizedSelections.includes("EMPATE");

        const containsOverUnder = normalizedSelections.some(
          (selection) => /^O\s+\d/.test(selection) || /^U\s+\d/.test(selection),
        );

        const containsHandicap = normalizedSelections.some((selection) =>
          /^[+-]\d/.test(selection),
        );

        if (selections.length === 3 && hasDraw) {
          return "MATCH_RESULT_1X2";
        }

        if (containsOverUnder) {
          return "TOTALS";
        }

        if (containsHandicap) {
          return "HANDICAP";
        }

        if (selections.length === 2) {
          return "MONEYLINE";
        }

        return "UNKNOWN";
      }

      function getMarketName(marketCode) {
        const names = {
          MATCH_RESULT_1X2: "Resultado del partido",
          MONEYLINE: "A Ganar",
          RUN_LINE: "Hándicap",
          HANDICAP: "Hándicap",
          TOTAL_RUNS: "Totales",
          TOTALS: "Totales",
          UNKNOWN: "Desconocido",
        };

        return names[marketCode] ?? "Desconocido";
      }

      function findEventNode(section, eventId) {
        return section.querySelector(`[data-ev_id="${eventId}"]`);
      }

      function extractStartDate(section, eventId) {
        const eventNode = findEventNode(section, eventId);

        return cleanText(eventNode?.querySelector(".date")?.textContent);
      }

      function extractStartTime(section, eventId) {
        const eventNode = findEventNode(section, eventId);

        return cleanText(eventNode?.querySelector(".time")?.textContent);
      }

      function extractRowTeamName(button) {
        const row = button.closest("tr");

        return cleanText(
          row?.querySelector(".event-name .team-name a")?.textContent,
        );
      }

      function extractRowPitcher(button) {
        const row = button.closest("tr");

        return cleanText(
          row?.querySelector(".event-name .pitcher")?.textContent,
        );
      }

      function extractSelectionName(button) {
        const nameFromSelection = cleanText(
          button.querySelector(".seln-name")?.textContent,
        );

        if (nameFromSelection) {
          return nameFromSelection;
        }

        const nameFromTitle = cleanText(button.getAttribute("title"));

        if (nameFromTitle) {
          return nameFromTitle;
        }

        return extractRowTeamName(button);
      }

      const section = [...document.querySelectorAll(".fragment.expander")].find(
        (candidateSection) => {
          const title = extractSectionTitle(candidateSection);

          return (
            title && normalizeTextInBrowser(title) === normalizedCategoryTitle
          );
        },
      );

      if (!section) {
        throw new Error(
          `Expanded category could not be found: ${normalizedCategoryTitle}`,
        );
      }

      const buttons = [
        ...section.querySelectorAll(
          'button[name="add-to-slip"][class*="seln-"]',
        ),
      ];

      const flatSelections = buttons
        .map((button) => {
          const className = button.className;

          const eventId = extractNumericId(className, "ev");
          const marketId = extractNumericId(className, "mkt");
          const selectionId = extractNumericId(className, "seln");

          if (!eventId || !marketId || !selectionId) {
            return null;
          }

          return {
            bookmaker: "Caliente",
            category: extractSectionTitle(section),
            eventId,
            marketId,
            rawMarketCode: extractRawMarketCode(button),
            selectionId,
            selection: extractSelectionName(button),
            team: extractRowTeamName(button),
            pitcher: extractRowPitcher(button),
            fractionalOdds: cleanText(
              button.querySelector(".price.frac")?.textContent,
            ),
            decimalOdds: cleanText(
              button.querySelector(".price.dec")?.textContent,
            ),
            americanOdds: cleanText(
              button.querySelector(".price.us")?.textContent,
            ),
            startDate: extractStartDate(section, eventId),
            startTime: extractStartTime(section, eventId),
            capturedAt,
          };
        })
        .filter(Boolean);

      const eventsById = new Map();

      for (const selection of flatSelections) {
        const eventKey = String(selection.eventId);

        const currentEvent = eventsById.get(eventKey) ?? {
          bookmaker: selection.bookmaker,
          category: selection.category,
          eventId: selection.eventId,
          event: null,
          teams: [],
          startDate: selection.startDate,
          startTime: selection.startTime,
          capturedAt: selection.capturedAt,
          markets: [],
        };

        if (selection.team && !currentEvent.teams.includes(selection.team)) {
          currentEvent.teams.push(selection.team);
        }

        let market = currentEvent.markets.find(
          (candidateMarket) => candidateMarket.marketId === selection.marketId,
        );

        if (!market) {
          market = {
            marketId: selection.marketId,
            rawMarketCode: selection.rawMarketCode,
            marketCode: null,
            marketName: null,
            selections: [],
          };

          currentEvent.markets.push(market);
        }

        market.selections.push({
          selectionId: selection.selectionId,
          selection: selection.selection,
          team: selection.team,
          pitcher: selection.pitcher,
          fractionalOdds: selection.fractionalOdds,
          decimalOdds: selection.decimalOdds,
          americanOdds: selection.americanOdds,
        });

        eventsById.set(eventKey, currentEvent);
      }

      const events = [...eventsById.values()];

      for (const event of events) {
        for (const market of event.markets) {
          market.marketCode = mapMarketCode(
            market.rawMarketCode,
            market.selections,
          );

          market.marketName = getMarketName(market.marketCode);
        }

        if (event.teams.length >= 2) {
          event.event = [event.teams[0], event.teams[1]].join(" vs ");

          continue;
        }

        const primaryMarket =
          event.markets.find(
            (market) => market.marketCode === "MATCH_RESULT_1X2",
          ) ?? event.markets[0];

        const nonDrawSelections =
          primaryMarket?.selections.filter(
            (selection) =>
              normalizeTextInBrowser(selection.selection ?? "") !== "EMPATE",
          ) ?? [];

        if (nonDrawSelections.length === 2) {
          event.event = [
            nonDrawSelections[0].selection,
            nonDrawSelections[1].selection,
          ].join(" vs ");
        }
      }

      return events;
    },
    {
      capturedAt,
      normalizedCategoryTitle,
    },
  );
}

async function parseWorldCupGroups(categoryIndex) {
  const capturedAt = new Date().toISOString();

  await clickStandingsTab(categoryIndex, "tab_groups");

  return page.evaluate(
    ({ categoryIndex, capturedAt }) => {
      function cleanText(value) {
        return value?.replace(/\s+/g, " ").trim() ?? null;
      }

      function extractNumericId(className, prefix) {
        const match = className.match(
          new RegExp(`(?:^|\\s)${prefix}-(\\d+)(?:\\s|$)`),
        );

        return match ? Number(match[1]) : null;
      }

      function extractOdds(row) {
        const button = row.querySelector(
          'button[name="add-to-slip"][class*="seln-"]',
        );

        if (!button) {
          return null;
        }

        return {
          eventId: extractNumericId(button.className, "ev"),
          marketId: extractNumericId(button.className, "mkt"),
          selectionId: extractNumericId(button.className, "seln"),
          fractionalOdds: cleanText(
            button.querySelector(".price.frac")?.textContent,
          ),
          decimalOdds: cleanText(
            button.querySelector(".price.dec")?.textContent,
          ),
          americanOdds: cleanText(
            button.querySelector(".price.us")?.textContent,
          ),
        };
      }

      function parseNumber(value) {
        const number = Number(value);

        return Number.isNaN(number) ? null : number;
      }

      const section = [...document.querySelectorAll(".fragment.expander")][
        categoryIndex
      ];

      const activeContent = section?.querySelector(
        '.standings-tab-content[data-tab-id="tab_groups"]:not(.hidden)',
      );

      if (!activeContent) {
        throw new Error("Active World Cup groups content not found.");
      }

      const tables = [...activeContent.querySelectorAll("table")];

      return tables.map((table, tableIndex) => {
        const fallbackGroupName = `Grupo ${String.fromCharCode(65 + tableIndex)}`;

        const detectedGroupName =
          cleanText(table.previousElementSibling?.textContent) ||
          fallbackGroupName;

        const rows = [...table.querySelectorAll("tbody tr")];

        const teams = rows
          .map((row) => {
            const positionText =
              cleanText(row.querySelector(".col-pos")?.textContent) ?? "";

            const positionMatch = positionText.match(/\d+/);

            const position = positionMatch ? Number(positionMatch[0]) : null;

            const team = cleanText(row.querySelector(".col-team")?.textContent);

            const stats = [...row.querySelectorAll(".col-stat")].map((cell) =>
              parseNumber(cleanText(cell.textContent)),
            );

            if (!team) {
              return null;
            }

            return {
              position,
              team,
              played: stats[0] ?? null,
              wins: stats[1] ?? null,
              draws: stats[2] ?? null,
              losses: stats[3] ?? null,
              goalsFor: stats[4] ?? null,
              goalsAgainst: stats[5] ?? null,
              goalDifference: stats[6] ?? null,
              points: stats[7] ?? null,
              odds: extractOdds(row),
            };
          })
          .filter(Boolean);

        return {
          group: detectedGroupName,
          teams,
        };
      });
    },
    {
      categoryIndex,
      capturedAt,
    },
  );
}

async function parseWorldCupChampion(categoryIndex) {
  const capturedAt = new Date().toISOString();

  await clickStandingsTab(categoryIndex, "tab_t0");

  return page.evaluate(
    ({ categoryIndex, capturedAt }) => {
      function cleanText(value) {
        return value?.replace(/\s+/g, " ").trim() ?? null;
      }

      function extractNumericId(className, prefix) {
        const match = className.match(
          new RegExp(`(?:^|\\s)${prefix}-(\\d+)(?:\\s|$)`),
        );

        return match ? Number(match[1]) : null;
      }

      const section = [...document.querySelectorAll(".fragment.expander")][
        categoryIndex
      ];

      const activeContent = section?.querySelector(
        '.standings-tab-content[data-tab-id="tab_t0"]:not(.hidden)',
      );

      if (!activeContent) {
        throw new Error("Active World Cup champion content not found.");
      }

      const rows = [...activeContent.querySelectorAll("tbody tr")];

      return rows
        .map((row) => {
          const positionText =
            cleanText(row.querySelector(".col-pos")?.textContent) ?? "";

          const positionMatch = positionText.match(/\d+/);

          const position = positionMatch ? Number(positionMatch[0]) : null;

          const team = cleanText(row.querySelector(".col-team")?.textContent);

          const button = row.querySelector(
            'button[name="add-to-slip"][class*="seln-"]',
          );

          if (!team || !button) {
            return null;
          }

          return {
            position,
            team,
            eventId: extractNumericId(button.className, "ev"),
            marketId: extractNumericId(button.className, "mkt"),
            selectionId: extractNumericId(button.className, "seln"),
            fractionalOdds: cleanText(
              button.querySelector(".price.frac")?.textContent,
            ),
            decimalOdds: cleanText(
              button.querySelector(".price.dec")?.textContent,
            ),
            americanOdds: cleanText(
              button.querySelector(".price.us")?.textContent,
            ),
            capturedAt,
          };
        })
        .filter(Boolean);
    },
    {
      categoryIndex,
      capturedAt,
    },
  );
}

async function parseWorldCupCategory(category) {
  const capturedAt = new Date().toISOString();

  const groups = await parseWorldCupGroups(category.index);

  const championSelections = await parseWorldCupChampion(category.index);

  return {
    bookmaker: "Caliente",
    category: category.title,
    capturedAt,
    tabs: {
      groups: {
        tabId: "tab_groups",
        tabName: "Grupos",
        marketCode: "GROUP_WINNER",
        marketName: "Ganador del grupo",
        groups,
      },
      champion: {
        tabId: "tab_t0",
        tabName: "Campeón",
        marketCode: "TOURNAMENT_WINNER",
        marketName: "Campeón del torneo",
        selections: championSelections,
      },
    },
  };
}

try {
  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });

  await page.waitForTimeout(WAIT_AFTER_PAGE_LOAD_MS);

  const categories = await getCategories();

  if (shouldListCategories) {
    console.log("");
    console.log("Available categories:");
    console.log("");

    for (const category of categories) {
      const status = category.collapsed ? "collapsed" : "expanded";

      console.log(`  - ${category.title} [${status}]`);
    }

    console.log("");
  } else {
    const category = await findCategory(requestedCategory);

    console.log(`Category found: ${category.title}`);
    console.log(
      `Initial state: ${category.collapsed ? "collapsed" : "expanded"}`,
    );

    const expansionResult = await expandCategory(category.index);

    console.log(expansionResult.reason);

    await page.waitForTimeout(WAIT_AFTER_EXPANSION_MS);

    const slug = slugify(category.title);

    const isWorldCupSpecialCategory =
      normalizeText(category.title) === "MUNDIAL 2026";

    if (isWorldCupSpecialCategory) {
      const worldCup = await parseWorldCupCategory(category);

      const outputPath = path.join(
        OUTPUT_DIR,
        `caliente-category-${slug}.json`,
      );

      const flatOutputPath = path.join(
        OUTPUT_DIR,
        `caliente-category-${slug}-flat.json`,
      );

      const canonicalOutputPath = path.join(
        OUTPUT_DIR,
        `caliente-category-${slug}-canonical.json`,
      );

      const flatRows = flattenWorldCup(worldCup);

      const canonicalRows = normalizeCalienteRowsToCanonical(flatRows);

      await writeFile(outputPath, JSON.stringify(worldCup, null, 2), "utf8");

      await writeFile(
        flatOutputPath,
        JSON.stringify(flatRows, null, 2),
        "utf8",
      );

      await writeFile(
        canonicalOutputPath,
        JSON.stringify(canonicalRows, null, 2),
        "utf8",
      );

      await page.screenshot({
        path: path.join(OUTPUT_DIR, `caliente-category-${slug}.png`),
        fullPage: true,
      });

      const groupCount = worldCup.tabs.groups.groups.length;

      const groupTeamCount = worldCup.tabs.groups.groups.flatMap(
        (group) => group.teams,
      ).length;

      const championSelectionCount = worldCup.tabs.champion.selections.length;

      console.log("");
      console.log(`Saved ${outputPath}`);
      console.log(`Saved ${flatOutputPath}`);
      console.log(`Saved ${canonicalOutputPath}`);
      console.log(`Groups: ${groupCount}`);
      console.log(`Group teams: ${groupTeamCount}`);
      console.log(`Champion selections: ${championSelectionCount}`);
      console.log(`Flat rows: ${flatRows.length}`);
      console.log(`Canonical rows: ${canonicalRows.length}`);
    } else {
      const parsedEvents = await parseStandardCategory(category.title);

      const events = parsedEvents.map((event) => ({
        ...event,
        startDateTime: buildStartDateTime(
          event.startDate,
          event.startTime,
          event.capturedAt,
        ),
      }));

      const outputPath = path.join(
        OUTPUT_DIR,
        `caliente-category-${slug}-events.json`,
      );

      const flatOutputPath = path.join(
        OUTPUT_DIR,
        `caliente-category-${slug}-flat.json`,
      );

      const canonicalOutputPath = path.join(
        OUTPUT_DIR,
        `caliente-category-${slug}-canonical.json`,
      );

      const flatRows = flattenStandardEvents(events);

      const canonicalRows = normalizeCalienteRowsToCanonical(flatRows);

      await writeFile(outputPath, JSON.stringify(events, null, 2), "utf8");

      await writeFile(
        flatOutputPath,
        JSON.stringify(flatRows, null, 2),
        "utf8",
      );

      await writeFile(
        canonicalOutputPath,
        JSON.stringify(canonicalRows, null, 2),
        "utf8",
      );

      await page.screenshot({
        path: path.join(OUTPUT_DIR, `caliente-category-${slug}.png`),
        fullPage: true,
      });

      const marketCount = events.flatMap((event) => event.markets).length;

      const selectionCount = events
        .flatMap((event) => event.markets)
        .flatMap((market) => market.selections).length;

      console.log("");
      console.log(`Saved ${outputPath}`);
      console.log(`Saved ${flatOutputPath}`);
      console.log(`Saved ${canonicalOutputPath}`);
      console.log(`Events: ${events.length}`);
      console.log(`Markets: ${marketCount}`);
      console.log(`Selections: ${selectionCount}`);
      console.log(`Flat rows: ${flatRows.length}`);
      console.log(`Canonical rows: ${canonicalRows.length}`);
    }
  }
} finally {
  await browser.close();
}
