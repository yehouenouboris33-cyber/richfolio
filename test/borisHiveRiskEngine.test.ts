import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateRisk, isTradeAllowed } from "../src/hive/riskEngine.js";

describe("BORIS Hive Risk Engine", () => {
  it("blocks trading when verified capital is zero", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 0,
      entryPrice: 46000,
      invalidationPrice: 44000,
    });
    assert.equal(result.decision, "NO TRADE");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("reduces position size for round-trip fees and spread", () => {
    const noCosts = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 100,
      invalidationPrice: 90,
      riskPctOfCapital: 0.01,
      maxPositionPct: 1,
      estimatedFeesPct: 0,
      spreadPct: 0,
    });
    const withCosts = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 100,
      invalidationPrice: 90,
      riskPctOfCapital: 0.01,
      maxPositionPct: 1,
      estimatedFeesPct: 0.26,
      spreadPct: 0.1,
    });
    assert.ok(withCosts.allowedSizeUsd < noCosts.allowedSizeUsd);
  });

  it("blocks negative capital", () => {
    const result = evaluateRisk({
      availableCapitalUsd: -100,
      entryPrice: 46000,
      invalidationPrice: 44000,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("blocks non-finite capital", () => {
    const result = evaluateRisk({
      availableCapitalUsd: Number.POSITIVE_INFINITY,
      entryPrice: 100,
      invalidationPrice: 90,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("blocks non-finite existing exposure", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 100,
      invalidationPrice: 90,
      existingExposureUsd: Number.NaN,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("blocks invalid Kraken cost minimum", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 100,
      invalidationPrice: 90,
      costmin: Number.NaN,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("calculates a capped position when capital is sufficient", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 46000,
      invalidationPrice: 44000,
    });
    assert.ok(result.allowedSizeUsd > 0);
    assert.ok(result.allowedSizeUsd <= 100);
  });
  it("rejects orders below Kraken cost minimum", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 5,
      entryPrice: 46000,
      invalidationPrice: 44000,
      costmin: 10,
    });
    assert.equal(result.decision, "NO TRADE");
  });
  it("rejects an invalidation level above the entry for long spot trades", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 100,
      invalidationPrice: 105,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("rejects an invalidation level equal to entry", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 100,
      invalidationPrice: 100,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("rejects invalid risk parameters", () => {
    const result = evaluateRisk({
      availableCapitalUsd: 1000,
      entryPrice: 0,
      invalidationPrice: 90,
    });
    assert.equal(result.decision, "WAIT");
    assert.equal(result.allowedSizeUsd, 0);
  });
  it("does not allow a NO TRADE result", () => {
    const result = evaluateRisk({ availableCapitalUsd: 0, entryPrice: 100, invalidationPrice: 90 });
    assert.equal(isTradeAllowed(result), false);
  });
});
