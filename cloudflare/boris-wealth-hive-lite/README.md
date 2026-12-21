# BORIS WEALTH HIVE LITE — Dashboard

Standalone Cloudflare Worker dashboard for Kraken public BTC/USD and ETH/USD monitoring.

- Dashboard: served by the Worker at `/`
- API: `/api/status` and throttled `/api/refresh`
- Scheduled scan: every 3 hours at minute 17 UTC
- Storage: dedicated Cloudflare KV namespace binding `STATE`
- Data source: public Kraken Ticker and hourly OHLC endpoints
- Indicators: EMA20, EMA50, RSI14
- No Telegram, email, Kraken private API key, paid AI, trading, leverage, or withdrawal permissions.

The deployed Worker is `boris-wealth-hive-lite`. Its KV namespace is dedicated to this project and does not touch ANTA HIVE.

All signals are informational only. The user's declared capital is 0 USD, so the dashboard displays 0 USD available and 0 USD committed. No trade is ever submitted.
