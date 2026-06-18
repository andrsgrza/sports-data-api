export const SOURCE_TYPES = {
  AGGREGATOR: "aggregator",
  DIRECT: "direct",
};

export const MARKET_KEYS = {
  MONEYLINE: "moneyline",
  SPREAD: "spread",
  TOTAL: "total",
  OUTRIGHT: "outright",
  UNKNOWN: "unknown",
};

export function normalizeKey(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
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

export function createSelectionKey(value) {
  return normalizeKey(value);
}

export function createBookmakerKey(value) {
  return normalizeKey(value).replace(/\s+/g, "-");
}

export function createCanonicalOddsRow({
  source,
  providerKey,
  bookmakerKey,
  bookmakerName,
  capturedAt,
  sportKey,
  leagueKey,
  eventId,
  eventName,
  homeTeam,
  awayTeam,
  teams,
  commenceTime,
  marketKey,
  marketName,
  selectionKey,
  selectionName,
  participantName,
  point,
  decimalOdds,
  americanOdds,
  raw = {},
}) {
  const normalizedSelectionName = asStringOrNull(selectionName);

  return {
    source,
    providerKey,
    bookmakerKey,
    bookmakerName: asStringOrNull(bookmakerName),
    capturedAt: asStringOrNull(capturedAt),
    sportKey: asStringOrNull(sportKey),
    leagueKey: asStringOrNull(leagueKey),
    eventId: asStringOrNull(eventId),
    eventName: asStringOrNull(eventName),
    homeTeam: asStringOrNull(homeTeam),
    awayTeam: asStringOrNull(awayTeam),
    teams: Array.isArray(teams) ? teams.filter(Boolean).map(String) : [],
    commenceTime: asStringOrNull(commenceTime),
    marketKey,
    marketName: asStringOrNull(marketName),
    selectionKey:
      asStringOrNull(selectionKey) ?? createSelectionKey(normalizedSelectionName),
    selectionName: normalizedSelectionName,
    participantName: asStringOrNull(participantName),
    point: asNumberOrNull(point),
    decimalOdds: asNumberOrNull(decimalOdds),
    americanOdds: asStringOrNull(americanOdds),
    raw,
  };
}

export function validateCanonicalOddsRow(row) {
  const errors = [];

  for (const field of [
    "source",
    "providerKey",
    "bookmakerKey",
    "eventId",
    "marketKey",
    "selectionKey",
    "selectionName",
  ]) {
    if (!row[field]) {
      errors.push(`Missing ${field}`);
    }
  }

  if (!Array.isArray(row.teams)) {
    errors.push("teams must be an array");
  }

  if (!Number.isFinite(row.decimalOdds)) {
    errors.push("decimalOdds must be a number");
  }

  return errors;
}

export function assertCanonicalOddsRows(rows) {
  const failures = rows
    .map((row, index) => ({
      index,
      errors: validateCanonicalOddsRow(row),
    }))
    .filter((result) => result.errors.length);

  if (failures.length) {
    const details = failures
      .slice(0, 10)
      .map((failure) => `row ${failure.index}: ${failure.errors.join(", ")}`)
      .join("\n");

    throw new Error(`Invalid canonical odds rows:\n${details}`);
  }

  return rows;
}
