import { nowIso, saveJson } from "../common.mjs";
import { normalizeTheOddsApiRowsToCanonical } from "../odds/normalize/the-odds-api.mjs";

const API_BASE_URL = "https://api.the-odds-api.com/v4";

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

function printUsage() {
  console.log(`
Usage:

  List active sports:

    yarn odds-api --list-sports

  List all supported sports, including inactive sports:

    yarn odds-api --list-sports --include-inactive

  Fetch odds for one sport:

    yarn odds-api --sport baseball_mlb

  Override regions and markets:

    yarn odds-api \\
      --sport baseball_mlb \\
      --regions us \\
      --markets h2h,spreads,totals

Configuration precedence:

  CLI argument
    ↓
  environment variable
    ↓
  default value
`);
}

function quotaHeaders(response) {
  return {
    requestsRemaining: response.headers.get("x-requests-remaining"),
    requestsUsed: response.headers.get("x-requests-used"),
    requestsLast: response.headers.get("x-requests-last"),
  };
}

async function fetchJson(url) {
  const response = await fetch(url, {
    headers: {
      accept: "application/json",
    },
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`The Odds API returned HTTP ${response.status}: ${text}`);
  }

  return {
    data: JSON.parse(text),
    quota: quotaHeaders(response),
  };
}

function buildSportsUrl({ apiKey, includeInactive }) {
  const url = new URL(`${API_BASE_URL}/sports/`);

  url.searchParams.set("apiKey", apiKey);

  if (includeInactive) {
    url.searchParams.set("all", "true");
  }

  return url;
}

function buildOddsUrl({ apiKey, sportKey, regions, markets }) {
  const url = new URL(`${API_BASE_URL}/sports/${sportKey}/odds/`);

  url.searchParams.set("apiKey", apiKey);
  url.searchParams.set("regions", regions);
  url.searchParams.set("markets", markets);
  url.searchParams.set("oddsFormat", "decimal");
  url.searchParams.set("dateFormat", "iso");

  return url;
}

function normalizeEvents({ rawEvents, capturedAt }) {
  return rawEvents.flatMap((event) =>
    (event.bookmakers ?? []).flatMap((bookmaker) =>
      (bookmaker.markets ?? []).flatMap((market) =>
        (market.outcomes ?? []).map((outcome) => ({
          source: "the-odds-api",
          capturedAt,
          sportKey: event.sport_key,
          eventId: event.id,
          commenceTime: event.commence_time,
          homeTeam: event.home_team,
          awayTeam: event.away_team,
          bookmakerKey: bookmaker.key,
          bookmaker: bookmaker.title,
          bookmakerLastUpdate: bookmaker.last_update,
          market: market.key,
          selection: outcome.name,
          point: outcome.point ?? null,
          decimalOdds: outcome.price,
        })),
      ),
    ),
  );
}

async function listSports({ apiKey, includeInactive }) {
  const capturedAt = nowIso();

  const sportsUrl = buildSportsUrl({
    apiKey,
    includeInactive,
  });

  const sportsResponse = await fetchJson(sportsUrl);

  const sports = sportsResponse.data;

  if (!Array.isArray(sports)) {
    throw new Error(
      "Unexpected The Odds API response: expected an array of sports.",
    );
  }

  const sortedSports = [...sports].sort((a, b) =>
    `${a.group}:${a.title}`.localeCompare(`${b.group}:${b.title}`),
  );

  const outputPath = includeInactive
    ? "output/the-odds-api-sports-all.json"
    : "output/the-odds-api-sports-active.json";

  await saveJson(outputPath, {
    capturedAt,
    includeInactive,
    sportCount: sortedSports.length,
    sports: sortedSports,
    quota: sportsResponse.quota,
  });

  console.log("");
  console.log(
    includeInactive
      ? "Supported sports, including inactive sports:"
      : "Active sports:",
  );
  console.log("");

  for (const sport of sortedSports) {
    console.log(
      [
        sport.key,
        `group=${sport.group}`,
        `title=${sport.title}`,
        `active=${sport.active}`,
        `outrights=${sport.has_outrights}`,
      ].join(" | "),
    );
  }

  console.log("");
  console.log(`Saved ${outputPath}`);
  console.log(`Sports returned: ${sortedSports.length}`);
  console.log(
    `Quota remaining: ${
      sportsResponse.quota.requestsRemaining ?? "(header unavailable)"
    }`,
  );
}

