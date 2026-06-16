import { readFile } from "node:fs/promises";
import path from "node:path";

import { saveJson } from "../common.mjs";

const DEFAULT_CALIENTE_PATH = "output/caliente-category-mlb-flat.json";

const DEFAULT_ODDS_API_PATH =
  "output/the-odds-api-baseball_mlb-normalized.json";

const DEFAULT_OUTPUT_PATH = "output/comparison-caliente-vs-odds-api-mlb.json";

const DEFAULT_MAX_TIME_DIFFERENCE_MINUTES = 15;

function getArgument(name) {
  const index = process.argv.indexOf(name);

  if (index === -1) {
    return null;
  }

  return process.argv[index + 1] ?? null;
}

function normalizeName(value) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function createUnorderedTeamsKey(teams) {
  return teams
    .map((team) => normalizeName(team))
    .sort()
    .join(" | ");
}

function createTeamKey(team) {
  return normalizeName(team);
}

function parseDate(value) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);

  return Number.isNaN(timestamp) ? null : timestamp;
}

function millisecondsToMinutes(milliseconds) {
  return Number((milliseconds / 60_000).toFixed(2));
}

async function readJson(filePath) {
  const absolutePath = path.resolve(filePath);

  const text = await readFile(absolutePath, "utf8");

  return JSON.parse(text);
}

function extractCalienteMoneylineRows(rows) {
  return rows.filter(
    (row) =>
      row.marketCode === "MONEYLINE" &&
      row.eventId &&
      row.event &&
      Array.isArray(row.teams) &&
      row.teams.length === 2 &&
      row.team &&
      row.decimalOdds &&
      row.startDateTime,
  );
}

function extractOddsApiH2hRows(rows) {
  return rows.filter(
    (row) =>
      row.market === "h2h" &&
      row.eventId &&
      row.homeTeam &&
      row.awayTeam &&
      row.selection &&
      row.decimalOdds &&
      row.commenceTime,
  );
}

function buildCalienteEvents(rows) {
  const eventsById = new Map();

  for (const row of rows) {
    const eventId = String(row.eventId);

    const event = eventsById.get(eventId) ?? {
      source: "caliente",
      eventId: row.eventId,
      event: row.event,
      teams: row.teams,
      teamsKey: createUnorderedTeamsKey(row.teams),
      startDateTime: row.startDateTime,
      startTimestamp: parseDate(row.startDateTime),
      capturedAt: row.capturedAt,
      selections: new Map(),
    };

    event.selections.set(createTeamKey(row.team), {
      selectionId: row.selectionId,
      team: row.team,
      pitcher: row.pitcher,
      decimalOdds: Number(row.decimalOdds),
      americanOdds: row.americanOdds,
    });

    eventsById.set(eventId, event);
  }

  return [...eventsById.values()];
}

