import {
  createUnorderedTeamsKey,
  normalizeName,
  parseDate,
  sortByClosestTimestamp,
} from "./matching.mjs";

const DEFAULT_DIRECT_PROVIDER_KEY = "caliente";
const DEFAULT_MARKET_KEY = "moneyline";
const DEFAULT_MAX_TIME_DIFFERENCE_MINUTES = 15;

function createTeamKey(team) {
  return normalizeName(team);
}

function shouldReplaceBookmakerOdds(current, candidate) {
  if (!current) {
    return true;
  }

  const currentLastUpdate = parseDate(current.bookmakerLastUpdate) ?? 0;
  const candidateLastUpdate = parseDate(candidate.bookmakerLastUpdate) ?? 0;

  if (candidateLastUpdate > currentLastUpdate) {
    return true;
  }

  if (
    candidateLastUpdate === currentLastUpdate &&
    candidate.decimalOdds > current.decimalOdds
  ) {
    return true;
  }

  return false;
}

function buildDirectEvents(rows) {
  const eventsById = new Map();

  for (const row of rows) {
    const eventId = String(row.eventId);

    const event = eventsById.get(eventId) ?? {
      source: row.source,
      providerKey: row.providerKey,
      eventId: row.eventId,
      eventName: row.eventName,
      teams: row.teams,
      teamsKey: createUnorderedTeamsKey(row.teams),
      commenceTime: row.commenceTime,
      commenceTimestamp: parseDate(row.commenceTime),
      capturedAt: row.capturedAt,
      selections: new Map(),
    };

    event.selections.set(createTeamKey(row.participantName ?? row.selectionName), {
      selectionId: row.raw?.selectionId ?? null,
      team: row.participantName ?? row.selectionName,
      pitcher: row.raw?.pitcher ?? null,
      decimalOdds: Number(row.decimalOdds),
      americanOdds: row.americanOdds,
    });

    eventsById.set(eventId, event);
  }

  return [...eventsById.values()];
}

function createExternalEvent(row) {
  return {
    source: row.source,
    providerKey: row.providerKey,
    eventId: row.eventId,
    eventName: row.eventName,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    teams: row.teams,
    teamsKey: createUnorderedTeamsKey(row.teams),
    commenceTime: row.commenceTime,
    commenceTimestamp: parseDate(row.commenceTime),
    selections: new Map(),
  };
}

function addExternalSelection(event, row) {
  const teamKey = createTeamKey(row.participantName ?? row.selectionName);
  const bookmakersByKey = event.selections.get(teamKey) ?? new Map();

  const candidate = {
    bookmakerKey: row.bookmakerKey,
    bookmaker: row.bookmakerName,
    bookmakerLastUpdate: row.raw?.bookmakerLastUpdate ?? null,
    decimalOdds: Number(row.decimalOdds),
  };

  const current = bookmakersByKey.get(row.bookmakerKey);

  if (shouldReplaceBookmakerOdds(current, candidate)) {
    bookmakersByKey.set(row.bookmakerKey, candidate);
  }

  event.selections.set(teamKey, bookmakersByKey);
}

function buildExternalEvents(rows) {
  const eventsByProviderId = new Map();

  for (const row of rows) {
    const eventId = `${row.providerKey}:${row.eventId}`;
    const event = eventsByProviderId.get(eventId) ?? createExternalEvent(row);

    addExternalSelection(event, row);

    eventsByProviderId.set(eventId, event);
  }

  const events = [...eventsByProviderId.values()];
  const eventsByTeamsKey = new Map();

  for (const event of events) {
    const candidates = eventsByTeamsKey.get(event.teamsKey) ?? [];

    candidates.push(event);

    eventsByTeamsKey.set(event.teamsKey, candidates);
  }

  return {
    events,
    eventsByTeamsKey,
  };
}

function findClosestExternalEvent({
  directEvent,
  externalEventsByTeamsKey,
  maxTimeDifferenceMinutes,
}) {
  const candidates = externalEventsByTeamsKey.get(directEvent.teamsKey) ?? [];

  if (!candidates.length) {
    return {
      status: "NO_MATCHING_TEAMS",
      match: null,
      candidates: [],
    };
  }

  if (!directEvent.commenceTimestamp) {
    return {
      status: "INVALID_DIRECT_START_TIME",
      match: null,
      candidates,
    };
  }

  const candidatesWithTimeDifference = sortByClosestTimestamp({
    targetTimestamp: directEvent.commenceTimestamp,
    candidates,
  });

  const closest = candidatesWithTimeDifference[0] ?? null;

  if (!closest) {
    return {
      status: "NO_VALID_EXTERNAL_START_TIME",
      match: null,
      candidates,
    };
  }

  if (closest.timeDifferenceMinutes > maxTimeDifferenceMinutes) {
    return {
      status: "TIME_DIFFERENCE_TOO_LARGE",
      match: null,
      closestCandidate: closest,
      candidates,
    };
  }

  return {
    status: "MATCHED",
    match: closest.candidate,
    timeDifferenceMinutes: closest.timeDifferenceMinutes,
    candidateCount: candidates.length,
  };
}

function getSortedExternalOdds(externalEvent, teamKey) {
  const bookmakersByKey = externalEvent.selections.get(teamKey);

  if (!bookmakersByKey) {
    return [];
  }

  return [...bookmakersByKey.values()].sort(
    (a, b) => b.decimalOdds - a.decimalOdds,
  );
}

