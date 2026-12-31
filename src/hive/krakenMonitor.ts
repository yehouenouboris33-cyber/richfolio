/**
 * BORIS WEALTH HIVE — Kraken public-market surveillance.
 *
 * Read-only by design: this module never submits orders. It evaluates advisory
 * decisions, but missing news validation or zero/unverified capital blocks BUY.
 * Market alerts are sent only for unavailable data, non-online pairs, or wide spreads.
 */
import { getMarketSnapshot } from "../kraken/client.js";
import { getAvailableUsdBalance, getTakerFeePct } from "../kraken/privateClient.js";
import { getKrakenTechnicalSnapshot } from "./technicalAnalysis.js";
import { evaluateKrakenOpportunity } from "./krakenDecisionAdapter.js";
import { advise } from "./advisorOrchestrator.js";
import { publishAdvisorReport } from "./advisorHistoryPublisher.js";
import { readSignalState, shouldNotifySignal, writeSignalState } from "./signalState.js";
import { sendBorisNotification } from "./telegramBoris.js";

export interface KrakenWatchSnapshot {
  pair: string;
  last: number;
  bid: number;
  ask: number;
  spreadPct: number;
  volume24h: number;
  high24h: number;
  low24h: number;
  ordermin: number | null;
  costmin: number | null;
  status: string | null;
  meta: { fetchedAt: string; freshnessMs: number };
}

export function buildKrakenWatchAlert(
  snapshots: KrakenWatchSnapshot[],
  failures: Array<{ pair: string; reason: string }> = [],
  spreadWarningPct = 0.5,
): string | null {
  const warnings = snapshots.filter(
    (item) => item.status !== "online" || item.spreadPct > spreadWarningPct,
  );
  if (warnings.length === 0 && failures.length === 0) return null;

  const lines = [
    "BORIS WEALTH HIVE — ALERTE DE SURVEILLANCE KRAKEN",
    "",
    "MODE : LECTURE SEULE — AUCUN ORDRE N'EST ENVOYÉ.",
  ];
  for (const item of warnings) {
    lines.push(
      "",
      `${item.pair} — ${item.status ?? "statut inconnu"}`,
      `Dernier prix : ${item.last}`,
      `Bid / Ask : ${item.bid} / ${item.ask}`,
      `Spread : ${item.spreadPct.toFixed(3)} %`,
      `Volume 24 h : ${item.volume24h}`,
      `Alerte : ${item.status !== "online" ? "marché non déclaré en ligne" : "spread supérieur au seuil de surveillance"}`,
    );
  }
  for (const failure of failures) {
    lines.push("", `${failure.pair} : données indisponibles — ${failure.reason}`);
  }
  lines.push(
    "",
    "ACTION : vérifier les données et les conditions du marché. Pas de recommandation d'achat/vente.",
  );
  return lines.join("\n");
}

