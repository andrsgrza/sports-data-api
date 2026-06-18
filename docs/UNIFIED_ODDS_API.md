# Unified Odds API

This project currently has one aggregator source and one direct sportsbook
source:

- Aggregator: The Odds API, implemented in `src/aggregators/the-odds-api.mjs`
- Direct sportsbook: Caliente, implemented in `src/direct/caliente-category-parser.mjs`

The unified odds API keeps provider collection separate from provider
normalization and comparison. Each source can keep its raw/provider-specific
outputs, but it should also emit canonical rows that downstream comparison code
can consume without knowing the original source shape.

For command-by-command API details, external endpoints, output locations, and
output schemas, see `docs/ODDS_API_REFERENCE.md`.

## Unified CLI

Use `yarn odds` as the preferred interface for fetching and comparing odds.

```bash
yarn odds help
```

Fetch from any supported source:

```bash
HEADLESS=false yarn odds fetch --source caliente --sport baseball_mlb
yarn odds fetch --source the-odds-api --sport baseball_mlb --regions us --markets h2h
```

Compare canonical outputs:

```bash
yarn odds compare --direct caliente --external the-odds-api --sport baseball_mlb
```

Initial supported sources:

```text
caliente       direct sportsbook
the-odds-api   aggregator API
```

Initial supported sport:

```text
baseball_mlb
```

The unified CLI is an orchestrator. It calls the existing proven source scripts
and canonical comparison entrypoint, so existing commands remain valid while new
sources can be added through the source registry in `src/odds/cli.mjs`.

## Existing Contracts

### Caliente Direct Parser

Input:

```bash
HEADLESS=false yarn odds fetch --source caliente --sport baseball_mlb
```

Compatibility command:

```bash
HEADLESS=false node --env-file=.env src/direct/caliente-category-parser.mjs --category "MLB"
```

Provider outputs:

```text
output/caliente-category-mlb-events.json
output/caliente-category-mlb-flat.json
output/caliente-category-mlb.png
```

Canonical output:

```text
output/caliente-category-mlb-canonical.json
```

### The Odds API Aggregator

Input:

```bash
yarn odds fetch --source the-odds-api --sport baseball_mlb --regions us --markets h2h
```

Compatibility command:

```bash
yarn odds-api --sport baseball_mlb --regions us --markets h2h
```

Provider outputs:

```text
output/the-odds-api-baseball_mlb-sport-check.json
output/the-odds-api-baseball_mlb-raw.json
output/the-odds-api-baseball_mlb-normalized.json
output/the-odds-api-baseball_mlb-bookmakers.json
```

Canonical output:

```text
output/the-odds-api-baseball_mlb-canonical.json
```

## Canonical Row

One canonical row represents one bookmaker price for one event, market, and
selection.

```json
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
    "eventId": 12345,
    "marketId": 67890,
    "selectionId": 11111
  }
}
```

Required comparison fields:

```text
source
providerKey
bookmakerKey
bookmakerName
eventId
teams
commenceTime
marketKey
selectionKey
selectionName
decimalOdds
```

Provider adapters may keep extra provider references under `raw`, but comparison
must not depend on source-specific fields outside the canonical contract.

## Comparison Contract

Canonical comparison reads canonical rows from one direct sportsbook and one or
more external bookmaker sources.

Current MLB behavior:

- Filter Caliente rows to `providerKey=caliente` and `marketKey=moneyline`
- Filter external rows to `marketKey=moneyline`
- Match events by unordered normalized team names plus closest start time
- Reject matches above the configured time tolerance
- Compare each Caliente selection against the best external bookmaker price

The canonical comparison output keeps the existing comparison meaning, including
`opportunities` as the legacy field for selections where Caliente is best or
tied versus external bookmakers.

Current canonical comparison command:

```bash
yarn odds compare --direct caliente --external the-odds-api --sport baseball_mlb
```

## Adding A Future Source

A future source needs two pieces:

1. A collector that writes raw or provider-specific normalized output.
2. An adapter that converts that output to canonical rows.

Aggregators should emit one canonical row per bookmaker outcome. Direct
sportsbooks should use the sportsbook as both `providerKey` and `bookmakerKey`.
