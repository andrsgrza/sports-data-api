# Historical Liga MX Data

This project now separates two data domains:

- Current odds: `yarn odds ...`
- Historical match data: `yarn historical ...`

Historical match data is for Liga MX results, fixtures, venues, stages, rounds,
and team statistics. It is not an odds feed and does not make betting
recommendations.

For command-by-command API details, external endpoints, output locations, and
output schemas, see `docs/HISTORICAL_API_REFERENCE.md`.

## Target Data

For each historical match, the canonical output should include:

- Competition, country, season, and tournament.
- Stage, round, and leg when available.
- Kickoff time in UTC, local time, and timezone.
- Venue and city.
- Home and away teams.
- Halftime and fulltime score.
- Team statistics such as possession, shots, shots on target, corners, fouls,
  cards, offsides, passes, and pass accuracy when available.
- Raw provider references for traceability.

## Preferred Evaluation Order

1. API-Football: first provider to test because it is inexpensive and easy to
   evaluate.
2. Sportmonks: second provider to test because it has richer football data
   modeling.
3. Liga MX official site: validation source for tournament naming, rounds,
   stages, and scores.

## Commands

```bash
yarn historical help
```

Probe provider coverage:

```bash
yarn historical leagues --source api-football --country Mexico
yarn historical leagues --source sportmonks --country Mexico
yarn historical probe --source api-football --league liga_mx
yarn historical probe --source sportmonks --league liga_mx
```

Use `leagues` before `probe` when evaluating a provider for the first time.
`leagues` lists the provider catalog and saves normalized league candidates.
`probe` then investigates the project alias, such as `liga_mx`, after we know
which provider league IDs are plausible.

Fetch fixtures and canonical matches:

```bash
yarn historical fetch --source api-football --league liga_mx --season 2024 --include fixtures --limit 10
yarn historical fetch --source sportmonks --league liga_mx --season 2024 --include fixtures --limit 10
```

Sample match statistics:

```bash
yarn historical fetch --source api-football --league liga_mx --season 2024 --include statistics --limit 5
yarn historical fetch --source sportmonks --league liga_mx --season 2024 --include statistics --limit 5
```

Generate a provider coverage comparison:

```bash
yarn historical coverage --league liga_mx --seasons 2024
```

## Environment

Provider keys are read from `.env`:

```text
API_FOOTBALL_KEY=
SPORTMONKS_API_TOKEN=
```

The CLI intentionally fails with a clear message when a provider key is missing.

## Outputs

League discovery:

```text
output/historical/api-football/leagues-country-mexico-raw.json
output/historical/api-football/leagues-country-mexico-normalized.json
output/historical/sportmonks/leagues-country-mexico-raw.json
output/historical/sportmonks/leagues-country-mexico-normalized.json
```

API-Football probe:

```text
output/historical/api-football/liga_mx/leagues-raw.json
output/historical/api-football/liga_mx/seasons-summary.json
```

API-Football season fetch:

```text
output/historical/api-football/liga_mx/2024/fixtures-raw.json
output/historical/api-football/liga_mx/2024/statistics-raw.json
output/historical/api-football/liga_mx/2024/matches-canonical.json
output/historical/api-football/liga_mx/2024/coverage-summary.json
```

Sportmonks follows the same output convention:

```text
output/historical/sportmonks/liga_mx/...
```

Provider comparison:

```text
output/historical/coverage-comparison-liga_mx.json
```

## Canonical Match Schema

One canonical row represents one historical match.

```json
{
  "source": "api-football",
  "sourceMatchId": "12345",
  "competition": {
    "sourceId": "262",
    "name": "Liga MX",
    "country": "Mexico"
  },
  "season": {
    "sourceId": "2024",
    "name": "2024"
  },
  "stage": {
    "name": "Regular Season",
    "round": "Jornada 8",
    "leg": null
  },
  "kickoff": {
    "utc": "2024-02-18T01:00:00Z",
    "local": null,
    "timezone": "UTC"
  },
  "venue": {
    "sourceId": "123",
    "name": "Estadio Azteca",
    "city": "Ciudad de Mexico"
  },
  "homeTeam": {
    "sourceId": "1",
    "name": "America"
  },
  "awayTeam": {
    "sourceId": "2",
    "name": "Pachuca"
  },
  "score": {
    "halftimeHome": 1,
    "halftimeAway": 0,
    "fulltimeHome": 2,
    "fulltimeAway": 1
  },
  "teamStatistics": {
    "home": {},
    "away": {}
  },
  "retrievedAt": "2026-06-18T00:00:00.000Z",
  "raw": {
    "provider": "api-football"
  }
}
```

## Evaluation Criteria

For each provider and season, measure:

- Liga MX league id.
- Seasons available.
- Fixture count.
- Venue coverage.
- Halftime score coverage.
- Team statistics coverage.
- Available statistics.
- Estimated requests needed for backfill.
- Known licensing or storage limitations.

The first milestone is not a complete backfill. The first milestone is proving
which provider has enough historical Liga MX coverage to justify deeper work.

## Current Provider Limitations

API-Football free plan:

- Liga MX is available as `leagueId=262`.
- The current key can access seasons `2022`, `2023`, and `2024`.
- The current key cannot access `2025`; the provider returned: `Free plans do
  not have access to this season, try from 2022 to 2024`.
- Match statistics are available in tested samples for `2022`, `2023`, and
  `2024`.
- The free plan has a per-minute request limit. Statistics requests are made per
  fixture, so backfill needs throttling, retries, and caching before running at
  larger scale.

Sportmonks current token:

- `/leagues` with the current token returned only Denmark and Scotland leagues.
- `--country Mexico` produced zero normalized leagues.
- Liga MX is not visible with the current token/endpoints, so Sportmonks is not
  usable for Liga MX until plan coverage or endpoint strategy is confirmed.

Paid plan considerations:

- Re-evaluate API-Football if we need seasons beyond `2022`-`2024` or higher
  request throughput.
- Re-evaluate Sportmonks only after confirming that the plan includes Liga MX
  and which endpoint exposes Mexico competitions.
