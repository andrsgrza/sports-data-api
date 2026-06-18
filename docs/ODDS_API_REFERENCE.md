# Odds API Reference

This document describes the current odds CLI implemented in `src/odds/cli.mjs`.

Use this CLI for current odds collection and comparison. Use
`yarn historical ...` for historical match results and statistics.

## Environment

The odds CLI and source collectors read configuration from `.env`.

```text
THE_ODDS_API_KEY=
THE_ODDS_API_SPORT=baseball_mlb
THE_ODDS_API_REGIONS=us
THE_ODDS_API_MARKETS=h2h

CALIENTE_URL=https://sports.caliente.mx/es_MX/Apuestas-Deportivas
CALIENTE_WAIT_AFTER_PAGE_LOAD_MS=15000
CALIENTE_WAIT_AFTER_EXPANSION_MS=3000
CALIENTE_WAIT_AFTER_TAB_CLICK_MS=2000
CALIENTE_TIMEZONE_OFFSET=-06:00
HEADLESS=true
```

No provider key is written to any output file.

## Supported Sources

```text
caliente       direct sportsbook
the-odds-api   aggregator API
```

## Supported Sports

```text
baseball_mlb
```

The unified odds CLI maps `baseball_mlb` to Caliente category `MLB`.

## Command: `help`

Shows available commands and examples.