function compareEvents({
  directEvents,
  externalEventsByTeamsKey,
  maxTimeDifferenceMinutes,
}) {
  const comparisons = [];

  for (const directEvent of directEvents) {
    const matchResult = findClosestExternalEvent({
      directEvent,
      externalEventsByTeamsKey,
      maxTimeDifferenceMinutes,
    });

    if (matchResult.status !== "MATCHED") {
      comparisons.push({
        status: matchResult.status,
        calienteEvent: directEvent.eventName,
        calienteEventId: directEvent.eventId,
        calienteTeams: directEvent.teams,
        calienteStartDateTime: directEvent.commenceTime,
        closestOddsApiCandidate: matchResult.closestCandidate
          ? {
              oddsApiEventId: matchResult.closestCandidate.candidate.eventId,
              oddsApiEvent: matchResult.closestCandidate.candidate.eventName,
              oddsApiCommenceTime:
                matchResult.closestCandidate.candidate.commenceTime,
              timeDifferenceMinutes:
                matchResult.closestCandidate.timeDifferenceMinutes,
            }
          : null,
      });

      continue;
    }

    const externalEvent = matchResult.match;
    const selections = [];

    for (const [
      teamKey,
      directSelection,
    ] of directEvent.selections.entries()) {
      const sortedExternalOdds = getSortedExternalOdds(externalEvent, teamKey);
      const bestExternal = sortedExternalOdds[0] ?? null;

      selections.push({
        team: directSelection.team,
        pitcher: directSelection.pitcher,
        caliente: {
          decimalOdds: directSelection.decimalOdds,
          americanOdds: directSelection.americanOdds,
        },
        bestExternal,
        allExternalBookmakers: sortedExternalOdds,
        differenceVsBestExternal: bestExternal
          ? Number(
              (directSelection.decimalOdds - bestExternal.decimalOdds).toFixed(
                3,
              ),
            )
          : null,
        calienteIsBest: bestExternal
          ? directSelection.decimalOdds >= bestExternal.decimalOdds
          : null,
      });
    }

    comparisons.push({
      status: "MATCHED",
      calienteEvent: directEvent.eventName,
      calienteEventId: directEvent.eventId,
      oddsApiEvent: externalEvent.eventName,
      oddsApiEventId: externalEvent.eventId,
      calienteStartDateTime: directEvent.commenceTime,
      oddsApiCommenceTime: externalEvent.commenceTime,
      timeDifferenceMinutes: matchResult.timeDifferenceMinutes,
      matchingCandidatesForSameTeams: matchResult.candidateCount,
      selections,
    });
  }

  return comparisons;
}

export function compareCanonicalOdds({
  directRows,
  externalRows,
  directProviderKey = DEFAULT_DIRECT_PROVIDER_KEY,
  marketKey = DEFAULT_MARKET_KEY,
  maxTimeDifferenceMinutes = DEFAULT_MAX_TIME_DIFFERENCE_MINUTES,
}) {
  const directMarketRows = directRows.filter(
    (row) =>
      row.providerKey === directProviderKey &&
      row.marketKey === marketKey &&
      Array.isArray(row.teams) &&
      row.teams.length === 2 &&
      row.participantName &&
      row.decimalOdds &&
      row.commenceTime,
  );

  const externalMarketRows = externalRows.filter(
    (row) =>
      row.providerKey !== directProviderKey &&
      row.marketKey === marketKey &&
      Array.isArray(row.teams) &&
      row.teams.length === 2 &&
      row.participantName &&
      row.decimalOdds &&
      row.commenceTime,
  );

  const directEvents = buildDirectEvents(directMarketRows);
  const {
    events: externalEvents,
    eventsByTeamsKey: externalEventsByTeamsKey,
  } = buildExternalEvents(externalMarketRows);

  const comparisons = compareEvents({
    directEvents,
    externalEventsByTeamsKey,
    maxTimeDifferenceMinutes,
  });

  const matchedEvents = comparisons.filter(
    (comparison) => comparison.status === "MATCHED",
  );
  const unmatchedEvents = comparisons.filter(
    (comparison) => comparison.status !== "MATCHED",
  );

  const opportunities = matchedEvents.flatMap((event) =>
    event.selections
      .filter((selection) => selection.calienteIsBest)
      .map((selection) => ({
        event: event.calienteEvent,
        calienteEventId: event.calienteEventId,
        oddsApiEventId: event.oddsApiEventId,
        team: selection.team,
        calienteDecimalOdds: selection.caliente.decimalOdds,
        bestExternalBookmaker: selection.bestExternal?.bookmaker ?? null,
        bestExternalDecimalOdds: selection.bestExternal?.decimalOdds ?? null,
        differenceVsBestExternal: selection.differenceVsBestExternal,
      })),
  );

  return {
    summary: {
      directRows: directMarketRows.length,
      externalRows: externalMarketRows.length,
      directEvents: directEvents.length,
      externalEvents: externalEvents.length,
      matchedEvents: matchedEvents.length,
      unmatchedEvents: unmatchedEvents.length,
      calienteBestPriceSelections: opportunities.length,
    },
    opportunities,
    unmatchedEvents,
    comparisons,
  };
}
