/**
 * Live smoke test — Kraken public API + BORIS Hive Risk Engine.
 * Run: npx tsx smoke/boris-hive-kraken-risk.ts
 * Performs public READ-ONLY requests only; never places an order.
 */
import { getSystemStatus, getMarketSnapshot } from "../src/kraken/client.js";
import { evaluateRisk } from "../src/hive/riskEngine.js";
import { makeDecision } from "../src/hive/decisionEngine.js";

async function main() {
  console.log("BORIS WEALTH HIVE — READ-ONLY SMOKE TEST");
  const status = await getSystemStatus();
  console.log("Kraken status:", status.result.status, status.result.timestamp);
  const snap = await getMarketSnapshot("BTC/USD");
  console.log("Pair:", snap.pair, "Last:", snap.last, "Bid/Ask:", snap.bid, "/", snap.ask);
  console.log("Spread %:", snap.spreadPct.toFixed(4), "24h volume:", snap.volume24h);
  console.log("Minimums:", snap.ordermin, snap.costmin, "Data fetched:", snap.meta.fetchedAt);
  const risk = { availableCapitalUsd: 0, entryPrice: snap.last, invalidationPrice: snap.last * 0.95, spreadPct: snap.spreadPct, ordermin: snap.ordermin, costmin: snap.costmin };
  const result = evaluateRisk(risk);
  console.log("Risk decision:", result.decision, "Allowed size:", result.allowedSizeUsd, "Reason:", result.reason);
  const decision = makeDecision({
    asset: "BTC", pair: "BTC/USD",
    score: { technical: 18, momentumVolume: 12, multiTimeframe: 10, liquidityQuality: 14, fundamentalNews: 11, rewardRisk: 7 },
    risk, dataQuality: 90, falseSignalRisk: 20, horizon: "medium",
    justification: "Smoke test technique uniquement.", risksText: "Capital disponible configuré à zéro pour ce test.",
  });
  console.log(decision.message);
  if (decision.decision !== "NO TRADE") throw new Error("Safety assertion failed: zero capital must block trade");
  console.log("PASS — no order was placed; zero capital blocked the recommendation.");
}
main().catch((error) => { console.error("Smoke test failed:", error); process.exitCode = 1; });