export async function runKrakenWatch(
  pairs = (process.env.BORIS_KRAKEN_PAIRS || "XBTUSD,ETHUSD")
    .split(",")
    .map((pair) => pair.trim())
    .filter(Boolean),
  spreadWarningPct = Number.isFinite(Number(process.env.BORIS_KRAKEN_SPREAD_WARNING_PCT))
    ? Math.max(0, Number(process.env.BORIS_KRAKEN_SPREAD_WARNING_PCT))
    : 0.5,
): Promise<{ checked: number; warnings: number; failures: number }> {
  const snapshots: KrakenWatchSnapshot[] = [];
  const failures: Array<{ pair: string; reason: string }> = [];
  let newsSentiment: Record<string, string> = {};
  let availableCapitalUsd = 0;
  let assetBalances: Record<string, number> = {};
  let accountBalancesVerified = false;
  const signalState = readSignalState();

  if (process.env.KRAKEN_API_KEY && process.env.KRAKEN_API_SECRET) {
    try {
      const balance = await getAvailableUsdBalance();
      availableCapitalUsd = balance.availableUsd;
      assetBalances = balance.assetBalances;
      accountBalancesVerified = true;
      console.log(
        `BORIS Kraken available USD balance: ${availableCapitalUsd.toFixed(2)} USD (${balance.asset ?? "no USD wallet"})`,
      );
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown balance error";
      failures.push({ pair: "KRAKEN BALANCE", reason });
      console.warn("BORIS Kraken balance check failed:", reason);
    }
  } else {
    console.log(
      "BORIS Kraken private read-only credentials absent; available capital remains 0 USD",
    );
  }

  if (process.env.NEWS_API_KEY) {
    try {
      const newsModule = await import("../fetchNews.js");
      await newsModule.fetchNews(["BTC", "ETH"]);
      newsSentiment = newsModule.getNewsSentiment();
    } catch (error) {
      console.warn(
        "BORIS Kraken news context unavailable:",
        error instanceof Error ? error.message : error,
      );
    }
  } else {
    console.log("BORIS Kraken: NEWS_API_KEY absent; fundamental gate remains closed");
  }

  for (const pair of pairs) {
    try {
      const snapshot = await getMarketSnapshot(pair);
      snapshots.push(snapshot);
      console.log(
        `BORIS Kraken watch ${snapshot.pair}: last=${snapshot.last}, spread=${snapshot.spreadPct.toFixed(3)}%, status=${snapshot.status ?? "unknown"}`,
      );
      try {
        const technical = await getKrakenTechnicalSnapshot(snapshot.pair);
        console.log(
          `BORIS Kraken technical ${snapshot.pair}: alignment=${technical.alignment}, H1 RSI=${technical.hourly.rsi14.toFixed(1)}, H4 RSI=${technical.fourHourly.rsi14.toFixed(1)}, D1 RSI=${technical.daily.rsi14.toFixed(1)}`,
        );
        const asset = snapshot.pair.toUpperCase().includes("ETH")
          ? "ETH"
          : snapshot.pair.toUpperCase().includes("XBT")
            ? "BTC"
            : null;
        const sentiment = asset ? newsSentiment[asset] : undefined;
        const fundamentalNewsScore =
          sentiment === "bullish"
            ? 15
            : sentiment === "neutral"
              ? 7
              : sentiment === "mixed"
                ? 4
                : sentiment === "bearish"
                  ? 0
                  : null;
        const baseAssetKeys =
          asset === "BTC" ? ["XXBT", "XBT", "BTC"] : asset === "ETH" ? ["XETH", "ETH"] : [];
        const earnAssetKeys =
          asset === "BTC"
            ? ["XXBT.F", "XXBT.S", "XXBT.M", "XXBT.B", "XBT.F", "BTC.F"]
            : asset === "ETH"
              ? ["XETH.F", "XETH.S", "XETH.M", "XETH.B", "ETH.F"]
              : [];
        const baseAssetKey = baseAssetKeys.find((key) => assetBalances[key] !== undefined);
        const existingQuantity =
          (baseAssetKey ? assetBalances[baseAssetKey] : 0) +
          earnAssetKeys.reduce((sum, key) => sum + (assetBalances[key] ?? 0), 0);
        const existingExposureUsd = existingQuantity * snapshot.last;
        let takerFeePct: number | null = null;
        if (process.env.KRAKEN_API_KEY && process.env.KRAKEN_API_SECRET) {
          try {
            takerFeePct = await getTakerFeePct(snapshot.pair);
            console.log(`BORIS Kraken taker fee ${snapshot.pair}: ${takerFeePct.toFixed(4)}%`);
          } catch (error) {
            const reason = error instanceof Error ? error.message : "Unknown fee lookup error";
            failures.push({ pair: `${pair} FEES`, reason });
            console.warn(`BORIS Kraken fee lookup failed for ${pair}: ${reason}`);
          }
        }
        const decision = evaluateKrakenOpportunity(snapshot, technical, {
          availableCapitalUsd,
          estimatedFeesPct: takerFeePct ?? 0.26,
          feeVerified: takerFeePct !== null,
          fundamentalNewsScore,
          existingExposureUsd,
          exposureVerified: accountBalancesVerified && asset !== null,
        });
        console.log(
          `BORIS Kraken decision ${snapshot.pair}: ${decision.decision}, score=${decision.totalScore}/100, quality=${decision.dataQuality}, falseSignalRisk=${decision.falseSignalRisk}, reason=${decision.riskResult.reason}`,
        );
        const advisorReport = await advise(decision, {
          dataFreshnessMs: snapshot.meta.freshnessMs,
          accountBalancesVerified,
          feesVerified: takerFeePct !== null,
          newsVerified: fundamentalNewsScore !== null,
          exposureVerified: accountBalancesVerified && asset !== null,
        });
        console.log(
          `BORIS HIVE advisor ${snapshot.pair}: ${advisorReport.action}; ${advisorReport.reasons.join(" | ")}`,
        );
        await publishAdvisorReport(advisorReport);
        const previousSignal = signalState[snapshot.pair];
        const observation = {
          decision:
            advisorReport.action === "BUY"
              ? decision.decision
              : advisorReport.action,
          score: decision.totalScore,
          price: snapshot.last,
        };
        const notify = shouldNotifySignal(previousSignal, observation);
        let lastNotifiedDecision = previousSignal?.lastNotifiedDecision;
        let lastNotifiedScore = previousSignal?.lastNotifiedScore;
        let lastNotifiedAt = previousSignal?.lastNotifiedAt;

        if (notify) {
          const sent = await sendBorisNotification(advisorReport.message);
          if (sent) {
            lastNotifiedDecision = observation.decision;
            lastNotifiedScore = decision.totalScore;
            lastNotifiedAt = new Date().toISOString();
            console.log(`BORIS HIVE ${advisorReport.action} notification sent for ${snapshot.pair}`);
          } else {
            console.log(
              `BORIS HIVE ${advisorReport.action} notification not sent (Telegram not configured); it will be retried`,
            );
          }
        }

        signalState[snapshot.pair] = {
          lastObservedDecision: observation.decision,
          lastObservedScore: decision.totalScore,
          lastObservedPrice: snapshot.last,
          ...(lastNotifiedDecision ? { lastNotifiedDecision } : {}),
          ...(lastNotifiedScore !== undefined ? { lastNotifiedScore } : {}),
          ...(lastNotifiedAt ? { lastNotifiedAt } : {}),
        };
      } catch (error) {
        const reason = error instanceof Error ? error.message : "Unknown technical-analysis error";
        failures.push({ pair: `${pair} OHLC`, reason });
        console.warn(`BORIS Kraken technical analysis failed for ${pair}: ${reason}`);
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "Unknown error";
      failures.push({ pair, reason });
      console.warn(`BORIS Kraken watch failed for ${pair}: ${reason}`);
    }
  }

  writeSignalState(signalState);

  const alert = buildKrakenWatchAlert(snapshots, failures, spreadWarningPct);
  if (alert) {
    const sent = await sendBorisNotification(alert);
    console.log(
      sent
        ? "BORIS Kraken alert sent to Telegram"
        : "BORIS Kraken alert not sent (Telegram not configured)",
    );
  } else {
    console.log("BORIS Kraken watch: no market-data or spread warnings");
  }

  return {
    checked: snapshots.length,
    warnings: snapshots.filter(
      (item) => item.status !== "online" || item.spreadPct > spreadWarningPct,
    ).length,
    failures: failures.length,
  };
}
