/**
 * Kraken private read-only account client.
 * This module calls BalanceEx only; it contains no trading/order endpoints.
 * Required API key permission: Funds → Query.
 */
import { createHash, createHmac } from "node:crypto";

const KRAKEN_PRIVATE = "https://api.kraken.com/0/private";
let lastNonce = 0;

interface ExtendedBalanceEntry {
  balance?: string;
  credit?: string;
  credit_used?: string;
  hold_trade?: string;
}

interface BalanceExResponse {
  error: string[];
  result: Record<string, ExtendedBalanceEntry>;
}

function nextNonce(): string {
  lastNonce = Math.max(Date.now() * 1000, lastNonce + 1);
  return String(lastNonce);
}

export function createKrakenSignature(
  path: string,
  nonce: string,
  postData: string,
  apiSecret: string,
): string {
  const payloadHash = createHash("sha256").update(nonce + postData).digest();
  return createHmac("sha512", Buffer.from(apiSecret, "base64"))
    .update(path)
    .update(payloadHash)
    .digest("base64");
}

async function privatePost<T>(
  endpoint: string,
  params: Record<string, string> = {},
): Promise<T> {
  const apiKey = process.env.KRAKEN_API_KEY;
  const apiSecret = process.env.KRAKEN_API_SECRET;
  if (!apiKey || !apiSecret) {
    throw new Error("Kraken private read-only API credentials are not configured");
  }

  const path = `/0/private/${endpoint}`;
  const nonce = nextNonce();
  const postData = new URLSearchParams({ nonce, ...params }).toString();
  const signature = createKrakenSignature(path, nonce, postData, apiSecret);
  const response = await fetch(`${KRAKEN_PRIVATE}/${endpoint}`, {
    method: "POST",
    headers: {
      "API-Key": apiKey,
      "API-Sign": signature,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": "BorisWealthHive/0.1",
    },
    body: postData,
  });

  if (!response.ok) {
    throw new Error(`Kraken private API HTTP ${response.status} on ${endpoint}`);
  }
  const payload = (await response.json()) as { error?: string[]; result?: T };
  if (payload.error?.length) {
    throw new Error(`Kraken private API error: ${payload.error.join("; ")}`);
  }
  if (!payload.result) {
    throw new Error(`Kraken private API returned no result for ${endpoint}`);
  }
  return payload.result;
}

export interface AvailableUsdBalance {
  asset: "ZUSD" | "USD" | null;
  availableUsd: number;
  assetBalances: Record<string, number>;
  fetchedAt: string;
}

/**
 * Reads available USD cash only. Crypto holdings and stablecoins are excluded
 * so their value is never mistaken for immediately available USD capital.
 */
export async function getAvailableUsdBalance(): Promise<AvailableUsdBalance> {
  const balances = await privatePost<BalanceExResponse["result"]>("BalanceEx");
  const asset = balances.ZUSD ? "ZUSD" : balances.USD ? "USD" : null;
  const assetBalances: Record<string, number> = {};
  let availableUsd = 0;

  for (const [symbol, entry] of Object.entries(balances)) {
    const balance = Number(entry.balance ?? 0);
    const credit = Number(entry.credit ?? 0);
    const creditUsed = Number(entry.credit_used ?? 0);
    const held = Number(entry.hold_trade ?? 0);
    if (![balance, credit, creditUsed, held].every(Number.isFinite)) {
      throw new Error(`Kraken returned an invalid balance for ${symbol}`);
    }
    // Ignore all credit fields: the investment rules explicitly prohibit
    // borrowing, so only owned cash/assets count toward capital and exposure.
    const total = balance;
    const available = total - held;
    if (!Number.isFinite(total) || total < 0 || !Number.isFinite(available) || available < 0) {
      throw new Error(`Kraken returned a negative or invalid balance for ${symbol}`);
    }
    assetBalances[symbol] = total;
    if (symbol === asset) availableUsd = available;
  }

  return {
    asset,
    availableUsd: Math.round(availableUsd * 100) / 100,
    assetBalances,
    fetchedAt: new Date().toISOString(),
  };
}


export interface KrakenPairFee {
  fee: string;
  minfee?: string;
  maxfee?: string;
  nextfee?: string | null;
}

/**
 * Returns the account-specific taker fee for a pair, expressed in percent.
 * This is the conservative fee assumption for a marketable order.
 */
export async function getTakerFeePct(pair: string): Promise<number> {
  if (!pair.trim()) throw new Error("Kraken pair is required to retrieve fees");
  const result = await privatePost<{
    fees?: Record<string, KrakenPairFee>;
  }>("TradeVolume", { pair });
  const fee = result.fees?.[pair]?.fee;
  const feePct = Number(fee);
  if (fee == null || !Number.isFinite(feePct) || feePct < 0) {
    throw new Error(`Kraken did not return a valid taker fee for ${pair}`);
  }
  return feePct;
}
