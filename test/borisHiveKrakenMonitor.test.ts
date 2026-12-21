import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildKrakenWatchAlert } from "../src/hive/krakenMonitor.js";

const snapshot = {
  pair: "XBTUSD",
  last: 90000,
  bid: 89900,
  ask: 90100,
  spreadPct: 0.222,
  volume24h: 120,
  high24h: 91000,
  low24h: 88000,
  status: "online",
  meta: { fetchedAt: "2026-12-21T00:00:00.000Z", freshnessMs: 25 },
};

describe("BORIS HIVE Kraken monitor", () => {
  it("does not alert on an online market with a normal spread", () => {
    assert.equal(buildKrakenWatchAlert([snapshot]), null);
  });

  it("alerts when the spread exceeds the configured threshold", () => {
    const alert = buildKrakenWatchAlert([{ ...snapshot, spreadPct: 0.8 }]);
    assert.ok(alert?.includes("spread supérieur"));
    assert.ok(alert?.includes("AUCUN ORDRE"));
  });

  it("alerts when Kraken reports a non-online market", () => {
    const alert = buildKrakenWatchAlert([{ ...snapshot, status: "maintenance" }]);
    assert.ok(alert?.includes("maintenance"));
  });

  it("alerts when market data could not be fetched", () => {
    const alert = buildKrakenWatchAlert([], [{ pair: "ETHUSD", reason: "HTTP 503" }]);
    assert.ok(alert?.includes("ETHUSD"));
    assert.ok(alert?.includes("HTTP 503"));
  });
});