function createOddsApiEvent(row) {
  return {
    source: "the-odds-api",
    eventId: row.eventId,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    teams: [row.homeTeam, row.awayTeam],
    teamsKey: createUnorderedTeamsKey([row.homeTeam, row.awayTeam]),
    commenceTime: row.commenceTime,
    commenceTimestamp: parseDate(row.commenceTime),
    selections: new Map(),
  };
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

function addOddsApiSelection(event, row) {
  const teamKey = createTeamKey(row.selection);

  const bookmakersByKey = event.selections.get(teamKey) ?? new Map();

  const candidate = {
    bookmakerKey: row.bookmakerKey,
    bookmaker: row.bookmaker,
    bookmakerLastUpdate: row.bookmakerLastUpdate,
    decimalOdds: Number(row.decimalOdds),
  };

  const current = bookmakersByKey.get(row.bookmakerKey);

  if (shouldReplaceBookmakerOdds(current, candidate)) {
    bookmakersByKey.set(row.bookmakerKey, candidate);
  }

  event.selections.set(teamKey, bookmakersByKey);
}

function buildOddsApiEvents(rows) {
  const eventsById = new Map();

  for (const row of rows) {
    const eventId = String(row.eventId);

    const event = eventsById.get(eventId) ?? createOddsApiEvent(row);

    addOddsApiSelection(event, row);

    eventsById.set(eventId, event);
  }

  const events = [...eventsById.values()];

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

function findClosestOddsApiEvent({
  calienteEvent,
  oddsApiEventsByTeamsKey,
  maxTimeDifferenceMinutes,
}) {
  const candidates = oddsApiEventsByTeamsKey.get(calienteEvent.teamsKey) ?? [];

  if (!candidates.length) {
    return {
      status: "NO_MATCHING_TEAMS",
      match: null,
      candidates: [],
    };
  }

  if (!calienteEvent.startTimestamp) {
    return {
      status: "INVALID_CALIENTE_START_TIME",
      match: null,
      candidates,
    };
  }

  const candidatesWithTimeDifference = candidates
    .map((candidate) => {
      if (!candidate.commenceTimestamp) {
        return null;
      }

      const timeDifferenceMilliseconds = Math.abs(
        calienteEvent.startTimestamp - candidate.commenceTimestamp,
      );

      return {
        candidate,
        timeDifferenceMilliseconds,
        timeDifferenceMinutes: millisecondsToMinutes(
          timeDifferenceMilliseconds,
        ),
      };
    })
    .filter(Boolean)
    .sort(
      (a, b) => a.timeDifferenceMilliseconds - b.timeDifferenceMilliseconds,
    );

  const closest = candidatesWithTimeDifference[0] ?? null;

  if (!closest) {
    return {
      status: "NO_VALID_ODDS_API_START_TIME",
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

function getSortedExternalOdds(oddsApiEvent, teamKey) {
  const bookmakersByKey = oddsApiEvent.selections.get(teamKey);

  if (!bookmakersByKey) {
    return [];
  }

  return [...bookmakersByKey.values()].sort(
    (a, b) => b.decimalOdds - a.decimalOdds,
  );
}

function compareEvents({
  calienteEvents,
  oddsApiEventsByTeamsKey,
  maxTimeDifferenceMinutes,
}) {
  const comparisons = [];

  for (const calienteEvent of calienteEvents) {
    const matchResult = findClosestOddsApiEvent({
      calienteEvent,
      oddsApiEventsByTeamsKey,
      maxTimeDifferenceMinutes,
    });

    if (matchResult.status !== "MATCHED") {
      comparisons.push({
        status: matchResult.status,
        calienteEvent: calienteEvent.event,
        calienteEventId: calienteEvent.eventId,
        calienteTeams: calienteEvent.teams,
        calienteStartDateTime: calienteEvent.startDateTime,
        closestOddsApiCandidate: matchResult.closestCandidate
          ? {
              oddsApiEventId: matchResult.closestCandidate.candidate.eventId,
              oddsApiEvent: [
                matchResult.closestCandidate.candidate.homeTeam,
                matchResult.closestCandidate.candidate.awayTeam,
              ].join(" vs "),
              oddsApiCommenceTime:
                matchResult.closestCandidate.candidate.commenceTime,
              timeDifferenceMinutes:
                matchResult.closestCandidate.timeDifferenceMinutes,
            }
          : null,
      });

      continue;
    }

    const oddsApiEvent = matchResult.match;

    const selections = [];

    for (const [
      teamKey,
      calienteSelection,
    ] of calienteEvent.selections.entries()) {
      const sortedExternalOdds = getSortedExternalOdds(oddsApiEvent, teamKey);

      const bestExternal = sortedExternalOdds[0] ?? null;

      selections.push({
        team: calienteSelection.team,
        pitcher: calienteSelection.pitcher,
        caliente: {
          decimalOdds: calienteSelection.decimalOdds,
          americanOdds: calienteSelection.americanOdds,
        },
        bestExternal,
        allExternalBookmakers: sortedExternalOdds,
        differenceVsBestExternal: bestExternal
          ? Number(
              (
                calienteSelection.decimalOdds - bestExternal.decimalOdds
              ).toFixed(3),
            )
          : null,
        calienteIsBest: bestExternal
          ? calienteSelection.decimalOdds >= bestExternal.decimalOdds
          : null,
      });
    }

    comparisons.push({
      status: "MATCHED",
      calienteEvent: calienteEvent.event,
      calienteEventId: calienteEvent.eventId,
      oddsApiEvent: [oddsApiEvent.homeTeam, oddsApiEvent.awayTeam].join(" vs "),
      oddsApiEventId: oddsApiEvent.eventId,
      calienteStartDateTime: calienteEvent.startDateTime,
      oddsApiCommenceTime: oddsApiEvent.commenceTime,
      timeDifferenceMinutes: matchResult.timeDifferenceMinutes,
      matchingCandidatesForSameTeams: matchResult.candidateCount,
      selections,
    });
  }

  return comparisons;
}

const calientePath = getArgument("--caliente") ?? DEFAULT_CALIENTE_PATH;

const oddsApiPath = getArgument("--odds-api") ?? DEFAULT_ODDS_API_PATH;

const outputPath = getArgument("--output") ?? DEFAULT_OUTPUT_PATH;

const maxTimeDifferenceMinutes = Number(
  getArgument("--max-time-difference-minutes") ??
    DEFAULT_MAX_TIME_DIFFERENCE_MINUTES,
);

if (
  !Number.isFinite(maxTimeDifferenceMinutes) ||
  maxTimeDifferenceMinutes < 0
) {
  throw new Error("--max-time-difference-minutes must be a positive number.");
}

const calienteRows = await readJson(calientePath);

const oddsApiRows = await readJson(oddsApiPath);

const calienteMoneylineRows = extractCalienteMoneylineRows(calienteRows);

const oddsApiH2hRows = extractOddsApiH2hRows(oddsApiRows);

const calienteEvents = buildCalienteEvents(calienteMoneylineRows);

const { events: oddsApiEvents, eventsByTeamsKey: oddsApiEventsByTeamsKey } =
  buildOddsApiEvents(oddsApiH2hRows);

const comparisons = compareEvents({
  calienteEvents,
  oddsApiEventsByTeamsKey,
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

await saveJson(outputPath, {
  generatedAt: new Date().toISOString(),
  sourceFiles: {
    caliente: calientePath,
    oddsApi: oddsApiPath,
  },
  matchingConfiguration: {
    maxTimeDifferenceMinutes,
    strategy: "unordered team names + closest commence time",
  },
  summary: {
    calienteMoneylineRows: calienteMoneylineRows.length,
    oddsApiH2hRows: oddsApiH2hRows.length,
    calienteEvents: calienteEvents.length,
    oddsApiEvents: oddsApiEvents.length,
    matchedEvents: matchedEvents.length,
    unmatchedEvents: unmatchedEvents.length,
    calienteBestPriceSelections: opportunities.length,
  },
  opportunities,
  unmatchedEvents,
  comparisons,
});

console.log("");
console.log(`Saved ${outputPath}`);
console.log(`Caliente MLB events: ${calienteEvents.length}`);
console.log(`The Odds API MLB events: ${oddsApiEvents.length}`);
console.log(`Matched events: ${matchedEvents.length}`);
console.log(`Unmatched Caliente events: ${unmatchedEvents.length}`);
console.log(
  `Selections where Caliente has the best or tied price: ${opportunities.length}`,
);
console.log(
  `Maximum accepted time difference: ${maxTimeDifferenceMinutes} minutes`,
);
