# BORIS WEALTH HIVE — Market Intelligence Dashboard

Professional, responsive market-monitoring terminal served by the dedicated Cloudflare Worker `boris-wealth-hive-lite`.

## Features

- Interactive Japanese candlestick chart with real Kraken OHLC data.
- Timeframes: 1m, 5m, 15m, 30m, 1h, 4h and 1D.
- Volume histogram, EMA20, EMA50 and RSI14.
- Watchlists separated into crypto, tokenized equities (xStocks) and ETFs.
- Crypto watchlist: BTC, ETH, SOL, XRP, ADA, DOGE, LINK, LTC, DOT, AVAX, BCH, XLM, AAVE and UNI.
- xStocks / ETF watchlist includes TSLAx, AAPLx, NVDAx, GOOGLx, AMZNx, MSFTx, SPYx, QQQx, GLDx and COINx.
- Live watchlist quotes only appear when the instrument is detected in Kraken's public AssetPairs API.
- No simulated prices or candles for instruments without a verified Kraken market.
- Mobile responsive layout, search, category filters and refresh.

## Endpoints

- `/` — dashboard
- `/api/markets` — Kraken market availability and watchlist quotes
- `/api/chart?asset=BTC&interval=60` — OHLC candles and indicators
- `/health` — health check

## Infrastructure

- Cloudflare Worker: `boris-wealth-hive-lite`
- Dedicated KV binding: `STATE` → `BORIS_WEALTH_HIVE_LITE_DATA`
- Cron: every 3 hours at minute 17 UTC
- Data provider: Kraken public REST API
- Chart renderer: Lightweight Charts
- Market metadata cache: 10 minutes; watchlist quote cache: 60 seconds

## Safety and limitations

- Read-only. No Kraken private API key, no orders, no leverage, no margin, no withdrawals.
- Technical indicators are informational, not personalized investment advice or guaranteed signals.
- xStocks are tokenized instruments, not direct ownership of the underlying shares. Trading eligibility depends on Kraken's country and account rules.
- A listed watchlist entry is not proof that Kraken offers the market in the user's region; actual trading access must be checked in the user's verified account.
- Capital declared in the dashboard remains 0 USD until explicitly updated by the user.
- This Worker and its KV namespace are separate from ANTA HIVE.
