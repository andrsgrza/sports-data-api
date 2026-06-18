# Historical API Reference

This document describes the historical data CLI implemented in
`src/historical/cli.mjs`.

Use this CLI for historical match data such as fixtures, results, venues, rounds,
and team statistics. Use `yarn odds ...` for current odds.

## Environment

The historical CLI reads provider credentials from `.env`.

```text
API_FOOTBALL_KEY=
SPORTMONKS_API_TOKEN=
```

No API key is written to any output file.

## Supported Sources

```text
api-football
sportmonks
```

## Supported Project League Aliases

```text
liga_mx
```

`liga_mx` is a project alias. Provider-specific league IDs must be discovered
with `yarn historical leagues ...` before trusting a source.

## Command: `help`

Shows available commands and examples.

```bash
yarn historical help
```

External APIs used:

```text
none
```

Inputs:

```text
none
```

Outputs:

```text
stdout only
```

## Command: `leagues`

Lists provider league catalogs and saves raw plus normalized league outputs.
This is the first command to run for a new source because it shows what leagues
the provider exposes to the current API key.

```bash
yarn historical leagues --source api-football --country Mexico
yarn historical leagues --source sportmonks --country Mexico
```

Inputs:

```text
--source   required: api-football | sportmonks
--country  optional: provider country filter or local post-filter
```

### API-Football `leagues`

External API:

```text
GET https://v3.football.api-sports.io/leagues?country=Mexico
```

Headers:

```text
x-apisports-key: API_FOOTBALL_KEY
accept: application/json
```

Outputs:

```text
output/historical/api-football/leagues-country-mexico-raw.json
output/historical/api-football/leagues-country-mexico-normalized.json
```

Raw output schema:

```json
{
  "get": "leagues",
  "parameters": {
    "country": "Mexico"
  },
  "errors": [],
  "results": 11,
  "response": [
    {
      "league": {
        "id": 262,
        "name": "Liga MX",
        "type": "League",
        "logo": "https://..."
      },
      "country": {
        "name": "Mexico",
        "code": "MX",
        "flag": "https://..."
      },
      "seasons": [
        {
          "year": 2024,
          "start": "2024-07-05",
          "end": "2025-05-24",
          "current": false,
          "coverage": {}
        }
      ]
    }
  ]
}
```

Normalized output schema:

```json
{
  "generatedAt": "2026-06-18T00:00:00.000Z",
  "provider": "api-football",
  "country": "Mexico",
  "leagueCount": 11,
  "leagues": [
    {
      "provider": "api-football",
      "leagueId": 262,
      "name": "Liga MX",
      "type": "League",
      "country": "Mexico",
      "countryCode": "MX",
      "seasons": [
        {
          "year": 2024,
          "start": "2024-07-05",
          "end": "2025-05-24",
          "current": false,
          "hasFixtures": true,
          "hasStandings": true,
          "hasPlayers": true,
          "hasTopScorers": true,
          "hasPredictions": true,
          "hasOdds": false
        }
      ]
    }
  ]
}
```

### Sportmonks `leagues`

External API:

```text
GET https://api.sportmonks.com/v3/football/leagues?api_token=SPORTMONKS_API_TOKEN&include=country&page=1
```

The implementation follows pagination while `pagination.has_more` is true, up
to 25 pages, then filters by `--country` locally.

Outputs:

```text
output/historical/sportmonks/leagues-country-mexico-raw.json
output/historical/sportmonks/leagues-country-mexico-normalized.json
```

Raw output schema:

```json
{
  "data": [
    {
      "id": 271,
      "sport_id": 1,
      "country_id": 320,
      "name": "Superliga",
      "active": true,
      "short_code": "DNK SL",
      "type": "league",
      "sub_type": "domestic",
      "country": {
        "id": 320,
        "name": "Denmark",
        "iso2": "DK",
        "iso3": "DNK"
      }
    }
  ],
  "pages": [
    {
      "data": [],
      "pagination": {
        "has_more": false
      }
    }
  ]
}
```

Normalized output schema:

```json
{
  "generatedAt": "2026-06-18T00:00:00.000Z",
  "provider": "sportmonks",
  "country": "Mexico",
  "pagesFetched": 1,
  "leagueCount": 0,
  "leagues": [
    {
      "provider": "sportmonks",
      "leagueId": 271,
      "name": "Superliga",
      "type": "league",
      "country": "Denmark",
      "countryId": 320,
      "seasons": []
    }
  ]
}
```

Current observation: with the current token, Sportmonks returned only Denmark and
Scotland leagues through `/leagues`, so `--country Mexico` produced zero
normalized leagues.

## Command: `probe`

Investigates the project league alias against a provider-specific search path.
This command is older and narrower than `leagues`; use `leagues` first when
evaluating a new source.

```bash
yarn historical probe --source api-football --league liga_mx
yarn historical probe --source sportmonks --league liga_mx
```

Inputs:

```text
--source  required: api-football | sportmonks
--league  required: liga_mx
```

### API-Football `probe`

External API:

```text
GET https://v3.football.api-sports.io/leagues?search=liga%20mx
```

