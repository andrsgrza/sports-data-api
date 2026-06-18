import { readFile } from "node:fs/promises";
import path from "node:path";

import { saveJson } from "../common.mjs";
import { createProviderComparison } from "./coverage.mjs";
import {
  fetchApiFootballFixtures,
  listApiFootballLeagues,
  probeApiFootball,
} from "./providers/api-football.mjs";
import {
  fetchSportmonksFixtures,
  listSportmonksLeagues,
  probeSportmonks,
} from "./providers/sportmonks.mjs";
import { LEAGUES } from "./schema.mjs";

const PROVIDERS = {
  "api-football": {
    listLeagues: listApiFootballLeagues,
    probe: probeApiFootball,
    fetchFixtures: fetchApiFootballFixtures,
  },
  sportmonks: {
    listLeagues: listSportmonksLeagues,
    probe: probeSportmonks,
    fetchFixtures: fetchSportmonksFixtures,
  },
};

function printUsage() {
  console.log(`
Usage:

  Inspect commands:

    yarn historical help

  Probe provider league and season coverage:

    yarn historical leagues --source api-football --country Mexico
    yarn historical leagues --source sportmonks --country Mexico
    yarn historical probe --source api-football --league liga_mx
    yarn historical probe --source sportmonks --league liga_mx

  Fetch fixtures and canonical historical matches:

    yarn historical fetch --source api-football --league liga_mx --season 2024 --include fixtures --limit 10
    yarn historical fetch --source sportmonks --league liga_mx --season 2024 --include fixtures --limit 10

  Sample team statistics:

    yarn historical fetch --source api-football --league liga_mx --season 2024 --include statistics --limit 5
    yarn historical fetch --source sportmonks --league liga_mx --season 2024 --include statistics --limit 5

  Compare saved coverage summaries:

    yarn historical coverage --league liga_mx --seasons 2024

Supported sources:

  api-football
  sportmonks

Supported leagues:

  liga_mx
`);
}

function parseArgs(argv) {
  const result = {
    positional: [],
    options: {},
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (!arg.startsWith("--")) {
      result.positional.push(arg);
      continue;
    }

    const [rawName, inlineValue] = arg.slice(2).split("=", 2);

    if (inlineValue !== undefined) {
      result.options[rawName] = inlineValue;
      continue;
    }

    const next = argv[index + 1];

    if (!next || next.startsWith("--")) {
      result.options[rawName] = true;
      continue;
    }

    result.options[rawName] = next;
    index += 1;
  }

  return result;
}

function requiredOption(options, name) {
  const value = options[name];

  if (!value || value === true) {
    throw new Error(`Missing required option: --${name}`);
  }

  return value;
}

function getProvider(source) {
  const provider = PROVIDERS[source];

  if (!provider) {
    throw new Error(
      `Unsupported source "${source}". Supported sources: ${Object.keys(PROVIDERS).join(", ")}`,
    );
  }

  return provider;
}

function getLeague(league) {
  const leagueConfig = LEAGUES[league];

  if (!leagueConfig) {
    throw new Error(
      `Unsupported league "${league}". Supported leagues: ${Object.keys(LEAGUES).join(", ")}`,
    );
  }

  return leagueConfig;
}

function parseInclude(value) {
  return String(value ?? "fixtures")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseSeasons(value) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function runProbe(options) {
  const source = requiredOption(options, "source");
  const league = requiredOption(options, "league");
  const provider = getProvider(source);

  getLeague(league);

  const result = await provider.probe({
    league,
  });

  console.log("");
  console.log(`Provider: ${source}`);
  console.log(`League candidates: ${result.summary.leagueCount}`);
  console.log("");
}

async function runLeagues(options) {
  const source = requiredOption(options, "source");
  const provider = getProvider(source);
  const country = options.country && options.country !== true ? options.country : null;
  const result = await provider.listLeagues({
    country,
  });

  console.log("");
  console.log(`Provider: ${source}`);
  console.log(`Country filter: ${country ?? "(none)"}`);
  console.log(`Leagues listed: ${result.normalized.length}`);
  console.log("");
}

async function runFetch(options) {
  const source = requiredOption(options, "source");
  const league = requiredOption(options, "league");
  const season = requiredOption(options, "season");
  const provider = getProvider(source);
  const include = parseInclude(options.include);
  const limit = options.limit ? Number(options.limit) : null;

  getLeague(league);

  const includeStatistics = include.includes("statistics");

  const result = await provider.fetchFixtures({
    league,
    season,
    includeStatistics,
    limit,
  });

  console.log("");
  console.log(`Provider: ${source}`);
  console.log(`Canonical matches: ${result.canonicalMatches.length}`);
  console.log(
    `Matches with team statistics: ${result.coverageSummary.matchesWithTeamStatisticsCount}`,
  );
  console.log("");
}

async function readJsonIfExists(filePath) {
  try {
    const text = await readFile(path.resolve(filePath), "utf8");

    return JSON.parse(text);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

async function runCoverage(options) {
  const league = requiredOption(options, "league");
  const seasons = parseSeasons(requiredOption(options, "seasons"));

  getLeague(league);

  const summaries = [];

  for (const source of Object.keys(PROVIDERS)) {
    for (const season of seasons) {
      const summaryPath = `output/historical/${source}/${league}/${season}/coverage-summary.json`;
      const summary = await readJsonIfExists(summaryPath);

      if (summary) {
        summaries.push(summary);
      }
    }
  }

  const comparison = createProviderComparison(summaries);
  const outputPath = `output/historical/coverage-comparison-${league}.json`;

  await saveJson(outputPath, comparison);

  console.log("");
  console.log(`Saved ${outputPath}`);
  console.log(`Coverage summaries compared: ${summaries.length}`);
  console.log("");
}

function runBackfill() {
  throw new Error(
    "Backfill is intentionally not implemented yet. Run probe/fetch/coverage first to choose a provider.",
  );
}

async function main() {
  const { positional, options } = parseArgs(process.argv.slice(2));
  const command = positional[0] ?? "help";

  if (command === "help" || options.help || options.h) {
    printUsage();
    return;
  }

  if (command === "probe") {
    await runProbe(options);
    return;
  }

  if (command === "leagues") {
    await runLeagues(options);
    return;
  }

  if (command === "fetch") {
    await runFetch(options);
    return;
  }

  if (command === "coverage") {
    await runCoverage(options);
    return;
  }

  if (command === "backfill") {
    runBackfill();
    return;
  }

  throw new Error(`Unknown command "${command}". Run "yarn historical help".`);
}

try {
  await main();
} catch (error) {
  console.error("");
  console.error(error instanceof Error ? error.message : String(error));
  console.error("");
  printUsage();
  process.exit(1);
}
