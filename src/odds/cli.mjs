import { spawn } from "node:child_process";
import path from "node:path";

const SPORTS = {
  baseball_mlb: {
    calienteCategory: "MLB",
    calienteSlug: "mlb",
  },
};

const SOURCES = {
  caliente: {
    sourceType: "direct",
    supportedSports: ["baseball_mlb"],
    canonicalOutputFor({ sport }) {
      const sportConfig = getSportConfig(sport);

      return `output/caliente-category-${sportConfig.calienteSlug}-canonical.json`;
    },
    fetchArgs({ sport }) {
      const sportConfig = getSportConfig(sport);

      return [
        "--env-file=.env",
        "src/direct/caliente-category-parser.mjs",
        "--category",
        sportConfig.calienteCategory,
      ];
    },
  },
  "the-odds-api": {
    sourceType: "aggregator",
    supportedSports: ["baseball_mlb"],
    canonicalOutputFor({ sport }) {
      return `output/the-odds-api-${sport}-canonical.json`;
    },
    fetchArgs({ sport, regions, markets }) {
      return [
        "--env-file=.env",
        "src/aggregators/the-odds-api.mjs",
        "--sport",
        sport,
        "--regions",
        regions,
        "--markets",
        markets,
      ];
    },
  },
};

function printUsage() {
  console.log(`
Usage:

  Fetch odds from one source:

    yarn odds fetch --source caliente --sport baseball_mlb
    yarn odds fetch --source the-odds-api --sport baseball_mlb --regions us --markets h2h

  Compare canonical outputs:

    yarn odds compare --direct caliente --external the-odds-api --sport baseball_mlb

Supported sources:

  caliente       direct sportsbook
  the-odds-api   aggregator API

Supported sports:

  baseball_mlb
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

function getRequiredOption(options, name) {
  const value = options[name];

  if (!value || value === true) {
    throw new Error(`Missing required option: --${name}`);
  }

  return value;
}

function getSportConfig(sport) {
  const sportConfig = SPORTS[sport];

  if (!sportConfig) {
    throw new Error(
      `Unsupported sport "${sport}". Supported sports: ${Object.keys(SPORTS).join(", ")}`,
    );
  }

  return sportConfig;
}

function getSource(sourceKey) {
  const source = SOURCES[sourceKey];

  if (!source) {
    throw new Error(
      `Unsupported source "${sourceKey}". Supported sources: ${Object.keys(SOURCES).join(", ")}`,
    );
  }

  return source;
}

function assertSourceSupportsSport({ sourceKey, sport }) {
  const source = getSource(sourceKey);
  getSportConfig(sport);

  if (!source.supportedSports.includes(sport)) {
    throw new Error(`Source "${sourceKey}" does not support sport "${sport}".`);
  }

  return source;
}

function runNode(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      cwd: path.resolve("."),
      env: process.env,
      stdio: "inherit",
    });

    child.on("error", reject);

    child.on("exit", (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(
        new Error(
          signal
            ? `Command failed with signal ${signal}`
            : `Command failed with exit code ${code}`,
        ),
      );
    });
  });
}

async function runFetch(options) {
  const sourceKey = getRequiredOption(options, "source");
  const sport = getRequiredOption(options, "sport");
  const source = assertSourceSupportsSport({ sourceKey, sport });

  const regions = options.regions ?? "us";
  const markets = options.markets ?? "h2h";
  const args = source.fetchArgs({
    sport,
    regions,
    markets,
  });

  console.log("");
  console.log(`Fetching ${sport} odds from ${sourceKey}...`);
  console.log(`Canonical output: ${source.canonicalOutputFor({ sport })}`);
  console.log("");

  await runNode(args);
}

async function runCompare(options) {
  const directSourceKey = getRequiredOption(options, "direct");
  const externalSourceKey = getRequiredOption(options, "external");
  const sport = getRequiredOption(options, "sport");

  const directSource = assertSourceSupportsSport({
    sourceKey: directSourceKey,
    sport,
  });
  const externalSource = assertSourceSupportsSport({
    sourceKey: externalSourceKey,
    sport,
  });

  if (directSource.sourceType !== "direct") {
    throw new Error(`--direct must be a direct source: ${directSourceKey}`);
  }

  if (externalSource.sourceType !== "aggregator") {
    throw new Error(`--external must be an aggregator source: ${externalSourceKey}`);
  }

  const output = options.output ?? `output/comparison-canonical-${SPORTS[sport].calienteSlug}.json`;
  const args = [
    "src/comparison/compare-canonical-mlb.mjs",
    "--direct",
    directSource.canonicalOutputFor({ sport }),
    "--external",
    externalSource.canonicalOutputFor({ sport }),
    "--output",
    output,
  ];

  if (options["max-time-difference-minutes"]) {
    args.push(
      "--max-time-difference-minutes",
      String(options["max-time-difference-minutes"]),
    );
  }

  console.log("");
  console.log(`Comparing ${directSourceKey} vs ${externalSourceKey} for ${sport}...`);
  console.log(`Output: ${output}`);
  console.log("");

  await runNode(args);
}

async function main() {
  const { positional, options } = parseArgs(process.argv.slice(2));
  const command = positional[0] ?? "help";

  if (command === "help" || options.help || options.h) {
    printUsage();
    return;
  }

  if (command === "fetch") {
    await runFetch(options);
    return;
  }

  if (command === "compare") {
    await runCompare(options);
    return;
  }

  throw new Error(`Unknown command "${command}". Run "yarn odds help".`);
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