Outputs:

```text
output/historical/api-football/liga_mx/leagues-raw.json
output/historical/api-football/liga_mx/seasons-summary.json
```

`leagues-raw.json` schema is the API-Football `/leagues` raw schema.

`seasons-summary.json` schema:

```json
{
  "generatedAt": "2026-06-18T00:00:00.000Z",
  "provider": "api-football",
  "leagueCount": 4,
  "leagues": [
    {
      "leagueId": 262,
      "name": "Liga MX",
      "country": "Mexico",
      "seasons": [
        {
          "year": 2024,
          "start": "2024-07-05",
          "end": "2025-05-24",
          "current": false,
          "coverage": {}
        }
      ]
    }
  ]
}
```

### Sportmonks `probe`

External API:

```text
GET https://api.sportmonks.com/v3/football/leagues/search/Liga%20MX?api_token=SPORTMONKS_API_TOKEN
```

Outputs:

```text
output/historical/sportmonks/liga_mx/leagues-raw.json
output/historical/sportmonks/liga_mx/seasons-summary.json
```

Raw output follows Sportmonks response shape:

```json
{
  "data": [],
  "pagination": {
    "count": 0,
    "per_page": 25,
    "current_page": 1,
    "next_page": null,
    "has_more": false
  }
}
```

Summary output schema:

```json
{
  "generatedAt": "2026-06-18T00:00:00.000Z",
  "provider": "sportmonks",
  "leagueCount": 0,
  "leagues": []
}
```

## Command: `fetch`

Fetches fixtures for one source, league alias, and season. It saves provider raw
fixtures, optional raw statistics, canonical matches, and a coverage summary.

```bash
yarn historical fetch --source api-football --league liga_mx --season 2024 --include fixtures --limit 10
yarn historical fetch --source api-football --league liga_mx --season 2024 --include statistics --limit 5
```

Inputs:

```text
--source   required: api-football | sportmonks
--league   required: liga_mx
--season   required: provider season value, currently 2024 style
--include  optional: fixtures | statistics
--limit    optional: max fixtures to normalize and sample
```

### API-Football `fetch`

The implementation first runs API-Football `probe` and selects the first league
whose name contains `liga mx`, otherwise the first candidate.

For Liga MX, discovered ID:

```text
leagueId=262
```

External APIs:

```text
GET https://v3.football.api-sports.io/fixtures?league=262&season=2024
GET https://v3.football.api-sports.io/fixtures/statistics?fixture={fixtureId}
```

The statistics endpoint is called only when `--include statistics` is present.
With `--limit 5`, statistics are requested for five fixtures.

Outputs:

```text
output/historical/api-football/liga_mx/2024/fixtures-raw.json
output/historical/api-football/liga_mx/2024/statistics-raw.json
output/historical/api-football/liga_mx/2024/matches-canonical.json
output/historical/api-football/liga_mx/2024/coverage-summary.json
```

`fixtures-raw.json` schema:

```json
{
  "get": "fixtures",
  "parameters": {
    "league": "262",
    "season": "2024"
  },
  "results": 241,
  "response": [
    {
      "fixture": {
        "id": 1200000,
        "date": "2024-07-06T01:00:00+00:00",
        "timezone": "UTC",
        "venue": {
          "id": 123,
          "name": "Estadio ...",
          "city": "..."
        },
        "status": {}
      },
      "league": {
        "id": 262,
        "name": "Liga MX",
        "country": "Mexico",
        "season": 2024,
        "round": "Apertura - 1"
      },
      "teams": {
        "home": { "id": 1, "name": "Home" },
        "away": { "id": 2, "name": "Away" }
      },
      "goals": {
        "home": 1,
        "away": 0
      },
      "score": {
        "halftime": { "home": 0, "away": 0 },
        "fulltime": { "home": 1, "away": 0 }
      }
    }
  ]
}
```

`statistics-raw.json` schema:

```json
{
  "1200000": {
    "get": "fixtures/statistics",
    "parameters": {
      "fixture": "1200000"
    },
    "response": [
      {
        "team": { "id": 1, "name": "Home" },
        "statistics": [
          { "type": "Shots on Goal", "value": 5 },
          { "type": "Ball Possession", "value": "54%" }
        ]
      }
    ]
  }
}
```

`matches-canonical.json` schema:

```json
[
  {
    "source": "api-football",
    "sourceMatchId": "1200000",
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
      "name": "Apertura - 1",
      "round": "Apertura - 1",
      "leg": null
    },
    "kickoff": {
      "utc": "2024-07-06T01:00:00+00:00",
      "local": null,
      "timezone": "UTC"
    },
    "venue": {
      "sourceId": "123",
      "name": "Estadio ...",
      "city": "..."
    },
    "homeTeam": {
      "sourceId": "1",
      "name": "Home"
    },
    "awayTeam": {
      "sourceId": "2",
      "name": "Away"
    },
    "score": {
      "halftimeHome": 0,
      "halftimeAway": 0,
      "fulltimeHome": 1,
      "fulltimeAway": 0
    },
    "teamStatistics": {
      "home": {
        "shotsOnGoal": 5,
        "ballPossession": 54
      },
      "away": {}
    },
    "retrievedAt": "2026-06-18T00:00:00.000Z",
    "raw": {
      "provider": "api-football",
      "fixtureId": 1200000,
      "status": {}
    }
  }
]
```

