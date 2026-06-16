import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const OUTPUT_DIR = path.resolve("output");

const TARGET_URL =
  process.env.CALIENTE_URL ??
  "https://sports.caliente.mx/es_MX/Apuestas-Deportivas";

const headless = process.env.HEADLESS !== "false";

const WAIT_AFTER_PAGE_LOAD_MS = Number(
  process.env.CALIENTE_WAIT_AFTER_PAGE_LOAD_MS ?? "15000",
);

const WAIT_AFTER_CLICK_MS = Number(
  process.env.CALIENTE_WAIT_AFTER_CLICK_MS ?? "3000",
);

function getArgument(name) {
  const index = process.argv.indexOf(name);

  if (index === -1) {
    return null;
  }

  return process.argv[index + 1] ?? null;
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

const requestedCategory = getArgument("--category");

if (!requestedCategory) {
  console.error(
    'Usage: node src/direct/debug/caliente-category-tabs-discovery.mjs --category "MUNDIAL 2026"',
  );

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

async function findCategoryIndex(categoryName) {
  const normalizedRequestedCategory = normalizeText(categoryName);

  return page.evaluate(
    ({ normalizedRequestedCategory }) => {
      function normalizeTextInBrowser(value) {
        return value
          .normalize("NFD")
          .replace(/\p{Diacritic}/gu, "")
          .replace(/\s+/g, " ")
          .trim()
          .toUpperCase();
      }

      function cleanText(value) {
        return value?.replace(/\s+/g, " ").trim() ?? "";
      }

      const sections = [...document.querySelectorAll(".fragment.expander")];

      return sections.findIndex((section) => {
        const header =
          section.querySelector(":scope > h4.expander-button") ??
          section.querySelector(":scope > .expander-button");

        const title =
          cleanText(header?.querySelector(".title-wrapper")?.textContent) ||
          cleanText(header?.textContent);

        return (
          title && normalizeTextInBrowser(title) === normalizedRequestedCategory
        );
      });
    },
    {
      normalizedRequestedCategory,
    },
  );
}

async function expandCategory(categoryIndex) {
  return page.evaluate(
    ({ categoryIndex }) => {
      const sections = [...document.querySelectorAll(".fragment.expander")];

      const section = sections[categoryIndex];

      if (!section) {
        throw new Error(`Category not found: ${categoryIndex}`);
      }

      if (!section.classList.contains("expander-collapsed")) {
        return false;
      }

      const header =
        section.querySelector(":scope > h4.expander-button") ??
        section.querySelector(":scope > .expander-button");

      header?.click();

      return true;
    },
    { categoryIndex },
  );
}

async function exportCategoryState({ categoryIndex, categorySlug, stateName }) {
  const result = await page.evaluate(
    ({ categoryIndex }) => {
      const sections = [...document.querySelectorAll(".fragment.expander")];

      const section = sections[categoryIndex];

      if (!section) {
        throw new Error(`Category not found: ${categoryIndex}`);
      }

      const activeTabButton = section.querySelector(
        "button.standings-tab.active",
      );

      const activeTabId = activeTabButton?.getAttribute("data-tab-id") ?? null;

      const activeTabContent =
        (activeTabId
          ? section.querySelector(
              `.standings-tab-content[data-tab-id="${activeTabId}"]`,
            )
          : null) ??
        section.querySelector(".standings-tab-content:not(.hidden)") ??
        section;

      const buttons = [...activeTabContent.querySelectorAll("button")].map(
        (button) => ({
          text: button.textContent?.replace(/\s+/g, " ").trim() ?? "",
          title: button.getAttribute("title"),
          className: button.className,
          name: button.getAttribute("name"),
          value: button.getAttribute("value"),
          outerHTML: button.outerHTML,
        }),
      );

      const links = [...activeTabContent.querySelectorAll("a")].map((link) => ({
        text: link.textContent?.replace(/\s+/g, " ").trim() ?? "",
        href: link.getAttribute("href"),
        className: link.className,
        outerHTML: link.outerHTML,
      }));

      const rows = [...activeTabContent.querySelectorAll("tr")].map((row) => ({
        text: row.textContent?.replace(/\s+/g, " ").trim() ?? "",
        className: row.className,
        outerHTML: row.outerHTML,
      }));

      return {
        activeTabId,
        html: activeTabContent.outerHTML,
        text: activeTabContent.textContent?.replace(/\s+/g, " ").trim() ?? "",
        buttons,
        links,
        rows,
      };
    },
    { categoryIndex },
  );

  const prefix = `caliente-category-${categorySlug}-debug-${stateName}`;

  await writeFile(path.join(OUTPUT_DIR, `${prefix}.html`), result.html, "utf8");

  await writeFile(path.join(OUTPUT_DIR, `${prefix}.txt`), result.text, "utf8");

  await writeFile(
    path.join(OUTPUT_DIR, `${prefix}.json`),
    JSON.stringify(
      {
        activeTabId: result.activeTabId,
        buttons: result.buttons,
        links: result.links,
        rows: result.rows,
      },
      null,
      2,
    ),
    "utf8",
  );

  await page.screenshot({
    path: path.join(OUTPUT_DIR, `${prefix}.png`),
    fullPage: true,
  });

  console.log(`Saved ${prefix}.*`);
}

async function clickTab(categoryIndex, tabName) {
  const tabIds = {
    Grupos: "tab_groups",
    Campeón: "tab_t0",
  };

  const tabId = tabIds[tabName];

  if (!tabId) {
    throw new Error(`Unsupported tab: ${tabName}`);
  }

  const sections = page.locator(".fragment.expander");

  const section = sections.nth(categoryIndex);

  const button = section.locator(
    `button.standings-tab[data-tab-id="${tabId}"]`,
  );

  if ((await button.count()) === 0) {
    return {
      clicked: false,
      reason: `Tab button not found: ${tabId}`,
    };
  }

  await button.click();

  await page.waitForFunction(
    ({ categoryIndex, tabId }) => {
      const sections = [...document.querySelectorAll(".fragment.expander")];

      const section = sections[categoryIndex];

      const activeTab = section?.querySelector("button.standings-tab.active");

      const activeTabContent = section?.querySelector(
        `.standings-tab-content[data-tab-id="${tabId}"]`,
      );

      return (
        activeTab?.getAttribute("data-tab-id") === tabId &&
        activeTabContent &&
        !activeTabContent.classList.contains("hidden")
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

  await page.waitForTimeout(WAIT_AFTER_CLICK_MS);

  return {
    clicked: true,
    reason: `Clicked and activated tab: ${tabId}`,
  };
}

try {
  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });

  await page.waitForTimeout(WAIT_AFTER_PAGE_LOAD_MS);

  const categoryIndex = await findCategoryIndex(requestedCategory);

  if (categoryIndex === -1) {
    throw new Error(`Category not found: ${requestedCategory}`);
  }

  const categorySlug = slugify(requestedCategory);

  console.log(`Category found: ${requestedCategory}`);

  const expanded = await expandCategory(categoryIndex);

  console.log(
    expanded ? "Category expanded." : "Category was already expanded.",
  );

  await page.waitForTimeout(WAIT_AFTER_CLICK_MS);

  await exportCategoryState({
    categoryIndex,
    categorySlug,
    stateName: "initial",
  });

  for (const tabName of ["Grupos", "Campeón"]) {
    const result = await clickTab(categoryIndex, tabName);

    console.log(result.reason);

    await exportCategoryState({
      categoryIndex,
      categorySlug,
      stateName: slugify(tabName),
    });
  }
} finally {
  await browser.close();
}
