import {
  HISTORICAL_SOURCES,
  assertCanonicalMatches,
  createCanonicalMatch,
  normalizeStatName,
} from "../schema.mjs";

function includedByType(included, type) {
  return included.filter((item) => item.type === type);
}

function findIncluded(included, type, id) {
  return included.find(
    (item) => item.type === type && String(item.id) === String(id),
  );
}

function relationshipId(entity, name) {
  const data = entity.relationships?.[name]?.data;

  if (Array.isArray(data)) {
    return data[0]?.id ?? null;
  }

  return data?.id ?? null;
}

function parseSportmonksStats({ included, fixture, side }) {
  const participantId = relationshipId(fixture, `${side}Participant`);
  const stats = includedByType(included, "fixtureStatistic").filter((stat) => {
    const statParticipantId =
      relationshipId(stat, "participant") ?? stat.attributes?.participant_id;

    return String(statParticipantId) === String(participantId);
  });

  return Object.fromEntries(
    stats
      .map((stat) => {
        const name =
          stat.attributes?.type?.name ??
          stat.attributes?.type_name ??
          stat.attributes?.name;
        const key = normalizeStatName(name);

        return key ? [key, stat.attributes?.value ?? null] : null;
      })
      .filter(Boolean),
  );
}

export function summarizeSportmonksLeague(rawLeagueResponse) {
  const leagues = rawLeagueResponse.data
    ? Array.isArray(rawLeagueResponse.data)
      ? rawLeagueResponse.data
      : [rawLeagueResponse.data]
    : [];

  return {
    generatedAt: new Date().toISOString(),
    provider: HISTORICAL_SOURCES.SPORTMONKS,
    leagueCount: leagues.length,
    leagues: leagues.map((item) => ({
      leagueId: item.id ?? null,
      name: item.name ?? item.attributes?.name ?? null,
      country: item.country?.name ?? item.attributes?.country ?? null,
      seasons: item.seasons ?? item.attributes?.seasons ?? [],
    })),
  };
}

export function normalizeSportmonksFixtures({
  rawFixtures,
  retrievedAt = new Date().toISOString(),
}) {
  const fixtures = rawFixtures.data ?? [];
  const included = rawFixtures.included ?? [];

  const matches = fixtures.map((fixture) => {
    const attributes = fixture.attributes ?? fixture;
    const league = findIncluded(included, "league", relationshipId(fixture, "league"));
    const season = findIncluded(
      included,
      "season",
      relationshipId(fixture, "season"),
    );
    const venue = findIncluded(included, "venue", relationshipId(fixture, "venue"));
    const homeTeam = findIncluded(
      included,
      "participant",
      relationshipId(fixture, "homeParticipant"),
    );
    const awayTeam = findIncluded(
      included,
      "participant",
      relationshipId(fixture, "awayParticipant"),
    );
    const scores = attributes.scores ?? {};

    return createCanonicalMatch({
      source: HISTORICAL_SOURCES.SPORTMONKS,
      sourceMatchId: fixture.id ?? attributes.id,
      competition: {
        sourceId: league?.id ?? attributes.league_id,
        name: league?.attributes?.name ?? league?.name,
        country: league?.attributes?.country ?? null,
      },
      season: {
        sourceId: season?.id ?? attributes.season_id,
        name: season?.attributes?.name ?? season?.name ?? attributes.season_id,
      },
      stage: {
        name: attributes.stage_name ?? attributes.round_name,
        round: attributes.round_name,
        leg: attributes.leg,
      },
      kickoff: {
        utc: attributes.starting_at ?? attributes.starting_at_timestamp,
        local: null,
        timezone: attributes.timezone ?? "UTC",
      },
      venue: {
        sourceId: venue?.id ?? attributes.venue_id,
        name: venue?.attributes?.name ?? venue?.name,
        city: venue?.attributes?.city_name ?? venue?.city_name,
      },
      homeTeam: {
        sourceId: homeTeam?.id ?? attributes.home_participant_id,
        name: homeTeam?.attributes?.name ?? homeTeam?.name,
      },
      awayTeam: {
        sourceId: awayTeam?.id ?? attributes.away_participant_id,
        name: awayTeam?.attributes?.name ?? awayTeam?.name,
      },
      score: {
        halftimeHome: scores.ht?.home ?? attributes.ht_score?.home,
        halftimeAway: scores.ht?.away ?? attributes.ht_score?.away,
        fulltimeHome: scores.ft?.home ?? attributes.result_info?.home_score,
        fulltimeAway: scores.ft?.away ?? attributes.result_info?.away_score,
      },
      teamStatistics: {
        home: parseSportmonksStats({ included, fixture, side: "home" }),
        away: parseSportmonksStats({ included, fixture, side: "away" }),
      },
      retrievedAt,
      raw: {
        provider: HISTORICAL_SOURCES.SPORTMONKS,
        fixtureId: fixture.id ?? attributes.id,
      },
    });
  });

  return assertCanonicalMatches(matches);
}
