import { normalizeKey } from "./schema.mjs";

export function normalizeName(value) {
  return normalizeKey(value);
}

export function createUnorderedTeamsKey(teams) {
  return teams
    .map((team) => normalizeName(team))
    .filter(Boolean)
    .sort()
    .join(" | ");
}

export function parseDate(value) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);

  return Number.isNaN(timestamp) ? null : timestamp;
}

export function millisecondsToMinutes(milliseconds) {
  return Number((milliseconds / 60_000).toFixed(2));
}

export function sortByClosestTimestamp({ targetTimestamp, candidates }) {
  return candidates
    .map((candidate) => {
      const candidateTimestamp = parseDate(candidate.commenceTime);

      if (!candidateTimestamp) {
        return null;
      }

      const timeDifferenceMilliseconds = Math.abs(
        targetTimestamp - candidateTimestamp,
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
}
