/**
 * Kraken public API client — READ ONLY.
 * No API keys and no order-placement endpoints are used.
 */
const KRAKEN_PUBLIC = "https://api.kraken.com/0/public";
export interface KrakenMeta {
  origin: "kraken-public";
  fetchedAt: string;
  freshnessMs: number;
  endpoint: string;
}
export interface KrakenResponse<T> {
  error: string[];
  result: T;
  meta: KrakenMeta;
}
export interface AssetPairInfo {
  altname: string;
  wsname?: string;
  base: string;
  quote: string;
  pair_decimals: number;
  lot_decimals: number;
  ordermin?: string;
  costmin?: string;
  tick_size?: string;
  status?: string;
}
export interface TickerInfo {
  a: [string, string, string];
  b: [string, string, string];
  c: [string, string];
  v: [string, string];
  p: [string, string];
  t: [number, number];
  l: [string, string];
  h: [string, string];
  o: string;
}
async function publicGet<T>(
  endpoint: string,
  params: Record<string, string> = {},
): Promise<KrakenResponse<T>> {
  const start = Date.now();
  const qs = new URLSearchParams(params).toString();
  const url = `${KRAKEN_PUBLIC}/${endpoint}${qs ? `?${qs}` : ""}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json", "User-Agent": "BorisWealthHive/0.1" },
  });
  if (!res.ok) throw new Error(`Kraken HTTP ${res.status} on ${endpoint}`);
  const json = (await res.json()) as { error: string[]; result: T };
  if (json.error?.length)
    throw new Error(`Kraken API error on ${endpoint}: ${json.error.join("; ")}`);
  return {
    error: json.error ?? [],
    result: json.result,
    meta: {
      origin: "kraken-public",
      fetchedAt: new Date().toISOString(),
      freshnessMs: Date.now() - start,
      endpoint,
    },
  };
}
export async function getSystemStatus() {
  return publicGet<{ status: string; timestamp: string }>("SystemStatus");
}
export async function getAssetPairs(pair?: string) {
  return publicGet<Record<string, AssetPairInfo>>("AssetPairs", pair ? { pair } : {});
}
export async function getTicker(pair: string) {
  return publicGet<Record<string, TickerInfo>>("Ticker", { pair });
}
export async function getOHLC(pair: string, interval = 1440, since?: number) {
  const params: Record<string, string> = { pair, interval: String(interval) };
  if (since != null) params.since = String(since);
  return publicGet<Record<string, unknown>>("OHLC", params);
}
export async function getDepth(pair: string, count = 10) {
  return publicGet("Depth", { pair, count: String(count) });
}
export async function resolvePair(humanPair: string) {
  const normalized = humanPair.replace("/", "").toUpperCase().replace("BTC", "XBT");
  const { result, meta } = await getAssetPairs(normalized);
  const keys = Object.keys(result);
  if (!keys.length) return null;
  return { krakenPair: keys[0], info: result[keys[0]], meta };
}
export async function getMarketSnapshot(pair: string) {
  const resolved = await resolvePair(pair);
  if (!resolved) throw new Error(`Unknown or unavailable Kraken pair: ${pair}`);
  const { result, meta } = await getTicker(resolved.krakenPair);
  const ticker = result[resolved.krakenPair];
  if (
    !ticker ||
    !Array.isArray(ticker.a) ||
    !Array.isArray(ticker.b) ||
    !Array.isArray(ticker.c) ||
    !Array.isArray(ticker.v) ||
    !Array.isArray(ticker.h) ||
    !Array.isArray(ticker.l)
  ) {
    throw new Error(`Incomplete ticker data for ${resolved.krakenPair}`);
  }
  const last = Number(ticker.c[0]);
  const bid = Number(ticker.b[0]);
  const ask = Number(ticker.a[0]);
  const volume24h = Number(ticker.v[1]);
  const high24h = Number(ticker.h[1]);
  const low24h = Number(ticker.l[1]);
  if (
    ![last, bid, ask].every(Number.isFinite) ||
    last <= 0 ||
    bid <= 0 ||
    ask <= 0 ||
    ask < bid ||
    ![volume24h, high24h, low24h].every(Number.isFinite) ||
    volume24h < 0 ||
    low24h <= 0 ||
    high24h < low24h
  ) {
    throw new Error("Invalid Kraken ticker values");
  }
  return {
    pair: resolved.krakenPair,
    last,
    bid,
    ask,
    spreadPct: ((ask - bid) / last) * 100,
    volume24h,
    high24h,
    low24h,
    ordermin: resolved.info.ordermin ? Number(resolved.info.ordermin) : null,
    costmin: resolved.info.costmin ? Number(resolved.info.costmin) : null,
    status: resolved.info.status ?? null,
    meta,
  };
}

export interface KrakenCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  vwap: number;
  volume: number;
  count: number;
}

/**
 * Returns closed candles only. Kraken's final OHLC row is the current,
 * still-forming candle and must not be used as a completed observation.
 */
export async function getClosedCandles(
  pair: string,
  interval = 1440,
  limit = 120,
): Promise<KrakenCandle[]> {
  if (!Number.isInteger(interval) || interval <= 0) {
    throw new Error("Kraken OHLC interval must be a positive integer");
  }
  if (!Number.isInteger(limit) || limit < 51 || limit > 720) {
    throw new Error("Kraken OHLC limit must be between 51 and 720 candles");
  }

  const resolved = await resolvePair(pair);
  if (!resolved) throw new Error(`Unknown or unavailable Kraken pair: ${pair}`);

  const { result } = await getOHLC(resolved.krakenPair, interval);
  const raw = result[resolved.krakenPair];
  if (!Array.isArray(raw) || raw.length < 2) {
    throw new Error(`Insufficient OHLC data for ${resolved.krakenPair}`);
  }

  const closedRows = raw.slice(0, -1).slice(-limit);
  const candles = closedRows.map((value) => {
    if (!Array.isArray(value) || value.length < 8) {
      throw new Error(`Malformed OHLC row for ${resolved.krakenPair}`);
    }
    const [time, open, high, low, close, vwap, volume, count] = value.map(Number);
    if (![time, open, high, low, close, vwap, volume, count].every(Number.isFinite)) {
      throw new Error(`Non-numeric OHLC row for ${resolved.krakenPair}`);
    }
    return { time, open, high, low, close, vwap, volume, count };
  });

  const latest = candles[candles.length - 1];
  const ageSeconds = Date.now() / 1000 - latest.time;
  if (ageSeconds < 0 || ageSeconds > interval * 60 * 2.5) {
    throw new Error(`Stale Kraken OHLC data for ${resolved.krakenPair}`);
  }
  return candles;
}
