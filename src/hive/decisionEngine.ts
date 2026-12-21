/**
 * Decision Engine + Quantitative Scoring — BORIS WEALTH HIVE INTELLIGENCE PRO
 * All BUY recommendations pass through the Risk Engine veto.
 */
import { evaluateRisk, type RiskInput, type RiskResult, type Decision } from "./riskEngine.js";

export interface ScoreBreakdown {
  technical: number;
  momentumVolume: number;
  multiTimeframe: number;
  liquidityQuality: number;
  fundamentalNews: number;
  rewardRisk: number;
}
export interface DecisionInput {
  asset: string;
  pair: string;
  score: ScoreBreakdown;
  risk: RiskInput;
  dataQuality: number;
  falseSignalRisk: number;
  horizon: "short" | "medium" | "long";
  justification: string;
  risksText: string;
}
export interface HiveDecision {
  asset: string;
  pair: string;
  decision: Decision;
  totalScore: number;
  breakdown: ScoreBreakdown;
  riskResult: RiskResult;
  dataQuality: number;
  falseSignalRisk: number;
  confidenceLabel: string;
  message: string;
}
const WEIGHTS = {
  technical: 25,
  momentumVolume: 20,
  multiTimeframe: 15,
  liquidityQuality: 15,
  fundamentalNews: 15,
  rewardRisk: 10,
};

function clamp(n: number, max: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0;
}
export function computeTotalScore(b: ScoreBreakdown): number {
  return (
    clamp(b.technical, WEIGHTS.technical) +
    clamp(b.momentumVolume, WEIGHTS.momentumVolume) +
    clamp(b.multiTimeframe, WEIGHTS.multiTimeframe) +
    clamp(b.liquidityQuality, WEIGHTS.liquidityQuality) +
    clamp(b.fundamentalNews, WEIGHTS.fundamentalNews) +
    clamp(b.rewardRisk, WEIGHTS.rewardRisk)
  );
}
export function makeDecision(input: DecisionInput): HiveDecision {
  const totalScore = computeTotalScore(input.score);
  const riskResult = evaluateRisk(input.risk);
  const dataQuality = Number.isFinite(input.dataQuality) ? clamp(input.dataQuality, 100) : 0;
  const falseSignalRisk = Number.isFinite(input.falseSignalRisk)
    ? clamp(input.falseSignalRisk, 100)
    : 100;
  let decision: Decision = "WAIT";

  if (riskResult.decision === "NO TRADE") decision = "NO TRADE";
  else if (riskResult.decision === "WAIT" || riskResult.allowedSizeUsd <= 0) decision = "WAIT";
  else if (falseSignalRisk >= 60 || dataQuality < 50) decision = "WAIT";
  else if (totalScore >= 85) decision = "STRONG BUY";
  else if (totalScore >= 70) decision = "BUY";

  const confidenceLabel =
    totalScore >= 85
      ? "Élevée"
      : totalScore >= 70
        ? "Modérée-Élevée"
        : totalScore >= 50
          ? "Modérée"
          : "Faible";
  const message = buildBorisMessage({
    asset: input.asset,
    pair: input.pair,
    decision,
    score: totalScore,
    price: input.risk.entryPrice,
    amountUsd: decision === "BUY" || decision === "STRONG BUY" ? riskResult.allowedSizeUsd : 0,
    riskLevel: confidenceLabel,
    invalidation: input.risk.invalidationPrice,
    feesEstimate: `${input.risk.estimatedFeesPct ?? 0.26}%`,
    horizon:
      input.horizon === "long"
        ? "Long terme"
        : input.horizon === "medium"
          ? "Moyen terme"
          : "Court terme",
    justification: input.justification,
    risks: input.risksText,
  });
  return {
    asset: input.asset,
    pair: input.pair,
    decision,
    totalScore,
    breakdown: input.score,
    riskResult,
    dataQuality,
    falseSignalRisk,
    confidenceLabel,
    message,
  };
}
function buildBorisMessage(p: {
  asset: string;
  pair: string;
  decision: string;
  score: number;
  price: number;
  amountUsd: number;
  riskLevel: string;
  invalidation: number | string;
  feesEstimate: string;
  horizon: string;
  justification: string;
  risks: string;
}): string {
  if (p.decision === "NO TRADE" || p.decision === "WAIT" || p.amountUsd <= 0) {
    return [
      "BORIS WEALTH HIVE INTELLIGENCE PRO",
      "",
      "AUCUNE OPPORTUNITÉ VALIDÉE.",
      "CAPITAL PRÉSERVÉ.",
      "",
      "Raison : capital insuffisant, données faibles ou conditions de risque non remplies.",
    ].join("\n");
  }
  return [
    "BORIS WEALTH HIVE INTELLIGENCE PRO",
    "",
    `ACTIF : ${p.asset}`,
    `PAIRE : ${p.pair}`,
    `DÉCISION : ${p.decision}`,
    `SCORE : ${p.score}/100`,
    `PRIX OBSERVÉ : ${p.price}`,
    `ENTRÉE : zone autour de ${p.price}`,
    `MONTANT : ${p.amountUsd} USD`,
    `RISQUE : ${p.riskLevel}`,
    `INVALIDATION : ${p.invalidation}`,
    `FRAIS ESTIMÉS : ${p.feesEstimate}`,
    `HORIZON : ${p.horizon}`,
    "",
    "JUSTIFICATION :",
    p.justification,
    "",
    "RISQUES :",
    p.risks,
    "",
    `ACTION : ${p.decision}`,
  ].join("\n");
}
