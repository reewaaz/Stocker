# Stocker

**Nepal market intelligence in your pocket.** A mobile-first, offline-capable NEPSE dashboard: what moved, why it moved, which names screen well, and what a probabilistic forecast honestly looks like.

**Live app → [reewaaz.github.io/Stocker](https://reewaaz.github.io/Stocker/)**

> Educational research, not investment advice. Every screen says so, every number carries a date.

![Today](assets/preview-today.png)

## What is inside

| Tab | What it answers |
| --- | --- |
| **Today** | Index level, regime read, breadth, turnover, sector heatmap, movers, your watchlist |
| **Market** | Index chart over 1M–5Y, trend structure, sector rotation, 23 years of seasonality, macro drivers |
| **Picks** | Ranked short-term trades, long-term holdings, and an explicit avoid list |
| **Screener** | All covered stocks, searchable and sortable by score, return, P/E, yield, market cap |
| **Forecast** | p10/p50/p90 index ranges, regime signals, and a walk-forward trend-rule backtest |
| **Learn** | Position sizing calculator, real costs, scoring transparency, glossary, sources |

Tap any stock anywhere for a bottom sheet with its 5-year price path, factor scores, key fundamentals, scenario band and a mechanical risk plan.

## How the scores work

Every input is converted to a percentile inside the listed universe, then blended. Missing inputs are dropped and the remaining weights renormalised, so a data gap never silently becomes a zero.

**Short term** — momentum 30 · trend 20 · liquidity 20 · setup 15 · risk 15

**Long term** — valuation 30 · quality 25 · dividend 15 · growth 15 · balance sheet 15

Penalty flags (very expensive, loss-making, high NPL, one-month spike) sit outside the score so they stay visible. A score of 80 means “top quintile on these factors”, not “will go up”.

## How the forecast works

- Volatility is blended across 20/60/250-day realised vol.
- Drift is taken from 20/60/120-day momentum and **shrunk 70% toward zero**.
- Horizon returns are bootstrapped from the empirical distribution of the last eight years, volatility-scaled to today.
- Output is p10/p50/p90 plus P(up) — never a single point target.
- The only component with a track record, the 50-day trend rule, is backtested walk-forward against buy-and-hold **with 0.15% switch costs**.

When the edge is not there, the app says so. NEPSE is close to a random walk at short horizons; anybody promising 80% directional accuracy is selling something.

## Data

| Source | Used for | Cadence |
| --- | --- | --- |
| [yonepse](https://github.com/Shubhamnpk/yonepse) | NEPSE index history, sector indices, daily quotes, month-end closes | daily |
| [Nepsedata](https://nepsedata.com) | listed universe, last price, market cap | daily |
| [Nepse Portfolio Tracker](https://nepseportfoliotracker.app) | EPS, P/E, P/B, ROE, NPL, CAR, dividend yield, profit growth | daily |
| [Nepal Rastra Bank](https://www.nrb.org.np), ADB, World Bank | policy rates, T-bills, remittance, inflation, reserves | periodic, hand-checked |

The committed `data/snapshot.json` is the offline baseline. The refresh button in the header merges live quotes from yonepse on top of it. A GitHub Action refreshes the snapshot every trading evening (Sun–Thu, 17:45 NPT) and commits only when something changed.

Known caveats are visible in the app rather than hidden:

- Nepsedata sector pages omit some untraded symbols, so **304 covered names** is not the full listing.
- Tracker EPS is NEPSE-style annualised and may come from a quarterly report; the period is printed on every stock sheet.
- A P/E can be extreme because earnings collapsed, not because the price ran. ADBL is the current example.
- Monthly closes are dividend-unadjusted.

## Run locally

No build step, no framework, no npm install. ES modules and a static server:

```bash
python -m http.server 8123
# open http://127.0.0.1:8123
```

## Refresh the dataset

```bash
pip install -r requirements.txt

python scripts/collect.py --full     # rebuild everything (~3-5 min)
python scripts/collect.py --update   # patch quotes + trailing returns (~1-2 min cold)
python scripts/validate.py           # sanity printout
```

`--full` rebuilds the 61-month per-stock history and the full index series. `--update` refetches only the last two monthly files, the sector pages and the latest fundamentals — designed for the daily Action.

## Structure

```
index.html              single-page shell
css/                    tokens + components (dark terminal theme)
js/
  app.js                router, sheet, events, calculator
  data.js               snapshot load, live merge, derived context
  score.js              percentile scoring, picks, risk plans
  forecast.js           bands, regime, walk-forward backtest
  charts.js             dependency-free SVG charts
  views/                one module per tab + stock sheet
data/
  snapshot.json         committed dataset
  monthly.json          aligned month-end closes (61 per symbol)
  macro.json            sourced macro indicators
  seasonality.json      AD & BS monthly averages
  methodology.json      method, weights, costs, sources
scripts/collect.py      collector (full + update modes)
scripts/validate.py     dataset sanity check
```

## Limits

- No short selling, 10% circuit breakers and thin free float: risk cannot be hedged like in developed markets.
- Political and regulatory shocks can invalidate any signal overnight.
- Backtests are survivorship-biased by construction: delisted names are not in today's universe.
- The stock scores are a transparent ranking heuristic, not a validated alpha model.

## License

MIT. See [LICENSE](LICENSE) and [DISCLAIMER.md](DISCLAIMER.md).
