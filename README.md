# Sports Data API

Sports odds collection and comparison POC.

The current proven flow compares MLB moneyline odds from Caliente against MLB
`h2h` odds from The Odds API. The project collects, normalizes, and compares
current odds only. It does not make betting recommendations or run a predictive
model.

## Install

```bash
yarn install
yarn playwright install chromium
cp .env.example .env
```

Add `THE_ODDS_API_KEY` to `.env`.

## Proven MLB Flow

### 1. Fetch Caliente MLB Odds

```bash
HEADLESS=false yarn odds fetch --source caliente --sport baseball_mlb
```

Generated files:

```text
output/caliente-category-mlb-events.json
output/caliente-category-mlb-flat.json
output/caliente-category-mlb-canonical.json
output/caliente-category-mlb.png
```

Caliente may require `HEADLESS=false` because of browser verification.

### 2. Fetch The Odds API MLB Odds

```bash
yarn odds fetch --source the-odds-api --sport baseball_mlb --regions us --markets h2h
```

Generated files:

```text
output/the-odds-api-baseball_mlb-sport-check.json
output/the-odds-api-baseball_mlb-raw.json
output/the-odds-api-baseball_mlb-normalized.json
output/the-odds-api-baseball_mlb-canonical.json
output/the-odds-api-baseball_mlb-bookmakers.json
```

The script validates the requested sport through `/v4/sports/?all=true`, then
fetches odds and saves normalized rows plus bookmaker metadata.

### 3. Compare Canonical Odds

```bash
yarn odds compare --direct caliente --external the-odds-api --sport baseball_mlb
```

Generated file:

```text
output/comparison-canonical-mlb.json
```

Matching uses unordered team names plus the closest commence time, with a
default tolerance of 15 minutes. The `opportunities` output field is retained
for schema stability and currently means selections where Caliente has the best
or tied price versus external bookmakers.

The legacy comparison command is still available for parity checks:

```bash
yarn compare:mlb
```

Generated file:

```text
output/comparison-caliente-vs-odds-api-mlb.json
```

See `docs/UNIFIED_ODDS_API.md` for the canonical row contract used by current
and future sources.

## Package Scripts

```bash
yarn odds help
yarn odds fetch --source caliente --sport baseball_mlb
yarn odds fetch --source the-odds-api --sport baseball_mlb --regions us --markets h2h
yarn odds compare --direct caliente --external the-odds-api --sport baseball_mlb
yarn caliente --category "MLB"
yarn caliente:mlb
yarn caliente:list
yarn odds-api --sport baseball_mlb --regions us --markets h2h
yarn compare:mlb
yarn compare:mlb:canonical
yarn debug:caliente:dom
yarn debug:caliente:tabs --category "MUNDIAL 2026"
yarn debug:codere
```

Debug discovery scripts live in `src/direct/debug/`. Older parser snapshots were
removed from the working tree; use git history if they are needed later.

## Project Notes

Generated output belongs in `output/` and is ignored by git. Local secrets belong
in `.env`, which is also ignored by git. Keep `.env.example` updated when adding
new required configuration.
