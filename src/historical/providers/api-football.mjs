import { saveJson } from "../../common.mjs";
import { summarizeHistoricalCoverage } from "../coverage.mjs";
import {
  normalizeApiFootballFixtures,
  summarizeApiFootballLeague,
} from "../normalize/api-football.mjs";
import { HISTORICAL_SOURCES } from "../schema.mjs";

const API_BASE_URL = "https://v3.football.api-sports.io";
const LIGA_MX_SEARCH = "liga mx";

function requireApiKey() {
  const apiKey = process.env.API_FOOTBALL_KEY;

  if (!apiKey) {
    throw new Error(
      "Missing API_FOOTBALL_KEY. Add it to .env before running API-Football historical commands.",
    );
  }

  return apiKey;
}

async function fetchApiFootball(pathname, searchParams = {}) {
  const url = new URL(`${API_BASE_URL}${pathname}`);

  for (const [key, value] of Object.entries(searchParams)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  }

  const response = await fetch(url, {
    headers: {
      "x-apisports-key": requireApiKey(),
      accept: "application/json",
    },
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`API-Football returned HTTP ${response.status}: ${text}`);
  }

  return JSON.parse(text);
}

function outputBase(league) {
  return `output/historical/${HISTORICAL_SOURCES.API_FOOTBALL}/${league}`;
}

function providerOutputBase() {
  return `output/historical/${HISTORICAL_SOURCES.API_FOOTBALL}`;
}

function seasonOutputBase({ league, season }) {
  return `${outputBase(league)}/${season}`;
}

function getPrimaryLeagueId(summary) {
  const ligaMx = summary.leagues.find((league) =>
    String(league.name ?? "").toLowerCase().includes("liga mx"),
  );

  return ligaMx?.leagueId ?? summary.leagues[0]?.leagueId ?? null;
}

function normalizeLeagueRows(raw) {
  return (raw.response ?? []).map((item) => ({
    provider: HISTORICAL_SOURCES.API_FOOTBALL,
    leagueId: item.league?.id ?? null,
    name: item.league?.name ?? null,
    type: item.league?.type ?? null,
    country: item.country?.name ?? item.league?.country ?? null,
    countryCode: item.country?.code ?? null,
    seasons: (item.seasons ?? []).map((season) => ({
      year: season.year,
      start: season.start,
      end: season.end,
      current: season.current,
      hasFixtures: Boolean(season.coverage?.fixtures?.events),
      hasStandings: Boolean(season.coverage?.standings),
      hasPlayers: Boolean(season.coverage?.players),
      hasTopScorers: Boolean(season.coverage?.top_scorers),
      hasPredictions: Boolean(season.coverage?.predictions),
      hasOdds: Boolean(season.coverage?.odds),
    })),
  }));
}

export async function listApiFootballLeagues({ country = null } = {}) {
  const raw = await fetchApiFootball("/leagues", {
    country,
  });
  const normalized = normalizeLeagueRows(raw);
  const base = providerOutputBase();
  const suffix = country
    ? `country-${country.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
    : "all";

  await saveJson(`${base}/leagues-${suffix}-raw.json`, raw);
  await saveJson(`${base}/leagues-${suffix}-normalized.json`, {
    generatedAt: new Date().toISOString(),
    provider: HISTORICAL_SOURCES.API_FOOTBALL,
    country,
    leagueCount: normalized.length,
    leagues: normalized,
  });

  return {
    raw,
    normalized,
  };
}

export async function probeApiFootball({ league }) {
  const raw = await fetchApiFootball("/leagues", {
    search: LIGA_MX_SEARCH,
  });
  const summary = summarizeApiFootballLeague(raw);
  const base = outputBase(league);

  await saveJson(`${base}/leagues-raw.json`, raw);
  await saveJson(`${base}/seasons-summary.json`, summary);

  return {
    raw,
    summary,
  };
}

export async function fetchApiFootballFixtures({
  league,
  season,
  includeStatistics = false,
  limit = null,
}) {
  const probe = await probeApiFootball({ league });
  const leagueId = getPrimaryLeagueId(probe.summary);

  if (!leagueId) {
    throw new Error("Could not identify Liga MX league id from API-Football.");
  }

  const fixturesRaw = await fetchApiFootball("/fixtures", {
    league: leagueId,
    season,
  });

  const fixtures = (fixturesRaw.response ?? []).slice(
    0,
    limit ? Number(limit) : undefined,
  );
  const statisticsByFixtureId = new Map();

  if (includeStatistics) {
    for (const fixtureRow of fixtures) {
      const fixtureId = fixtureRow.fixture?.id;

      if (!fixtureId) {
        continue;
      }

      const statisticsRaw = await fetchApiFootball("/fixtures/statistics", {
        fixture: fixtureId,
      });

      statisticsByFixtureId.set(String(fixtureId), statisticsRaw);
    }
  }

  const retrievedAt = new Date().toISOString();
  const canonicalMatches = normalizeApiFootballFixtures({
    fixtures,
    statisticsByFixtureId,
    retrievedAt,
  });
  const base = seasonOutputBase({ league, season });
  const statisticsRaw = Object.fromEntries(statisticsByFixtureId.entries());
  const coverageSummary = summarizeHistoricalCoverage({
    provider: HISTORICAL_SOURCES.API_FOOTBALL,
    league,
    season,
    leagueId,
    matches: canonicalMatches,
    rawFixtureCount: fixturesRaw.response?.length ?? fixtures.length,
    statisticsRequestCount: statisticsByFixtureId.size,
    knownLimitations: includeStatistics
      ? []
      : ["statistics not requested; run with --include statistics to sample coverage"],
  });

  await saveJson(`${base}/fixtures-raw.json`, fixturesRaw);

  if (includeStatistics) {
    await saveJson(`${base}/statistics-raw.json`, statisticsRaw);
  }

  await saveJson(`${base}/matches-canonical.json`, canonicalMatches);
  await saveJson(`${base}/coverage-summary.json`, coverageSummary);

  return {
    fixturesRaw,
    statisticsRaw,
    canonicalMatches,
    coverageSummary,
  };
}