```bash
yarn odds help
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

## Command: `fetch`

Fetches current odds from one supported source and writes provider outputs plus
canonical odds rows.

```bash
HEADLESS=false yarn odds fetch --source caliente --sport baseball_mlb
yarn odds fetch --source the-odds-api --sport baseball_mlb --regions us --markets h2h
```

Inputs:

```text
--source   required: caliente | the-odds-api
--sport    required: baseball_mlb
--regions  optional for the-odds-api, default us
--markets  optional for the-odds-api, default h2h
```

### Caliente `fetch`

Source type:

```text
direct sportsbook scraper
```

Internal command:

```bash
node --env-file=.env src/direct/caliente-category-parser.mjs --category "MLB"
```

External target:

```text
GET/navigation https://sports.caliente.mx/es_MX/Apuestas-Deportivas
```

Implementation notes:

- Uses Playwright.
- May require `HEADLESS=false` because Caliente can show browser verification.
- The CLI maps `--sport baseball_mlb` to Caliente category `MLB`.

Provider outputs:

```text
output/caliente-category-mlb-events.json
output/caliente-category-mlb-flat.json
output/caliente-category-mlb-canonical.json
output/caliente-category-mlb.png
```

`events.json` schema:

```json
[
  {
    "bookmaker": "Caliente",
    "category": "MLB",
    "eventId": 12345,
    "event": "Team A vs Team B",
    "teams": ["Team A", "Team B"],
    "startDate": "18 Jun",
    "startTime": "19:10",
    "capturedAt": "2026-06-18T00:00:00.000Z",
    "startDateTime": "2026-06-18T19:10:00-06:00",
    "markets": [
      {
        "marketId": 67890,
        "rawMarketCode": "HHTT",
        "marketCode": "MONEYLINE",
        "marketName": "A Ganar",
        "selections": [
          {
            "selectionId": 11111,
            "selection": "Team A",
            "team": "Team A",
            "pitcher": "Pitcher Name",
            "fractionalOdds": "10/11",
            "decimalOdds": "1.91",
            "americanOdds": "-110"
          }
        ]
      }
    ]
  }
]
```

`flat.json` schema:

```json
[
  {
    "bookmaker": "Caliente",
    "category": "MLB",
    "capturedAt": "2026-06-18T00:00:00.000Z",
    "eventId": 12345,
    "event": "Team A vs Team B",
    "teams": ["Team A", "Team B"],
    "startDate": "18 Jun",
    "startTime": "19:10",
    "startDateTime": "2026-06-18T19:10:00-06:00",
    "marketId": 67890,
    "rawMarketCode": "HHTT",
    "marketCode": "MONEYLINE",
    "marketName": "A Ganar",
    "selectionId": 11111,
    "selection": "Team A",
    "team": "Team A",
    "pitcher": "Pitcher Name",
    "fractionalOdds": "10/11",
    "decimalOdds": "1.91",
    "americanOdds": "-110"
  }
]
```

`canonical.json` schema:

```json
[
  {
    "source": "direct",
    "providerKey": "caliente",
    "bookmakerKey": "caliente",
    "bookmakerName": "Caliente",
    "capturedAt": "2026-06-18T00:00:00.000Z",
    "sportKey": "baseball_mlb",
    "leagueKey": "mlb",
    "eventId": "12345",
    "eventName": "Team A vs Team B",
    "homeTeam": null,
    "awayTeam": null,
    "teams": ["Team A", "Team B"],
    "commenceTime": "2026-06-18T19:10:00-06:00",
    "marketKey": "moneyline",
    "marketName": "Moneyline",
    "selectionKey": "team a",
    "selectionName": "Team A",
    "participantName": "Team A",
    "point": null,
    "decimalOdds": 1.91,
    "americanOdds": "-110",
    "raw": {
      "category": "MLB",
      "eventId": 12345,
      "marketId": 67890,
      "rawMarketCode": "HHTT",
      "marketCode": "MONEYLINE",
      "selectionId": 11111,
      "pitcher": "Pitcher Name",
      "startDate": "18 Jun",
      "startTime": "19:10"
    }
  }
]
```

`png` output:

```text
Playwright full-page screenshot for manual verification.
```

### The Odds API `fetch`

Source type:

```text
aggregator API
```

Internal command:

```bash
node --env-file=.env src/aggregators/the-odds-api.mjs --sport baseball_mlb --regions us --markets h2h
```

External APIs:

```text
GET https://api.the-odds-api.com/v4/sports/?apiKey=THE_ODDS_API_KEY&all=true
GET https://api.the-odds-api.com/v4/sports/baseball_mlb/odds/?apiKey=THE_ODDS_API_KEY&regions=us&markets=h2h&oddsFormat=decimal&dateFormat=iso
```

Inputs:

```text
--sport    provider sport key, currently baseball_mlb
--regions  provider region list, e.g. us
--markets  provider market list, e.g. h2h
```

Provider outputs:

```text
output/the-odds-api-baseball_mlb-sport-check.json
output/the-odds-api-baseball_mlb-raw.json
output/the-odds-api-baseball_mlb-normalized.json
output/the-odds-api-baseball_mlb-canonical.json
output/the-odds-api-baseball_mlb-bookmakers.json
```

`sport-check.json` schema:

```json
{
  "capturedAt": "2026-06-18T00:00:00.000Z",
  "requestedSportKey": "baseball_mlb",
  "found": true,
  "sport": {
    "key": "baseball_mlb",
    "group": "Baseball",
    "title": "MLB",
    "active": true,
    "has_outrights": false
  },
  "quota": {
    "requestsRemaining": "490",
    "requestsUsed": "10",
    "requestsLast": "1"
  }
}
```

`raw.json` schema:

```json
[
  {
    "id": "event-id",
    "sport_key": "baseball_mlb",
    "sport_title": "MLB",
    "commence_time": "2026-06-18T23:10:00Z",
    "home_team": "Team A",
    "away_team": "Team B",
    "bookmakers": [
      {
        "key": "draftkings",
        "title": "DraftKings",
        "last_update": "2026-06-18T00:00:00Z",
        "markets": [
          {
            "key": "h2h",
            "last_update": "2026-06-18T00:00:00Z",
            "outcomes": [
              {
                "name": "Team A",
                "price": 1.91
              }
            ]
          }
        ]
      }
    ]
  }
]
```

`normalized.json` schema:

```json
[
  {
    "source": "the-odds-api",
    "capturedAt": "2026-06-18T00:00:00.000Z",
    "sportKey": "baseball_mlb",
    "eventId": "event-id",
    "commenceTime": "2026-06-18T23:10:00Z",
    "homeTeam": "Team A",
    "awayTeam": "Team B",
    "bookmakerKey": "draftkings",
    "bookmaker": "DraftKings",
    "bookmakerLastUpdate": "2026-06-18T00:00:00Z",
    "market": "h2h",
    "selection": "Team A",
    "point": null,
    "decimalOdds": 1.91
  }
]
```

`canonical.json` schema:

```json
[
  {
    "source": "aggregator",
    "providerKey": "the-odds-api",
    "bookmakerKey": "draftkings",
    "bookmakerName": "DraftKings",
    "capturedAt": "2026-06-18T00:00:00.000Z",
    "sportKey": "baseball_mlb",
    "leagueKey": "mlb",
    "eventId": "event-id",
    "eventName": "Team B vs Team A",
    "homeTeam": "Team A",
    "awayTeam": "Team B",
    "teams": ["Team A", "Team B"],
    "commenceTime": "2026-06-18T23:10:00Z",
    "marketKey": "moneyline",
    "marketName": "Moneyline",
    "selectionKey": "team a",
    "selectionName": "Team A",
    "participantName": "Team A",
    "point": null,
    "decimalOdds": 1.91,
    "americanOdds": null,
    "raw": {
      "eventId": "event-id",
      "bookmakerKey": "draftkings",
      "bookmakerLastUpdate": "2026-06-18T00:00:00Z",
      "market": "h2h"
    }
  }
]
```

`bookmakers.json` schema:

```json
{
  "capturedAt": "2026-06-18T00:00:00.000Z",
  "sport": {
    "key": "baseball_mlb",
    "title": "MLB"
  },
  "regions": "us",
  "markets": "h2h",
  "eventCount": 9,
  "normalizedRowCount": 162,
  "bookmakerCount": 9,
  "bookmakers": ["DraftKings", "FanDuel"],
  "quota": {
    "requestsRemaining": "490",
    "requestsUsed": "10",
    "requestsLast": "1"
  }
}
```

## Command: `compare`

Compares canonical outputs from one direct sportsbook and one external
aggregator source.

```bash
yarn odds compare --direct caliente --external the-odds-api --sport baseball_mlb
```

Inputs:

```text
--direct    required: caliente
--external  required: the-odds-api
--sport     required: baseball_mlb
--output    optional: output path, default output/comparison-canonical-mlb.json
--max-time-difference-minutes optional: default 15
```

Internal command:

```bash
node src/comparison/compare-canonical-mlb.mjs \
  --direct output/caliente-category-mlb-canonical.json \
  --external output/the-odds-api-baseball_mlb-canonical.json \
  --output output/comparison-canonical-mlb.json
