import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { makeDecision, type DecisionInput } from "../src/hive/decisionEngine.js";

const baseInput: DecisionInput = {
  asset: "Bitcoin",
  pair: "XBTUSD",
  score: {
    technical: 25,
    momentumVolume: 20,
    multiTimeframe: 15,
    liquidityQuality: 15,
    fundamentalNews: 15,
    rewardRisk: 10,
  },
  risk: {
    availableCapitalUsd: 1000,
    entryPrice: 100,
    invalidationPrice: 90,
  },
  dataQuality: 90,
  falseSignalRisk: 10,
  horizon: "long",
  justification: "Test fixture only",
  risksText: "Test fixture only",
};

describe("BORIS HIVE Decision Engine", () => {
  it("does not issue a BUY when verified capital is zero", () => {
    const result = makeDecision({
      ...baseInput,
      risk: { ...baseInput.risk, availableCapitalUsd: 0 },
    });
    assert.equal(result.decision, "NO TRADE");
    assert.equal(result.riskResult.allowedSizeUsd, 0);
  });

  it("waits when data quality is missing", () => {
    const result = makeDecision({
      ...baseInput,
      dataQuality: Number.NaN,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.riskResult.allowedSizeUsd > 0, true);
  });

  it("waits when false-signal risk is missing", () => {
    const result = makeDecision({
      ...baseInput,
      falseSignalRisk: Number.NaN,
    });
    assert.equal(result.decision, "WAIT");
  });

  it("does not exceed the weighted score maximum", () => {
    const result = makeDecision({
      ...baseInput,
      score: {
        technical: 100,
        momentumVolume: 100,
        multiTimeframe: 100,
        liquidityQuality: 100,
        fundamentalNews: 100,
        rewardRisk: 100,
      },
    });
    assert.equal(result.totalScore, 100);
  });
});
