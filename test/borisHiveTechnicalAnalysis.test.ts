import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeCandles,
  analyzeMultiTimeframe,
  type Candle,
} from "../src/hive/technicalAnalysis.js";

function makeCandles(count: number, direction: "up" | "down" = "up"): Candle[] {
  return Array.from({ length: count }, (_, index) => {
    const close = direction === "up" ? 100 + index : 200 - index;
    return {
      time: index * 60,
      open: close - 0.5,
      high: close + 2,
      low: close - 2,
      close,
      volume: 100 + index,
    };
  });
}

describe("BORIS HIVE technical analysis", () => {
  it("detects a bullish trend and calculates indicators from closed candles", () => {
    const result = analyzeCandles(makeCandles(100));
    assert.equal(result.trend, "bullish");
    assert.equal(result.momentum, "overbought");
    assert.ok(result.ema20 > result.ema50);
    assert.ok(result.rsi14 > 70);
    assert.ok(result.atr14 > 0);
    assert.equal(result.candlesUsed, 100);
  });

  it("detects a bearish trend", () => {
    const result = analyzeCandles(makeCandles(100, "down"));
    assert.equal(result.trend, "bearish");
  });

  it("rejects insufficient candle history", () => {
    assert.throws(() => analyzeCandles(makeCandles(50)), /51 closed candles/);
  });

  it("rejects malformed market data", () => {
    const candles = makeCandles(60);
    candles[20] = { ...candles[20], close: Number.NaN };
    assert.throws(() => analyzeCandles(candles), /Invalid OHLC candle data/);
  });

  it("reports multi-timeframe alignment only when all frames agree", () => {
    const bullish = makeCandles(100, "up");
    const bearish = makeCandles(100, "down");
    const aligned = analyzeMultiTimeframe({
      hourly: bullish,
      fourHourly: bullish,
      daily: bullish,
    });
    const mixed = analyzeMultiTimeframe({
      hourly: bullish,
      fourHourly: bullish,
      daily: bearish,
    });
    assert.equal(aligned.alignment, "bullish");
    assert.equal(mixed.alignment, "mixed");
  });
});