```

Reads:

```text
output/caliente-category-mlb-canonical.json
output/the-odds-api-baseball_mlb-canonical.json
```

Output:

```text
output/comparison-canonical-mlb.json
```

Comparison behavior:

```text
filter Caliente rows to providerKey=caliente and marketKey=moneyline
filter external rows to marketKey=moneyline
match events by unordered normalized team names plus closest commence time
reject matches above max time tolerance
compare each Caliente selection against best external bookmaker price
```

Output schema:

```json
{
  "generatedAt": "2026-06-18T00:00:00.000Z",
  "sourceFiles": {
    "direct": "output/caliente-category-mlb-canonical.json",
    "external": "output/the-odds-api-baseball_mlb-canonical.json"
  },
  "matchingConfiguration": {
    "maxTimeDifferenceMinutes": 15,
    "strategy": "canonical unordered team names + closest commence time"
  },
  "summary": {
    "calienteMoneylineRows": 18,
    "oddsApiH2hRows": 162,
    "calienteEvents": 9,
    "oddsApiEvents": 9,
    "matchedEvents": 9,
    "unmatchedEvents": 0,
    "calienteBestPriceSelections": 0
  },
  "opportunities": [
    {
      "event": "Team A vs Team B",
      "calienteEventId": "12345",
      "oddsApiEventId": "event-id",
      "team": "Team A",
      "calienteDecimalOdds": 1.91,
      "bestExternalBookmaker": "DraftKings",
      "bestExternalDecimalOdds": 1.9,
      "differenceVsBestExternal": 0.01
    }
  ],
  "unmatchedEvents": [],
  "comparisons": [
    {
      "status": "MATCHED",
      "calienteEvent": "Team A vs Team B",
      "calienteEventId": "12345",
      "oddsApiEvent": "Team B vs Team A",
      "oddsApiEventId": "event-id",
      "calienteStartDateTime": "2026-06-18T19:10:00-06:00",
      "oddsApiCommenceTime": "2026-06-18T23:10:00Z",
      "timeDifferenceMinutes": 0,
      "matchingCandidatesForSameTeams": 1,
      "selections": []
    }
  ]
}
```

`opportunities` is a legacy field name. It means Caliente has the best or tied
price versus external bookmakers. It does not mean profitable bets or betting
recommendations.

## Compatibility Commands

These commands remain valid:

```bash
HEADLESS=false node --env-file=.env src/direct/caliente-category-parser.mjs --category "MLB"
yarn odds-api --sport baseball_mlb --regions us --markets h2h
yarn compare:mlb
yarn compare:mlb:canonical
```

## Current Findings

Validated MLB flow:

```text
Caliente canonical rows: 54
The Odds API canonical rows: 162
Legacy comparison matched events: 9
Canonical comparison matched events: 9
Canonical summary matched legacy summary.
```

Operational limitations:

```text
Caliente may require HEADLESS=false due to browser verification.
Playwright browser install may be required before first run.
The Odds API usage consumes API quota and records quota headers in output metadata.
```
