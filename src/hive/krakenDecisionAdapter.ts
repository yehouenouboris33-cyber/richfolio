/**
 * Connects verified Kraken market observations to the shared decision and
 * risk engines. Missing news, balance exposure, taker fees, or valid market data block BUY.
 */
import type { KrakenWatchSnapshot } from "./krakenMonitor.js";
import { makeDecision, type HiveDecision } from "./decisionEngine.js";
import type { MultiTimeframeAnalysis } from "./technicalAnalysis.js";

export interface KrakenDecisionOptions {
  availableCapitalUsd?: number;
  estimatedFeesPct?: number;
  feeVerified?: boolean;
  fundamentalNewsScore?: number | null;
  existingExposureUsd?: number;
  exposureVerified?: boolean;
}

function scoreTrend(trend: "bullish" | "bearish" | "neutral"): number {
  if (trend === "bullish") return 25;
  if (trend === "neutral") return 12;
  return 0;
}

export function evaluateKrakenOpportunity(
  market: KrakenWatchSnapshot,
  technical: MultiTimeframeAnalysis,
  options: KrakenDecisionOptions = {},
): HiveDecision {
  const fundamentalAvailable =
    options.fundamentalNewsScore != null &&
    Number.isFinite(options.fundamentalNewsScore);
  const fundamentalNews = fundamentalAvailable
    ? Math.max(0, Math.min(15, options.fundamentalNewsScore as number))
    : 0;

  const trendScore = scoreTrend(technical.daily.trend);
  const volumeRatio =
    technical.hourly.averageVolume20 > 0
      ? technical.hourly.latestVolume / technical.hourly.averageVolume20
      : 0;
  const momentumScore =
    technical.hourly.momentum === "positive" &&
    technical.fourHourly.momentum === "positive" &&
    volumeRatio >= 1.2
      ? 20
      : technical.hourly.momentum === "positive" &&
          technical.fourHourly.momentum === "positive"
        ? 15
        : technical.hourly.momentum === "overbought" ||
            technical.fourHourly.momentum === "overbought"
          ? 8
          : 5;
  const timeframeScore =
    technical.alignment === "bullish"
      ? 15
      : technical.alignment === "mixed"
        ? 7
        : 0;
  const liquidityScore =
    market.spreadPct <= 0.15
      ? 15
      : market.spreadPct <= 0.5
        ? 10
        : market.spreadPct <= 1
          ? 5
          : 0;
  const atrPct = (technical.daily.atr14 / market.last) * 100;
  const rewardRiskScore = atrPct > 0 && atrPct <= 5 ? 10 : atrPct <= 8 ? 5 : 0;
  const bearishFundamentals = fundamentalAvailable && fundamentalNews <= 5;
  const exposureVerified = options.exposureVerified === true;
  const feeVerified =
    options.feeVerified === true &&
    Number.isFinite(options.estimatedFeesPct) &&
    (options.estimatedFeesPct as number) >= 0;
  const orderMinimumsVerified =
    Number.isFinite(market.ordermin) &&
    (market.ordermin as number) > 0 &&
    Number.isFinite(market.costmin) &&
    (market.costmin as number) >= 0;
  const marketDataValid =
    market.status === "online" &&
    Number.isFinite(market.spreadPct) &&
    market.spreadPct >= 0 &&
    market.spreadPct <= 0.5 &&
    orderMinimumsVerified;
  const falseSignalRisk =
    !marketDataValid ||
    !orderMinimumsVerified ||
    !exposureVerified ||
    !feeVerified ||
    technical.alignment !== "bullish" ||
    technical.hourly.momentum === "overbought" ||
    technical.fourHourly.momentum === "overbought" ||
    bearishFundamentals
      ? 65
      : fundamentalNews >= 12
        ? 20
        : 40;

  // A trade recommendation requires an actual NewsAPI + Gemini sentiment
  // verdict. Missing news credentials or an unavailable verdict keeps the
  // data-quality gate closed; technical-only signals are never promoted.
  const dataQuality =
    fundamentalAvailable &&
    exposureVerified &&
    feeVerified &&
    marketDataValid &&
    orderMinimumsVerified
      ? 75
      : 45;
  const invalidationPrice = Math.max(
    market.last - 2 * technical.daily.atr14,
    market.last * 0.5,
  );

  return makeDecision({
    asset: market.pair,
    pair: market.pair,
    score: {
      technical: trendScore,
      momentumVolume: momentumScore,
      multiTimeframe: timeframeScore,
      liquidityQuality: liquidityScore,
      fundamentalNews,
      rewardRisk: rewardRiskScore,
    },
    risk: {
      availableCapitalUsd: options.availableCapitalUsd ?? 0,
      entryPrice: market.last,
      invalidationPrice,
      estimatedFeesPct: options.estimatedFeesPct ?? 0.26,
      spreadPct: market.spreadPct,
      ordermin: market.ordermin,
      costmin: market.costmin,
      existingExposureUsd: options.existingExposureUsd ?? 0,
    },
    dataQuality,
    falseSignalRisk,
    horizon: "medium",
    justification:
      "Évaluation technique multi-unités de temps à partir des bougies Kraken clôturées.",
    risksText:
      "Actualités, exposition existante et frais taker doivent être vérifiés ; aucune position n'est ajoutée sans lecture du compte Kraken.",
  });
}
