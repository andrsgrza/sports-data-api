import { readFile } from "node:fs/promises";
import path from "node:path";

import { saveJson } from "../common.mjs";
import { compareCanonicalOdds } from "../odds/compare.mjs";

const DEFAULT_DIRECT_PATH = "output/caliente-category-mlb-canonical.json";

const DEFAULT_EXTERNAL_PATH = "output/the-odds-api-baseball_mlb-canonical.json";

const DEFAULT_OUTPUT_PATH = "output/comparison-canonical-mlb.json";

const DEFAULT_MAX_TIME_DIFFERENCE_MINUTES = 15;

function getArgument(name) {
  const index = process.argv.indexOf(name);

  if (index === -1) {
    return null;
  }

  return process.argv[index + 1] ?? null;
}

async function readJson(filePath) {
  const absolutePath = path.resolve(filePath);
  const text = await readFile(absolutePath, "utf8");

  return JSON.parse(text);
}

const directPath = getArgument("--direct") ?? DEFAULT_DIRECT_PATH;

const externalPath = getArgument("--external") ?? DEFAULT_EXTERNAL_PATH;

const outputPath = getArgument("--output") ?? DEFAULT_OUTPUT_PATH;

const maxTimeDifferenceMinutes = Number(
  getArgument("--max-time-difference-minutes") ??
    DEFAULT_MAX_TIME_DIFFERENCE_MINUTES,
);

if (
  !Number.isFinite(maxTimeDifferenceMinutes) ||
  maxTimeDifferenceMinutes < 0
) {
  throw new Error("--max-time-difference-minutes must be a positive number.");
}

const directRows = await readJson(directPath);
const externalRows = await readJson(externalPath);

const result = compareCanonicalOdds({
  directRows,
  externalRows,
  maxTimeDifferenceMinutes,
});

await saveJson(outputPath, {
  generatedAt: new Date().toISOString(),
  sourceFiles: {
    direct: directPath,
    external: externalPath,
  },
  matchingConfiguration: {
    maxTimeDifferenceMinutes,
    strategy: "canonical unordered team names + closest commence time",
  },
  summary: {
    calienteMoneylineRows: result.summary.directRows,
    oddsApiH2hRows: result.summary.externalRows,
    calienteEvents: result.summary.directEvents,
    oddsApiEvents: result.summary.externalEvents,
    matchedEvents: result.summary.matchedEvents,
    unmatchedEvents: result.summary.unmatchedEvents,
    calienteBestPriceSelections: result.summary.calienteBestPriceSelections,
  },
  opportunities: result.opportunities,
  unmatchedEvents: result.unmatchedEvents,
  comparisons: result.comparisons,
});

console.log("");
console.log(`Saved ${outputPath}`);
console.log(`Caliente MLB events: ${result.summary.directEvents}`);
console.log(`External MLB events: ${result.summary.externalEvents}`);
console.log(`Matched events: ${result.summary.matchedEvents}`);
console.log(`Unmatched Caliente events: ${result.summary.unmatchedEvents}`);
console.log(
  `Selections where Caliente has the best or tied price: ${result.summary.calienteBestPriceSelections}`,
);
console.log(
  `Maximum accepted time difference: ${maxTimeDifferenceMinutes} minutes`,
);
