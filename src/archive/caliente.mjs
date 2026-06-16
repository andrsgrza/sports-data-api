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

const capturedRequests = [];
const capturedResponses = [];

function isRelevantUrl(url) {
  return (
    url.includes("sports.caliente.mx/web_nr") ||
    url.includes("sports.caliente.mx/update_server")
  );
}

page.on("request", (request) => {
  const url = request.url();

  if (!isRelevantUrl(url)) {
    return;
  }

  capturedRequests.push({
    capturedAt: new Date().toISOString(),
    url,
    method: request.method(),
    resourceType: request.resourceType(),
    postData: request.postData(),
    headers: request.headers(),
  });
});

page.on("response", async (response) => {
  const url = response.url();

  if (!isRelevantUrl(url)) {
    return;
  }

  let body = null;
  let bodyError = null;

  try {
    body = await response.text();
  } catch (error) {
    bodyError = error instanceof Error ? error.message : String(error);
  }

  capturedResponses.push({
    capturedAt: new Date().toISOString(),
    url,
    status: response.status(),
    contentType: response.headers()["content-type"] ?? null,
    headers: response.headers(),
    body,
    bodyError,
  });
});

try {
  await page.goto(TARGET_URL, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });

  // Give Cloudflare and the sportsbook frontend enough time to finish loading.
  await page.waitForTimeout(15_000);

  const html = await page.content();
  const bodyText = await page.locator("body").innerText();

  await writeFile(
    path.join(OUTPUT_DIR, "caliente-rendered.html"),
    html,
    "utf8",
  );

  await writeFile(
    path.join(OUTPUT_DIR, "caliente-rendered.txt"),
    bodyText,
    "utf8",
  );

  await page.screenshot({
    path: path.join(OUTPUT_DIR, "caliente-rendered.png"),
    fullPage: true,
  });

  await writeFile(
    path.join(OUTPUT_DIR, "caliente-discovery.json"),
    JSON.stringify(
      {
        capturedAt: new Date().toISOString(),
        sourcePage: TARGET_URL,
        requestCount: capturedRequests.length,
        responseCount: capturedResponses.length,
        requests: capturedRequests,
        responses: capturedResponses,
      },
      null,
      2,
    ),
    "utf8",
  );

  console.log(`Saved ${path.join(OUTPUT_DIR, "caliente-discovery.json")}`);

  console.log(`Relevant requests: ${capturedRequests.length}`);
  console.log(`Relevant responses: ${capturedResponses.length}`);
} finally {
  await browser.close();
}
