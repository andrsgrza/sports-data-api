# AGENTS.md

## Project purpose

This project is a sports odds collection and comparison POC.

The goal is to validate whether we can collect current odds from two types of sources:

1. Aggregator APIs
2. Direct sportsbook fetching

The current working POC compares MLB moneyline odds from:

- Direct sportsbook: Caliente
- Aggregator API: The Odds API

The project does not yet make betting recommendations. It only collects, normalizes, and compares odds.

---

## Current working flows

### Direct sportsbook flow

Source:

```text
Caliente
```

Main file:

```text
src/direct/caliente-category-parser.mjs
```

Example command:

```bash
HEADLESS=false node --env-file=.env src/direct/caliente-category-parser.mjs --category "MLB"
```

Generated files:

```text
output/caliente-category-mlb-events.json
output/caliente-category-mlb-flat.json
output/caliente-category-mlb.png
```

Purpose:

- Open Caliente with Playwright
- Select a category
- Parse events, markets, selections, odds, teams, pitchers, and start times
- Save grouped and flat JSON outputs

Important note:

Caliente may require `HEADLESS=false` because of Cloudflare or browser verification.

---

### Aggregator API flow

Source:

```text
The Odds API
```

Main file:

```text
src/aggregators/the-odds-api.mjs
```

Example command:

```bash
yarn odds-api --sport baseball_mlb --regions us --markets h2h
```

Generated files:

```text
output/the-odds-api-baseball_mlb-raw.json
output/the-odds-api-baseball_mlb-normalized.json
output/the-odds-api-baseball_mlb-bookmakers.json
```

Purpose:

- Fetch events and odds from The Odds API
- Normalize nested event/bookmaker/market/outcome data into flat rows
- Support different sports through CLI arguments

---

### Comparison flow

Main file:

```text
src/comparison/compare-caliente-vs-odds-api.mjs
```

Example command:

```bash
yarn compare:mlb
```

Generated file:

```text
output/comparison-caliente-vs-odds-api-mlb.json
```

Purpose:

- Compare Caliente MLB moneyline odds against The Odds API MLB h2h odds
- Match events by unordered team names and closest start time
- Reject matches above the configured time tolerance
- Compare each selection against the best external bookmaker price

Current matching strategy:

```text
unordered team names + closest commence time
```

Default tolerance:

```text
15 minutes
```

---

## Current data model

### Caliente flat row

One row represents:

```text
Caliente + event + market + selection + price
```

Important fields:

```text
bookmaker
category
capturedAt
eventId
event
teams
startDate
startTime
startDateTime
marketId
rawMarketCode
marketCode
marketName
selectionId
selection
team
pitcher
fractionalOdds
decimalOdds
americanOdds
```

### The Odds API normalized row

One row represents:

```text
bookmaker + event + market + selection + price
```

Important fields:

```text
source
capturedAt
sportKey
eventId
commenceTime
homeTeam
awayTeam
bookmakerKey
bookmaker
bookmakerLastUpdate
market
selection
point
decimalOdds
```

### Comparison output

Important fields:

```text
generatedAt
sourceFiles
matchingConfiguration
summary
opportunities
unmatchedEvents
comparisons
```

Important note:

`opportunities` currently means:

```text
Selections where Caliente has the best or tied price compared with external bookmakers.
```

It does not mean profitable bets or betting recommendations.

---

## What is proven

The following has been validated:

1. Direct odds fetching from Caliente works.
2. API odds fetching from The Odds API works.
3. Caliente MLB moneyline can be compared against The Odds API MLB h2h.
4. Matching by teams alone is not enough.
5. Matching by unordered teams plus closest start time works better.
6. The current comparison script deduplicates bookmakers within the same event and selection.

---

## What is not proven yet

The project does not yet prove:

1. Predictive accuracy
2. Expected value
3. Profitable betting strategy
4. Historical backtesting
5. Long-term stable scraping
6. Automated production-grade collection
7. Legal or compliance readiness

---

## Do not break

Avoid changing these files without tests or manual validation:

```text
src/direct/caliente-category-parser.mjs
src/aggregators/the-odds-api.mjs
src/comparison/compare-caliente-vs-odds-api.mjs
```

If refactoring, preserve current CLI behavior and output file names unless intentionally migrating them.

---

## Recommended next steps

1. Add a second aggregator API.
2. Add a second direct sportsbook parser, likely Codere México.
3. Move shared normalization logic into reusable modules.
4. Save snapshots into a database or timestamped storage.
5. Add schema validation.
6. Add tests using saved fixture JSON files.
7. Rename `opportunities` to a clearer term such as `calienteBestPriceSelections`.
8. Add multi-market comparison beyond MLB moneyline.
9. Add historical backtesting later.
10. Only after historical data exists, build a predictive model.

---

## Cleanup guidance

Before deleting files:

1. Identify whether the file is used by a package script.
2. Identify whether the file is imported by another file.
3. Move uncertain files into `src/archive/` instead of deleting them.
4. Commit before and after cleanup.
5. Run the full demo flow after cleanup.

Minimum validation commands:

```bash
HEADLESS=false node --env-file=.env src/direct/caliente-category-parser.mjs --category "MLB"

yarn odds-api --sport baseball_mlb --regions us --markets h2h

yarn compare:mlb

cat output/comparison-caliente-vs-odds-api-mlb.json | jq '{ matchingConfiguration, summary }'
```
