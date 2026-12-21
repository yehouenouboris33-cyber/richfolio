/**
 * Persistent signal state to prevent repeating the same Telegram alert every
 * three hours. The state file is stored in the crypto workflow cache.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Decision } from "./riskEngine.js";

export interface SignalStateEntry {
  lastObservedDecision: Decision;
  lastObservedScore: number;
  lastObservedPrice: number;
  lastNotifiedDecision?: Decision;
  lastNotifiedScore?: number;
  lastNotifiedAt?: string;
}

export type SignalState = Record<string, SignalStateEntry>;

export interface SignalObservation {
  decision: Decision;
  score: number;
  price: number;
}

const DEFAULT_PATH = resolve(
  process.cwd(),
  "state/boris-kraken-signals.json",
);

const ACTIONABLE = new Set<Decision>(["BUY", "STRONG BUY", "SELL"]);

export function shouldNotifySignal(
  previous: SignalStateEntry | undefined,
  next: SignalObservation,
): boolean {
  if (!ACTIONABLE.has(next.decision)) return false;
  if (!previous?.lastNotifiedDecision) return true;

  const previousWasActionable = ACTIONABLE.has(previous.lastObservedDecision);
  if (!previousWasActionable) return true;

  if (previous.lastNotifiedDecision === "STRONG BUY" && next.decision === "BUY") {
    return false;
  }
  if (previous.lastNotifiedDecision !== next.decision) return true;

  return (
    next.score >= (previous.lastNotifiedScore ?? previous.lastObservedScore) + 10
  );
}

export function readSignalState(path = DEFAULT_PATH): SignalState {
  if (!existsSync(path)) return {};
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as SignalState;
  } catch (error) {
    console.warn(
      "BORIS signal state could not be read; starting with an empty state:",
      error instanceof Error ? error.message : error,
    );
    return {};
  }
}

export function writeSignalState(state: SignalState, path = DEFAULT_PATH): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(state, null, 2) + "\n", "utf8");
}
