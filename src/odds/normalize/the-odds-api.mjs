import {
  MARKET_KEYS,
  SOURCE_TYPES,
  assertCanonicalOddsRows,
  createBookmakerKey,
  createCanonicalOddsRow,
  createSelectionKey,
} from "../schema.mjs";

const SPORT_LEAGUES = {
  baseball_mlb: "mlb",
};

const MARKET_KEY_MAP = {
  h2h: {
    marketKey: MARKET_KEYS.MONEYLINE,
    marketName: "Moneyline",
  },
  spreads: {
    marketKey: MARKET_KEYS.SPREAD,
    marketName: "Spread",
  },
  totals: {
    marketKey: MARKET_KEYS.TOTAL,
    marketName: "Total",
  },
};

function marketForProviderKey(providerMarketKey) {
  return (
    MARKET_KEY_MAP[providerMarketKey] ?? {
      marketKey: providerMarketKey ?? MARKET_KEYS.UNKNOWN,
      marketName: providerMarketKey ?? "Unknown",
    }
  );
}

export function normalizeTheOddsApiRowsToCanonical(rows) {
  const canonicalRows = rows
    .filter((row) => row.eventId && row.selection && row.decimalOdds)
    .map((row) => {
    const market = marketForProviderKey(row.market);

    return createCanonicalOddsRow({
      source: SOURCE_TYPES.AGGREGATOR,
      providerKey: "the-odds-api",
      bookmakerKey: row.bookmakerKey ?? createBookmakerKey(row.bookmaker),
      bookmakerName: row.bookmaker,
      capturedAt: row.capturedAt,
      sportKey: row.sportKey,
      leagueKey: SPORT_LEAGUES[row.sportKey] ?? null,
      eventId: row.eventId,
      eventName: [row.awayTeam, row.homeTeam].filter(Boolean).join(" vs "),
      homeTeam: row.homeTeam,
      awayTeam: row.awayTeam,
      teams: [row.homeTeam, row.awayTeam].filter(Boolean),
      commenceTime: row.commenceTime,
      marketKey: market.marketKey,
      marketName: market.marketName,
      selectionKey: createSelectionKey(row.selection),
      selectionName: row.selection,
      participantName: row.selection,
      point: row.point,
      decimalOdds: row.decimalOdds,
      americanOdds: null,
      raw: {
        eventId: row.eventId,
        bookmakerKey: row.bookmakerKey,
        bookmakerLastUpdate: row.bookmakerLastUpdate,
        market: row.market,
      },
    });
  });

  return assertCanonicalOddsRows(canonicalRows);
}