async function fetchOdds({ apiKey, sportKey, regions, markets }) {
  const capturedAt = nowIso();

  const sportsUrl = buildSportsUrl({
    apiKey,
    includeInactive: true,
  });

  const sportsResponse = await fetchJson(sportsUrl);

  const sport =
    sportsResponse.data.find((item) => item.key === sportKey) ?? null;

  const outputPrefix = `output/the-odds-api-${sportKey}`;

  await saveJson(`${outputPrefix}-sport-check.json`, {
    capturedAt,
    requestedSportKey: sportKey,
    found: Boolean(sport),
    sport,
    quota: sportsResponse.quota,
  });

  if (!sport) {
    throw new Error(
      [
        `Sport key "${sportKey}" was not returned by GET /v4/sports/?all=true.`,
        "",
        "Run this command to inspect valid values:",
        "",
        "  yarn odds-api --list-sports --include-inactive",
      ].join("\n"),
    );
  }

  const oddsUrl = buildOddsUrl({
    apiKey,
    sportKey,
    regions,
    markets,
  });

  const oddsResponse = await fetchJson(oddsUrl);

  const rawEvents = oddsResponse.data;

  if (!Array.isArray(rawEvents)) {
    throw new Error(
      "Unexpected The Odds API response: expected an array of events.",
    );
  }

  const normalized = normalizeEvents({
    rawEvents,
    capturedAt,
  });

  const canonical = normalizeTheOddsApiRowsToCanonical(normalized);

  const bookmakers = [
    ...new Set(normalized.map((item) => item.bookmaker)),
  ].sort();

  await saveJson(`${outputPrefix}-raw.json`, rawEvents);

  await saveJson(`${outputPrefix}-normalized.json`, normalized);

  await saveJson(`${outputPrefix}-canonical.json`, canonical);

  await saveJson(`${outputPrefix}-bookmakers.json`, {
    capturedAt,
    sport,
    regions,
    markets,
    eventCount: rawEvents.length,
    normalizedRowCount: normalized.length,
    bookmakerCount: bookmakers.length,
    bookmakers,
    quota: oddsResponse.quota,
  });

  console.log("");
  console.log(`Sport: ${sport.title} (${sport.key})`);
  console.log(`Active according to /sports?all=true: ${sport.active}`);
  console.log(`Has outrights according to provider: ${sport.has_outrights}`);
  console.log(`Regions: ${regions}`);
  console.log(`Markets: ${markets}`);
  console.log(`Events returned by /odds: ${rawEvents.length}`);
  console.log(`Normalized rows: ${normalized.length}`);
  console.log(`Bookmakers: ${bookmakers.join(", ") || "(none returned)"}`);
  console.log(
    `Quota remaining: ${
      oddsResponse.quota.requestsRemaining ?? "(header unavailable)"
    }`,
  );
  console.log("");
  console.log(`Saved ${outputPrefix}-sport-check.json`);
  console.log(`Saved ${outputPrefix}-raw.json`);
  console.log(`Saved ${outputPrefix}-normalized.json`);
  console.log(`Saved ${outputPrefix}-canonical.json`);
  console.log(`Saved ${outputPrefix}-bookmakers.json`);

  if (!rawEvents.length) {
    console.warn("");
    console.warn(
      "The API call succeeded but returned zero upcoming events for the selected regions and markets.",
    );
  }
}

const apiKey = process.env.THE_ODDS_API_KEY;

if (!apiKey) {
  console.error(
    [
      "Missing THE_ODDS_API_KEY.",
      "",
      "Add it to .env or export the variable before running the script.",
    ].join("\n"),
  );

  process.exit(1);
}

const shouldShowHelp = hasArgument("--help") || hasArgument("-h");

const shouldListSports = hasArgument("--list-sports");

const includeInactive = hasArgument("--include-inactive");

if (shouldShowHelp) {
  printUsage();
  process.exit(0);
}

if (shouldListSports) {
  await listSports({
    apiKey,
    includeInactive,
  });

  process.exit(0);
}

const sportKey =
  getArgument("--sport") ?? process.env.THE_ODDS_API_SPORT ?? "baseball_mlb";

const regions =
  getArgument("--regions") ?? process.env.THE_ODDS_API_REGIONS ?? "us";

const markets =
  getArgument("--markets") ?? process.env.THE_ODDS_API_MARKETS ?? "h2h";

await fetchOdds({
  apiKey,
  sportKey,
  regions,
  markets,
});
