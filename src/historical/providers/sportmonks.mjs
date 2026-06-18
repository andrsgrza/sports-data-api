import { saveJson } from "../../common.mjs";
import { summarizeHistoricalCoverage } from "../coverage.mjs";
import {
  normalizeSportmonksFixtures,
  summarizeSportmonksLeague,
} from "../normalize/sportmonks.mjs";
import { HISTORICAL_SOURCES } from "../schema.mjs";

const API_BASE_URL = "https://api.sportmonks.com/v3/football";
const LIGA_MX_SEARCH = "Liga MX";

function requireApiToken() {
  const apiToken = process.env.SPORTMONKS_API_TOKEN;

  if (!apiToken) {
    throw new Error(
      "Missing SPORTMONKS_API_TOKEN. Add it to .env before running Sportmonks historical commands.",
    );
  }

  return apiToken;
}

async function fetchSportmonks(pathname, searchParams = {}) {
  const url = new URL(`${API_BASE_URL}${pathname}`);

  url.searchParams.set("api_token", requireApiToken());

  for (const [key, value] of Object.entries(searchParams)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, value);
    }
  }

  const response = await fetch(url, {
    headers: {
      accept: "application/json",
    },
  });

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Sportmonks returned HTTP ${response.status}: ${text}`);
  }

  return JSON.parse(text);
}

function outputBase(league) {
  return `output/historical/${HISTORICAL_SOURCES.SPORTMONKS}/${league}`;
}

function providerOutputBase() {
  return `output/historical/${HISTORICAL_SOURCES.SPORTMONKS}`;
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
  const leagues = Array.isArray(raw.data) ? raw.data : raw.data ? [raw.data] : [];

  return leagues.map((item) => ({
    provider: HISTORICAL_SOURCES.SPORTMONKS,
    leagueId: item.id ?? null,
    name: item.name ?? item.attributes?.name ?? null,
    type: item.type ?? item.attributes?.type ?? null,
    country:
      item.country?.name ??
      item.attributes?.country?.name ??
      item.attributes?.country ??
      null,
    countryId:
      item.country_id ??
      item.attributes?.country_id ??
      item.relationships?.country?.data?.id ??
      null,
    seasons: item.seasons ?? item.attributes?.seasons ?? [],
  }));
}

export async function listSportmonksLeagues({ country = null } = {}) {
  const pages = [];
  let page = 1;
  let hasMore = true;

  while (hasMore && page <= 25) {
    const rawPage = await fetchSportmonks("/leagues", {
      include: "country",
      page,
    });

    pages.push(rawPage);

    hasMore = Boolean(rawPage.pagination?.has_more);
    page += 1;
  }

  const raw = {
    data: pages.flatMap((rawPage) => rawPage.data ?? []),
    pages,
  };
  const normalized = normalizeLeagueRows(raw).filter((league) => {
    if (!country) {
      return true;
    }

    return String(league.country ?? "")
      .toLowerCase()
      .includes(String(country).toLowerCase());
  });
  const base = providerOutputBase();
  const suffix = country
    ? `country-${country.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
    : "all";

  await saveJson(`${base}/leagues-${suffix}-raw.json`, raw);
  await saveJson(`${base}/leagues-${suffix}-normalized.json`, {
    generatedAt: new Date().toISOString(),
    provider: HISTORICAL_SOURCES.SPORTMONKS,
    country,
    pagesFetched: pages.length,
    leagueCount: normalized.length,
    leagues: normalized,
  });

  return {
    raw,
    normalized,
  };
}

export async function probeSportmonks({ league }) {
  const raw = await fetchSportmonks(`/leagues/search/${encodeURIComponent(LIGA_MX_SEARCH)}`);
  const summary = summarizeSportmonksLeague(raw);
  const base = outputBase(league);

  await saveJson(`${base}/leagues-raw.json`, raw);
  await saveJson(`${base}/seasons-summary.json`, summary);

  return {
    raw,
    summary,
  };
}

export async function fetchSportmonksFixtures({
  league,
  season,
  includeStatistics = false,
  limit = null,
}) {
  const probe = await probeSportmonks({ league });
  const leagueId = getPrimaryLeagueId(probe.summary);

  if (!leagueId) {
    throw new Error("Could not identify Liga MX league id from Sportmonks.");
  }

  const include = includeStatistics
    ? "participants;league;season;venue;statistics.type"
    : "participants;league;season;venue";
  const fixturesRaw = await fetchSportmonks(`/fixtures`, {
    "filters": `fixtureLeagues:${leagueId};fixtureSeasons:${season}`,
    include,
  });

  if (limit && Array.isArray(fixturesRaw.data)) {
    fixturesRaw.data = fixturesRaw.data.slice(0, Number(limit));
  }

  const canonicalMatches = normalizeSportmonksFixtures({
    rawFixtures: fixturesRaw,
    retrievedAt: new Date().toISOString(),
  });
  const base = seasonOutputBase({ league, season });
  const coverageSummary = summarizeHistoricalCoverage({
    provider: HISTORICAL_SOURCES.SPORTMONKS,
    league,
    season,
    leagueId,
    matches: canonicalMatches,
    rawFixtureCount: fixturesRaw.data?.length ?? canonicalMatches.length,
    statisticsRequestCount: includeStatistics ? 1 : 0,
    knownLimitations: includeStatistics
      ? ["Sportmonks statistics include shape must be confirmed with live API response"]
      : ["statistics not requested; run with --include statistics to sample coverage"],
  });

  await saveJson(`${base}/fixtures-raw.json`, fixturesRaw);
  await saveJson(`${base}/matches-canonical.json`, canonicalMatches);
  await saveJson(`${base}/coverage-summary.json`, coverageSummary);

  return {
    fixturesRaw,
    canonicalMatches,
    coverageSummary,
  };
}
