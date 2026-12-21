import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  shouldNotifySignal,
  type SignalStateEntry,
} from "../src/hive/signalState.js";

const previous: SignalStateEntry = {
  lastObservedDecision: "BUY",
  lastObservedScore: 80,
  lastObservedPrice: 100,
  lastNotifiedDecision: "BUY",
  lastNotifiedScore: 80,
  lastNotifiedAt: "2026-12-20T00:00:00.000Z",
};

describe("BORIS HIVE signal notification deduplication", () => {
  it("notifies on the first actionable signal", () => {
    assert.equal(
      shouldNotifySignal(undefined, { decision: "BUY", score: 75, price: 100 }),
      true,
    );
  });

  it("does not repeat an unchanged BUY signal", () => {
    assert.equal(
      shouldNotifySignal(previous, { decision: "BUY", score: 85, price: 101 }),
      false,
    );
  });

  it("notifies when the same signal score improves by ten points", () => {
    assert.equal(
      shouldNotifySignal(previous, { decision: "BUY", score: 90, price: 101 }),
      true,
    );
  });

  it("notifies when BUY upgrades to STRONG BUY", () => {
    assert.equal(
      shouldNotifySignal(previous, {
        decision: "STRONG BUY",
        score: 90,
        price: 101,
      }),
      true,
    );
  });

  it("does not notify on a downgrade from STRONG BUY to BUY", () => {
    assert.equal(
      shouldNotifySignal(
        { ...previous, lastNotifiedDecision: "STRONG BUY" },
        { decision: "BUY", score: 80, price: 101 },
      ),
      false,
    );
  });

  it("notifies again when a signal reappears after WAIT", () => {
    assert.equal(
      shouldNotifySignal(
        { ...previous, lastObservedDecision: "WAIT" },
        { decision: "BUY", score: 80, price: 101 },
      ),
      true,
    );
  });

  it("does not notify for WAIT or NO TRADE", () => {
    assert.equal(
      shouldNotifySignal(previous, {
        decision: "WAIT",
        score: 45,
        price: 100,
      }),
      false,
    );
    assert.equal(
      shouldNotifySignal(previous, {
        decision: "NO TRADE",
        score: 90,
        price: 100,
      }),
      false,
    );
  });
});