`coverage-summary.json` schema:

```json
{
  "generatedAt": "2026-06-18T00:00:00.000Z",
  "provider": "api-football",
  "league": "liga_mx",
  "leagueId": 262,
  "season": "2024",
  "fixturesCount": 241,
  "canonicalMatchesCount": 5,
  "matchesWithVenueCount": 5,
  "matchesWithHalftimeScoreCount": 5,
  "matchesWithFulltimeScoreCount": 5,
  "matchesWithTeamStatisticsCount": 5,
  "availableStatistics": [
    "ballPossession",
    "cornerKicks",
    "fouls",
    "shotsOnGoal"
  ],
  "statisticsRequestCount": 5,
  "estimatedRequestsForBackfill": 246,
  "knownLimitations": []
}
```

### Sportmonks `fetch`

Sportmonks fetch currently depends on `probeSportmonks` finding a Liga MX
candidate. With the current token and search endpoint, that returns zero
candidates, so Sportmonks fixture fetch is not yet proven.

Intended external APIs:

```text
GET https://api.sportmonks.com/v3/football/leagues/search/Liga%20MX?api_token=SPORTMONKS_API_TOKEN
GET https://api.sportmonks.com/v3/football/fixtures?api_token=SPORTMONKS_API_TOKEN&filters=fixtureLeagues:{leagueId};fixtureSeasons:{season}&include=participants;league;season;venue
```

With statistics:

```text
GET https://api.sportmonks.com/v3/football/fixtures?api_token=SPORTMONKS_API_TOKEN&filters=fixtureLeagues:{leagueId};fixtureSeasons:{season}&include=participants;league;season;venue;statistics.type
```

Outputs follow the same paths:

```text
output/historical/sportmonks/liga_mx/2024/fixtures-raw.json
output/historical/sportmonks/liga_mx/2024/matches-canonical.json
output/historical/sportmonks/liga_mx/2024/coverage-summary.json
```

## Command: `coverage`

Reads saved provider `coverage-summary.json` files and combines them into one
comparison document. This command does not call external APIs.

```bash
yarn historical coverage --league liga_mx --seasons 2024
```

Inputs:

```text
--league   required: liga_mx
--seasons  required: comma-separated season list, e.g. 2023,2024,2025
```

Reads:

```text
output/historical/api-football/liga_mx/{season}/coverage-summary.json
output/historical/sportmonks/liga_mx/{season}/coverage-summary.json
```

Output:

```text
output/historical/coverage-comparison-liga_mx.json
```

Output schema:

```json
{
  "generatedAt": "2026-06-18T00:00:00.000Z",
  "providerCount": 1,
  "summaries": [
    {
      "generatedAt": "2026-06-18T00:00:00.000Z",
      "provider": "api-football",
      "league": "liga_mx",
      "leagueId": 262,
      "season": "2024",
      "fixturesCount": 241,
      "canonicalMatchesCount": 5,
      "matchesWithVenueCount": 5,
      "matchesWithHalftimeScoreCount": 5,
      "matchesWithFulltimeScoreCount": 5,
      "matchesWithTeamStatisticsCount": 5,
      "availableStatistics": [],
      "statisticsRequestCount": 5,
      "estimatedRequestsForBackfill": 246,
      "knownLimitations": []
    }
  ]
}
```

## Command: `backfill`

Placeholder only. It intentionally fails until provider coverage has been
evaluated.

```bash
yarn historical backfill --source api-football --league liga_mx --seasons 2023,2024,2025
```

Current behavior:

```text
Backfill is intentionally not implemented yet. Run probe/fetch/coverage first to choose a provider.
```

## Current Findings

API-Football:

```text
GET /leagues?country=Mexico returned 11 Mexican leagues.
Liga MX is leagueId 262.
Free plan access is confirmed for seasons 2022, 2023, and 2024.
Season 2025 returned a plan error: "Free plans do not have access to this season, try from 2022 to 2024."
Fetch with --include statistics produced canonical matches with team statistics for tested samples in 2022, 2023, and 2024.
The free plan has a per-minute request limit, so larger statistics samples can return HTTP 429.
```

Sportmonks:

```text
GET /leagues with current token returned only Denmark and Scotland leagues.
Country filter Mexico produced 0 normalized leagues.
Liga MX is not currently visible through the implemented Sportmonks endpoints/token.
```

## Paid Plan Notes

API-Football should be re-evaluated with a paid plan if we need:

```text
seasons beyond 2022-2024
higher per-minute request limits
larger backfills with statistics
commercial storage or redistribution rights
```

Sportmonks should be re-evaluated only after confirming:

```text
the selected plan includes Liga MX
which endpoint exposes Mexico competitions
whether historical fixture statistics are included for Liga MX
storage and redistribution rights
```
