# Sports Data API

This version separates validation from parsing.

## Install

```bash
yarn install
yarn playwright install chromium
cp .env.example .env
```

Add `THE_ODDS_API_KEY` to `.env`.

## The Odds API

```bash
yarn odds-api
```

The script first calls `/v4/sports/?all=true` to verify the Liga MX key and its active state. It then requests odds and saves quota headers.

## Caliente

```bash
yarn caliente
```

This uses Playwright and preserves rendered HTML, text, screenshot, network JSON, and parsed outrights.

## Codere discovery

```bash
yarn codere:discover
```

This preserves rendered HTML, screenshot, network JSON, and candidate Liga MX / Mexico links. The initial discovery page is not treated as a completed parser.
