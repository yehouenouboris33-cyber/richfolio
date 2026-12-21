/**
 * Conservative technical indicators for Kraken spot-market research.
 * This module describes market conditions; it does not issue trade orders.
 */
import { getClosedCandles } from "../kraken/client.js";

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type Trend = "bullish" | "bearish" | "neutral";
export type Momentum = "positive" | "negative" | "overbought" | "oversold" | "neutral";

export interface TimeframeAnalysis {
  trend: Trend;
  momentum: Momentum;
  close: number;
  ema20: number;
  ema50: number;
  rsi14: number;
  atr14: number;
  averageVolume20: number;
  latestVolume: number;
  candlesUsed: number;
}

export interface MultiTimeframeAnalysis {
  hourly: TimeframeAnalysis;
  fourHourly: TimeframeAnalysis;
  daily: TimeframeAnalysis;
  alignment: "bullish" | "bearish" | "mixed";
}

function ema(values: number[], period: number): number {
  if (values.length < period) throw new Error(`EMA${period} requires at least ${period} values`);
  const seed = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  const multiplier = 2 / (period + 1);
  return values.slice(period).reduce(
    (previous, value) => value * multiplier + previous * (1 - multiplier),
    seed,
  );
}

function rsi(values: number[], period = 14): number {
  if (values.length <= period) throw new Error(`RSI${period} requires more than ${period} values`);
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = values[i] - values[i - 1];
    gains += Math.max(0, change);
    losses += Math.max(0, -change);
  }
  let averageGain = gains / period;
  let averageLoss = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    averageGain = (averageGain * (period - 1) + Math.max(0, change)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(0, -change)) / period;
  }
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  const relativeStrength = averageGain / averageLoss;
  return 100 - 100 / (1 + relativeStrength);
}

function atr(candles: Candle[], period = 14): number {
  if (candles.length <= period) throw new Error(`ATR${period} requires more than ${period} candles`);
  const ranges = candles.slice(1).map((candle, index) => {
    const previousClose = candles[index].close;
    return Math.max(
      candle.high - candle.low,
      Math.abs(candle.high - previousClose),
      Math.abs(candle.low - previousClose),
    );
  });
  let average = ranges
    .slice(0, period)
    .reduce((sum, value) => sum + value, 0) / period;
  for (let index = period; index < ranges.length; index++) {
    average = (average * (period - 1) + ranges[index]) / period;
  }
  return average;
}

export function analyzeCandles(candles: Candle[]): TimeframeAnalysis {
  if (candles.length < 51) {
    throw new Error("At least 51 closed candles are required for EMA50 analysis");
  }
  for (let index = 0; index < candles.length; index++) {
    const candle = candles[index];
    if (
      (index > 0 && candle.time <= candles[index - 1].time) ||
      ![candle.time, candle.open, candle.high, candle.low, candle.close, candle.volume].every(Number.isFinite) ||
      candle.open <= 0 ||
      candle.high <= 0 ||
      candle.low <= 0 ||
      candle.close <= 0 ||
      candle.volume < 0 ||
      candle.high < candle.low ||
      candle.open < candle.low ||
      candle.open > candle.high ||
      candle.close < candle.low ||
      candle.close > candle.high
    ) {
      throw new Error("Invalid OHLC candle data");
    }
  }

  const closes = candles.map((candle) => candle.close);
  const ema20 = ema(closes, 20);
  const ema50 = ema(closes, 50);
  const rsi14 = rsi(closes);
  const atr14 = atr(candles);
  const latest = candles[candles.length - 1];
  const volumes = candles.slice(-20).map((candle) => candle.volume);
  const averageVolume20 = volumes.reduce((sum, value) => sum + value, 0) / volumes.length;

  const trend: Trend =
    latest.close > ema20 && ema20 > ema50
      ? "bullish"
      : latest.close < ema20 && ema20 < ema50
        ? "bearish"
        : "neutral";
  const momentum: Momentum =
    rsi14 >= 70
      ? "overbought"
      : rsi14 <= 30
        ? "oversold"
        : rsi14 >= 55
          ? "positive"
          : rsi14 <= 45
            ? "negative"
            : "neutral";

  return {
    trend,
    momentum,
    close: latest.close,
    ema20,
    ema50,
    rsi14,
    atr14,
    averageVolume20,
    latestVolume: latest.volume,
    candlesUsed: candles.length,
  };
}

export function analyzeMultiTimeframe(input: {
  hourly: Candle[];
  fourHourly: Candle[];
  daily: Candle[];
}): MultiTimeframeAnalysis {
  const hourly = analyzeCandles(input.hourly);
  const fourHourly = analyzeCandles(input.fourHourly);
  const daily = analyzeCandles(input.daily);
  const trends = [hourly.trend, fourHourly.trend, daily.trend];
  const alignment =
    trends.every((trend) => trend === "bullish")
      ? "bullish"
      : trends.every((trend) => trend === "bearish")
        ? "bearish"
        : "mixed";
  return { hourly, fourHourly, daily, alignment };
}

export async function getKrakenTechnicalSnapshot(pair: string): Promise<MultiTimeframeAnalysis> {
  const [hourly, fourHourly, daily] = await Promise.all([
    getClosedCandles(pair, 60, 120),
    getClosedCandles(pair, 240, 120),
    getClosedCandles(pair, 1440, 120),
  ]);
  return analyzeMultiTimeframe({ hourly, fourHourly, daily });
}
