import { saveJson } from "../common.mjs";

function hasValue(value) {
  return value !== undefined && value !== null && value !== "";
}

function hasHalftimeScore(match) {
  return (
    hasValue(match.score?.halftimeHome) && hasValue(match.score?.halftimeAway)
  );
}

function hasFulltimeScore(match) {
  return (
    hasValue(match.score?.fulltimeHome) && hasValue(match.score?.fulltimeAway)
  );
}

function hasVenue(match) {
  return Boolean(match.venue?.name || match.venue?.city);
}

function statKeysForMatch(match) {
  return [
    ...Object.keys(match.teamStatistics?.home ?? {}),
    ...Object.keys(match.teamStatistics?.away ?? {}),
  ];
}

export function summarizeHistoricalCoverage({
  provider,
  league,
  season,
  leagueId = null,
  matches,
  rawFixtureCount = matches.length,
  statisticsRequestCount = 0,
  knownLimitations = [],
}) {
  const availableStatistics = [...new Set(matches.flatMap(statKeysForMatch))].sort();

  return {
    generatedAt: new Date().toISOString(),
    provider,
    league,
    leagueId,
    season: season ? String(season) : null,
    fixturesCount: rawFixtureCount,
    canonicalMatchesCount: matches.length,
    matchesWithVenueCount: matches.filter(hasVenue).length,
    matchesWithHalftimeScoreCount: matches.filter(hasHalftimeScore).length,
    matchesWithFulltimeScoreCount: matches.filter(hasFulltimeScore).length,
    matchesWithTeamStatisticsCount: matches.filter(
      (match) => statKeysForMatch(match).length > 0,
    ).length,
    availableStatistics,
    statisticsRequestCount,
    estimatedRequestsForBackfill:
      statisticsRequestCount > 0 ? rawFixtureCount + statisticsRequestCount : rawFixtureCount,
    knownLimitations,
  };
}

export async function saveCoverageSummary(outputPath, coverageSummary) {
  await saveJson(outputPath, coverageSummary);
}

export function createProviderComparison(summaries) {
  return {
    generatedAt: new Date().toISOString(),
    providerCount: summaries.length,
    summaries,
  };
}
