import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { makeDecision, type DecisionInput } from "../src/hive/decisionEngine.js";
import { JsonAdvisorMemory } from "../src/hive/advisorMemory.js";
import { advise } from "../src/hive/advisorOrchestrator.js";

const baseInput: DecisionInput = {
  asset: "BTC",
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
    invalidationPrice: 95,
    estimatedFeesPct: 0.1,
    spreadPct: 0.05,
    ordermin: 0.0001,
    costmin: 5,
  },
  dataQuality: 90,
  falseSignalRisk: 20,
  horizon: "medium",
  justification: "Test fixture",
  risksText: "Test fixture",
};

function evidence(overrides: Partial<Parameters<typeof advise>[1]> = {}) {
  return {
    observedAt: "2026-12-31T00:00:00.000Z",
    dataFreshnessMs: 1000,
    accountBalancesVerified: true,
    feesVerified: true,
    newsVerified: true,
    exposureVerified: true,
    ...overrides,
  };
}

test("advisor approves only a source BUY that passes every independent gate", async () => {
  const directory = mkdtempSync(join(tmpdir(), "boris-advisor-"));
  try {
    const memory = new JsonAdvisorMemory(join(directory, "history.json"));
    const report = await advise(makeDecision(baseInput), evidence(), { memory });
    assert.equal(report.action, "BUY");
    assert.ok(report.recommendedAmountUsd > 0);
    assert.equal(memory.recent().length, 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("advisor downgrades a BUY when account balance verification is missing", async () => {
  const directory = mkdtempSync(join(tmpdir(), "boris-advisor-"));
  try {
    const memory = new JsonAdvisorMemory(join(directory, "history.json"));
    const report = await advise(makeDecision(baseInput), evidence({ accountBalancesVerified: false }), { memory });
    assert.equal(report.action, "WAIT");
    assert.equal(report.recommendedAmountUsd, 0);
    assert.equal(report.agents.dataVerifier.passed, false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("zero capital remains NO TRADE even if market scores are strong", async () => {
  const directory = mkdtempSync(join(tmpdir(), "boris-advisor-"));
  try {
    const memory = new JsonAdvisorMemory(join(directory, "history.json"));
    const input = { ...baseInput, risk: { ...baseInput.risk, availableCapitalUsd: 0 } };
    const report = await advise(makeDecision(input), evidence(), { memory });
    assert.equal(report.action, "NO TRADE");
    assert.equal(report.recommendedAmountUsd, 0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("stale market data blocks an otherwise valid BUY", async () => {
  const directory = mkdtempSync(join(tmpdir(), "boris-advisor-"));
  try {
    const memory = new JsonAdvisorMemory(join(directory, "history.json"));
    const report = await advise(makeDecision(baseInput), evidence({ dataFreshnessMs: 10 * 60 * 1000 }), { memory });
    assert.equal(report.action, "WAIT");
    assert.match(report.reasons.join(" "), /anciennes/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("invalid freshness configuration cannot approve a BUY", async () => {
  const directory = mkdtempSync(join(tmpdir(), "boris-advisor-"));
  try {
    const memory = new JsonAdvisorMemory(join(directory, "history.json"));
    const report = await advise(makeDecision(baseInput), evidence({ maxDataAgeMs: Number.NaN }), { memory });
    assert.equal(report.action, "WAIT");
    assert.match(report.reasons.join(" "), /Seuil de fraîcheur/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
