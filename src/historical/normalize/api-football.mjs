import {
  HISTORICAL_SOURCES,
  assertCanonicalMatches,
  createCanonicalMatch,
  normalizeStatName,
  parsePercentage,
} from "../schema.mjs";

function findTeamStatistics({ statisticsRows, teamId, teamName }) {
  const statsRow = statisticsRows.find(
    (row) =>
      String(row.team?.id) === String(teamId) ||
      row.team?.name?.toLowerCase() === teamName?.toLowerCase(),
  );

  if (!statsRow) {
    return {};
  }

  return Object.fromEntries(
    (statsRow.statistics ?? [])
      .map((stat) => {
        const key = normalizeStatName(stat.type);
        const value =
          typeof stat.value === "string" && stat.value.includes("%")
            ? parsePercentage(stat.value)
            : stat.value;

        return key ? [key, value] : null;
      })
      .filter(Boolean),
  );
}

export function summarizeApiFootballLeague(rawLeagueResponse) {
  const leagues = rawLeagueResponse.response ?? [];

  return {
    generatedAt: new Date().toISOString(),
    provider: HISTORICAL_SOURCES.API_FOOTBALL,
    leagueCount: leagues.length,
    leagues: leagues.map((item) => ({
      leagueId: item.league?.id ?? null,
      name: item.league?.name ?? null,
      country: item.country?.name ?? item.league?.country ?? null,
      seasons: (item.seasons ?? []).map((season) => ({
        year: season.year,
        start: season.start,
        end: season.end,
        current: season.current,
        coverage: season.coverage ?? null,
      })),
    })),
  };
}

export function normalizeApiFootballFixtures({
  fixtures,
  statisticsByFixtureId = new Map(),
  retrievedAt = new Date().toISOString(),
}) {
  const matches = fixtures.map((fixtureRow) => {
    const fixture = fixtureRow.fixture ?? {};
    const league = fixtureRow.league ?? {};
    const teams = fixtureRow.teams ?? {};
    const score = fixtureRow.score ?? {};
    const statisticsRows =
      statisticsByFixtureId.get(String(fixture.id))?.response ?? [];

    return createCanonicalMatch({
      source: HISTORICAL_SOURCES.API_FOOTBALL,
      sourceMatchId: fixture.id,
      competition: {
        sourceId: league.id,
        name: league.name,
        country: league.country,
      },
      season: {
        sourceId: league.season,
        name: league.season,
      },
      stage: {
        name: league.round,
        round: league.round,
        leg: null,
      },
      kickoff: {
        utc: fixture.date,
        local: null,
        timezone: fixture.timezone,
      },
      venue: {
        sourceId: fixture.venue?.id,
        name: fixture.venue?.name,
        city: fixture.venue?.city,
      },
      homeTeam: {
        sourceId: teams.home?.id,
        name: teams.home?.name,
      },
      awayTeam: {
        sourceId: teams.away?.id,
        name: teams.away?.name,
      },
      score: {
        halftimeHome: score.halftime?.home,
        halftimeAway: score.halftime?.away,
        fulltimeHome: score.fulltime?.home ?? fixtureRow.goals?.home,
        fulltimeAway: score.fulltime?.away ?? fixtureRow.goals?.away,
      },
      teamStatistics: {
        home: findTeamStatistics({
          statisticsRows,
          teamId: teams.home?.id,
          teamName: teams.home?.name,
        }),
        away: findTeamStatistics({
          statisticsRows,
          teamId: teams.away?.id,
          teamName: teams.away?.name,
        }),
      },
      retrievedAt,
      raw: {
        provider: HISTORICAL_SOURCES.API_FOOTBALL,
        fixtureId: fixture.id,
        status: fixture.status ?? null,
      },
    });
  });

  return assertCanonicalMatches(matches);
}
