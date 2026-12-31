import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

export interface AdvisorMemoryEntry {
  id: string;
  observedAt: string;
  pair: string;
  decision: string;
  advisoryAction: string;
  score: number;
  dataQuality: number;
  falseSignalRisk: number;
  allowedSizeUsd: number;
  reasons: string[];
}

export interface AdvisorMemoryStore {
  append(entry: AdvisorMemoryEntry): void;
  recent(limit?: number): AdvisorMemoryEntry[];
}

const DEFAULT_PATH = resolve(process.cwd(), "state/boris-advisor-history.json");
const MAX_ENTRIES = 500;

export class JsonAdvisorMemory implements AdvisorMemoryStore {
  constructor(private readonly path = DEFAULT_PATH) {}

  append(entry: AdvisorMemoryEntry): void {
    const entries = this.readAll();
    entries.push(entry);
    const bounded = entries.slice(-MAX_ENTRIES);
    mkdirSync(dirname(this.path), { recursive: true });
    const temporaryPath = `${this.path}.tmp`;
    writeFileSync(temporaryPath, JSON.stringify(bounded, null, 2) + "\n", "utf8");
    renameSync(temporaryPath, this.path);
  }

  recent(limit = 50): AdvisorMemoryEntry[] {
    if (!Number.isInteger(limit) || limit < 1) return [];
    return this.readAll().slice(-Math.min(limit, MAX_ENTRIES)).reverse();
  }

  private readAll(): AdvisorMemoryEntry[] {
    if (!existsSync(this.path)) return [];
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.path, "utf8"));
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(isAdvisorMemoryEntry).slice(-MAX_ENTRIES);
    } catch (error) {
      console.warn(
        "BORIS advisor memory could not be read; starting with an empty history:",
        error instanceof Error ? error.message : error,
      );
      return [];
    }
  }
}

function isAdvisorMemoryEntry(value: unknown): value is AdvisorMemoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.id === "string" &&
    typeof entry.observedAt === "string" &&
    typeof entry.pair === "string" &&
    typeof entry.decision === "string" &&
    typeof entry.advisoryAction === "string" &&
    typeof entry.score === "number" &&
    typeof entry.dataQuality === "number" &&
    typeof entry.falseSignalRisk === "number" &&
    typeof entry.allowedSizeUsd === "number" &&
    Array.isArray(entry.reasons) &&
    entry.reasons.every((reason) => typeof reason === "string")
  );
}
