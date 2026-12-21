import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateKrakenOpportunity } from "../src/hive/krakenDecisionAdapter.js";
import type { KrakenWatchSnapshot } from "../src/hive/krakenMonitor.js";
import type { MultiTimeframeAnalysis } from "../src/hive/technicalAnalysis.js";

const market: KrakenWatchSnapshot = {
  pair: "XBTUSD",
  last: 100,
  bid: 99.95,
  ask: 100.05,
  spreadPct: 0.1,
  volume24h: 1000,
  high24h: 102,
  low24h: 98,
  ordermin: 0.0001,
  costmin: 0.5,
  status: "online",
  meta: { fetchedAt: "2026-12-21T00:00:00.000Z", freshnessMs: 10 },
};

const timeframe = {
  trend: "bullish" as const,
  momentum: "positive" as const,
  close: 100,
  ema20: 99,
  ema50: 98,
  rsi14: 60,
  atr14: 2,
  averageVolume20: 100,
  latestVolume: 150,
  candlesUsed: 100,
};

const technical: MultiTimeframeAnalysis = {
  hourly: timeframe,
  fourHourly: timeframe,
  daily: timeframe,
  alignment: "bullish",
};

describe("BORIS HIVE Kraken decision adapter", () => {
  it("never recommends a trade while fundamental/news data is missing", () => {
    const result = evaluateKrakenOpportunity(market, technical, {
      availableCapitalUsd: 1000,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.totalScore, 85);
  });

  it("waits when Kraken order minimum metadata is missing", () => {
    const result = evaluateKrakenOpportunity(
      { ...market, ordermin: null, costmin: null },
      technical,
      {
        availableCapitalUsd: 1000,
        estimatedFeesPct: 0.26,
        feeVerified: true,
        fundamentalNewsScore: 15,
        existingExposureUsd: 0,
        exposureVerified: true,
      },
    );
    assert.equal(result.decision, "WAIT");
  });

  it("waits when Kraken reports a market that is not online", () => {
    const result = evaluateKrakenOpportunity(
      { ...market, status: "maintenance" },
      technical,
      {
        availableCapitalUsd: 1000,
        fundamentalNewsScore: 15,
        exposureVerified: true,
      },
    );
    assert.equal(result.decision, "WAIT");
  });

  it("waits when the market spread is too wide", () => {
    const result = evaluateKrakenOpportunity(
      { ...market, spreadPct: 0.8 },
      technical,
      {
        availableCapitalUsd: 1000,
        fundamentalNewsScore: 15,
        exposureVerified: true,
      },
    );
    assert.equal(result.decision, "WAIT");
  });

  it("waits when news sentiment is mixed", () => {
    const result = evaluateKrakenOpportunity(market, technical, {
      availableCapitalUsd: 1000,
      fundamentalNewsScore: 4,
      exposureVerified: true,
    });
    assert.equal(result.decision, "WAIT");
  });

  it("issues BUY only when news, holdings, fees, market, and capital are verified", () => {
    const result = evaluateKrakenOpportunity(market, technical, {
      availableCapitalUsd: 1000,
      estimatedFeesPct: 0.26,
      feeVerified: true,
      fundamentalNewsScore: 15,
      existingExposureUsd: 0,
      exposureVerified: true,
    });
    assert.equal(result.decision, "STRONG BUY");
    assert.ok(result.riskResult.allowedSizeUsd > 0);
  });

  it("waits when account-specific taker fees are unavailable", () => {
    const result = evaluateKrakenOpportunity(market, technical, {
      availableCapitalUsd: 1000,
      estimatedFeesPct: 0.26,
      fundamentalNewsScore: 15,
      existingExposureUsd: 0,
      exposureVerified: true,
    });
    assert.equal(result.decision, "WAIT");
  });

  it("blocks a trade when verified capital is zero", () => {
    const result = evaluateKrakenOpportunity(market, technical, {
      availableCapitalUsd: 0,
      fundamentalNewsScore: 15,
    });
    assert.equal(result.decision, "NO TRADE");
    assert.equal(result.riskResult.allowedSizeUsd, 0);
  });
});
