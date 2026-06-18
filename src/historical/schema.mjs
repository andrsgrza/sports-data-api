export const HISTORICAL_SOURCES = {
  API_FOOTBALL: "api-football",
  SPORTMONKS: "sportmonks",
};

export const LEAGUES = {
  liga_mx: {
    key: "liga_mx",
    name: "Liga MX",
    country: "Mexico",
    timezone: "America/Mexico_City",
  },
};

export function nowIso() {
  return new Date().toISOString();
}

export function asStringOrNull(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  return String(value);
}

export function asNumberOrNull(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

export function normalizeStatName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/\s+([a-z])/g, (_, letter) => letter.toUpperCase());
}

export function parsePercentage(value) {
  if (typeof value === "string" && value.trim().endsWith("%")) {
    return asNumberOrNull(value.replace("%", ""));
  }

  return asNumberOrNull(value);
}

export function createCanonicalMatch({
  source,
  sourceMatchId,
  competition,
  season,
  stage,
  kickoff,
  venue,
  homeTeam,
  awayTeam,
  score,
  teamStatistics = {
    home: {},
    away: {},
  },
  retrievedAt = nowIso(),
  raw = {},
}) {
  return {
    source,
    sourceMatchId: asStringOrNull(sourceMatchId),
    competition: {
      sourceId: asStringOrNull(competition?.sourceId),
      name: asStringOrNull(competition?.name),
      country: asStringOrNull(competition?.country),
    },
    season: {
      sourceId: asStringOrNull(season?.sourceId),
      name: asStringOrNull(season?.name),
    },
    stage: {
      name: asStringOrNull(stage?.name),
      round: asStringOrNull(stage?.round),
      leg: asStringOrNull(stage?.leg),
    },
    kickoff: {
      utc: asStringOrNull(kickoff?.utc),
      local: asStringOrNull(kickoff?.local),
      timezone: asStringOrNull(kickoff?.timezone),
    },
    venue: {
      sourceId: asStringOrNull(venue?.sourceId),
      name: asStringOrNull(venue?.name),
      city: asStringOrNull(venue?.city),
    },
    homeTeam: {
      sourceId: asStringOrNull(homeTeam?.sourceId),
      name: asStringOrNull(homeTeam?.name),
    },
    awayTeam: {
      sourceId: asStringOrNull(awayTeam?.sourceId),
      name: asStringOrNull(awayTeam?.name),
    },
    score: {
      halftimeHome: asNumberOrNull(score?.halftimeHome),
      halftimeAway: asNumberOrNull(score?.halftimeAway),
      fulltimeHome: asNumberOrNull(score?.fulltimeHome),
      fulltimeAway: asNumberOrNull(score?.fulltimeAway),
    },
    teamStatistics,
    retrievedAt,
    raw,
  };
}

export function validateCanonicalMatch(match) {
  const errors = [];

  for (const field of ["source", "sourceMatchId"]) {
    if (!match[field]) {
      errors.push(`Missing ${field}`);
    }
  }

  if (!match.competition?.name) {
    errors.push("Missing competition.name");
  }

  if (!match.homeTeam?.name) {
    errors.push("Missing homeTeam.name");
  }

  if (!match.awayTeam?.name) {
    errors.push("Missing awayTeam.name");
  }

  if (!match.kickoff?.utc) {
    errors.push("Missing kickoff.utc");
  }

  return errors;
}

export function assertCanonicalMatches(matches) {
  const failures = matches
    .map((match, index) => ({
      index,
      errors: validateCanonicalMatch(match),
    }))
    .filter((result) => result.errors.length);

  if (failures.length) {
    const details = failures
      .slice(0, 10)
      .map((failure) => `match ${failure.index}: ${failure.errors.join(", ")}`)
      .join("\n");

    throw new Error(`Invalid canonical historical matches:\n${details}`);
  }

  return matches;
}
