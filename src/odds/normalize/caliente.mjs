import {
  MARKET_KEYS,
  SOURCE_TYPES,
  assertCanonicalOddsRows,
  createCanonicalOddsRow,
  createSelectionKey,
} from "../schema.mjs";

const CATEGORY_SPORTS = {
  MLB: {
    sportKey: "baseball_mlb",
    leagueKey: "mlb",
  },
  "LIGA MX": {
    sportKey: "soccer_mexico_ligamx",
    leagueKey: "liga_mx",
  },
};

const MARKET_CODE_MAP = {
  MONEYLINE: {
    marketKey: MARKET_KEYS.MONEYLINE,
    marketName: "Moneyline",
  },
  MATCH_RESULT_1X2: {
    marketKey: "match_result_1x2",
    marketName: "Match result",
  },
  RUN_LINE: {
    marketKey: MARKET_KEYS.SPREAD,
    marketName: "Spread",
  },
  HANDICAP: {
    marketKey: MARKET_KEYS.SPREAD,
    marketName: "Spread",
  },
  TOTAL_RUNS: {
    marketKey: MARKET_KEYS.TOTAL,
    marketName: "Total",
  },
  TOTALS: {
    marketKey: MARKET_KEYS.TOTAL,
    marketName: "Total",
  },
  GROUP_WINNER: {
    marketKey: MARKET_KEYS.OUTRIGHT,
    marketName: "Group winner",
  },
  TOURNAMENT_WINNER: {
    marketKey: MARKET_KEYS.OUTRIGHT,
    marketName: "Tournament winner",
  },
};

function normalizeCategory(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function sportForCategory(category) {
  return (
    CATEGORY_SPORTS[normalizeCategory(category)] ?? {
      sportKey: null,
      leagueKey: null,
    }
  );
}

function marketForCode(marketCode, fallbackMarketName) {
  return (
    MARKET_CODE_MAP[marketCode] ?? {
      marketKey: MARKET_KEYS.UNKNOWN,
      marketName: fallbackMarketName ?? "Unknown",
    }
  );
}

function getSelectionParticipant(row) {
  return row.team ?? row.selection ?? null;
}

export function normalizeCalienteRowsToCanonical(rows, options = {}) {
  const canonicalRows = rows
    .filter((row) => row.eventId && row.decimalOdds && getSelectionParticipant(row))
    .map((row) => {
    const sport = {
      ...sportForCategory(row.category),
      ...options,
    };

    const market = marketForCode(row.marketCode, row.marketName);
    const participantName = getSelectionParticipant(row);

    return createCanonicalOddsRow({
      source: SOURCE_TYPES.DIRECT,
      providerKey: "caliente",
      bookmakerKey: "caliente",
      bookmakerName: row.bookmaker ?? "Caliente",
      capturedAt: row.capturedAt,
      sportKey: sport.sportKey,
      leagueKey: sport.leagueKey,
      eventId: row.eventId,
      eventName: row.event,
      homeTeam: null,
      awayTeam: null,
      teams: row.teams ?? (participantName ? [participantName] : []),
      commenceTime: row.startDateTime ?? null,
      marketKey: market.marketKey,
      marketName: market.marketName,
      selectionKey: createSelectionKey(participantName ?? row.selection),
      selectionName: row.selection ?? participantName,
      participantName,
      point: null,
      decimalOdds: row.decimalOdds,
      americanOdds: row.americanOdds,
      raw: {
        category: row.category,
        eventId: row.eventId,
        marketId: row.marketId,
        rawMarketCode: row.rawMarketCode,
        marketCode: row.marketCode,
        selectionId: row.selectionId,
        pitcher: row.pitcher ?? null,
        startDate: row.startDate ?? null,
        startTime: row.startTime ?? null,
      },
    });
  });

  return assertCanonicalOddsRows(canonicalRows);
}
