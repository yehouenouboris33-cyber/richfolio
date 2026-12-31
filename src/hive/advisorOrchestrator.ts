import type { HiveDecision } from "./decisionEngine.js";
import { JsonAdvisorMemory, type AdvisorMemoryEntry, type AdvisorMemoryStore } from "./advisorMemory.js";

export type AdvisoryAction = "BUY" | "WAIT" | "NO TRADE";

export interface AdvisorEvidence {
  observedAt?: string;
  dataFreshnessMs: number;
  maxDataAgeMs?: number;
  accountBalancesVerified: boolean;
  feesVerified: boolean;
  newsVerified: boolean;
  exposureVerified: boolean;
}

export interface AdvisorReport {
  pair: string;
  action: AdvisoryAction;
  sourceDecision: HiveDecision["decision"];
  score: number;
  dataQuality: number;
  falseSignalRisk: number;
  recommendedAmountUsd: number;
  approvedByRiskEngine: boolean;
  agents: {
    dataVerifier: { passed: boolean; findings: string[] };
    riskCritic: { passed: boolean; findings: string[] };
    decisionReviewer: { passed: boolean; findings: string[] };
  };
  reasons: string[];
  message: string;
  observedAt: string;
}

export interface AdvisorOptions {
  memory?: AdvisorMemoryStore;
}

const DEFAULT_MAX_DATA_AGE_MS = 5 * 60 * 1000;

export async function advise(
  decision: HiveDecision,
  evidence: AdvisorEvidence,
  options: AdvisorOptions = {},
): Promise<AdvisorReport> {
  const observedAt = evidence.observedAt ?? new Date().toISOString();
  const maxAge = evidence.maxDataAgeMs ?? DEFAULT_MAX_DATA_AGE_MS;
  const dataFindings: string[] = [];
  if (!Number.isFinite(Date.parse(observedAt))) {
    dataFindings.push("Horodatage de l'analyse invalide.");
  }
  if (!Number.isFinite(maxAge) || maxAge < 0) {
    dataFindings.push("Seuil de fraîcheur des données invalide.");
  }
  if (!Number.isFinite(evidence.dataFreshnessMs) || evidence.dataFreshnessMs < 0) {
    dataFindings.push("Âge des données invalide.");
  } else if (evidence.dataFreshnessMs > maxAge) {
    dataFindings.push("Données de marché trop anciennes.");
  }
  if (!Number.isFinite(decision.dataQuality) || decision.dataQuality < 75 || decision.dataQuality > 100) {
    dataFindings.push("Qualité des données inférieure au seuil de validation ou invalide.");
  }
  if (!evidence.newsVerified) dataFindings.push("Actualités fondamentales non vérifiées.");
  if (!evidence.feesVerified) dataFindings.push("Frais Kraken non vérifiés.");
  if (!evidence.accountBalancesVerified) dataFindings.push("Solde du compte non vérifié.");
  if (!evidence.exposureVerified) dataFindings.push("Exposition existante non vérifiée.");

  const riskFindings: string[] = [];
  if (decision.riskResult.decision === "NO TRADE") {
    riskFindings.push(decision.riskResult.reason);
  }
  if (
    decision.riskResult.decision === "WAIT" ||
    !Number.isFinite(decision.riskResult.allowedSizeUsd) ||
    decision.riskResult.allowedSizeUsd <= 0
  ) {
    riskFindings.push("Le moteur de risque n'autorise aucune taille de position.");
  }
  if (
    !Number.isFinite(decision.falseSignalRisk) ||
    decision.falseSignalRisk < 0 ||
    decision.falseSignalRisk > 100 ||
    decision.falseSignalRisk >= 60
  ) {
    riskFindings.push("Risque de faux signal trop élevé.");
  }

  const dataPassed = dataFindings.length === 0;
  const riskPassed = riskFindings.length === 0;
  const sourceIsBuy = decision.decision === "BUY" || decision.decision === "STRONG BUY";
  const decisionFindings: string[] = [];
  if (!sourceIsBuy) decisionFindings.push("Le moteur de décision source ne valide pas un achat.");
  if (!dataPassed) decisionFindings.push("L'agent de vérification des données refuse la validation.");
  if (!riskPassed) decisionFindings.push("L'agent critique des risques refuse la validation.");

  const action: AdvisoryAction =
    decision.decision === "NO TRADE" || decision.riskResult.decision === "NO TRADE"
      ? "NO TRADE"
      : sourceIsBuy && dataPassed && riskPassed
        ? "BUY"
        : "WAIT";

  const reasons = [...new Set([...dataFindings, ...riskFindings, ...decisionFindings])];
  if (reasons.length === 0) reasons.push("Les contrôles de données, de risque et de cohérence sont satisfaits.");
  const recommendedAmountUsd = action === "BUY" ? decision.riskResult.allowedSizeUsd : 0;
  const report: AdvisorReport = {
    pair: decision.pair,
    action,
    sourceDecision: decision.decision,
    score: decision.totalScore,
    dataQuality: decision.dataQuality,
    falseSignalRisk: decision.falseSignalRisk,
    recommendedAmountUsd,
    approvedByRiskEngine: decision.riskResult.decision === "BUY" && decision.riskResult.allowedSizeUsd > 0,
    agents: {
      dataVerifier: { passed: dataPassed, findings: dataFindings },
      riskCritic: { passed: riskPassed, findings: riskFindings },
      decisionReviewer: { passed: decisionFindings.length === 0, findings: decisionFindings },
    },
    reasons,
    message: buildAdvisorMessage(decision, action, recommendedAmountUsd, reasons),
    observedAt,
  };

  const memory = options.memory ?? new JsonAdvisorMemory();
  const entry: AdvisorMemoryEntry = {
    id: `${decision.pair}:${observedAt}`,
    observedAt,
    pair: decision.pair,
    decision: decision.decision,
    advisoryAction: action,
    score: decision.totalScore,
    dataQuality: decision.dataQuality,
    falseSignalRisk: decision.falseSignalRisk,
    allowedSizeUsd: recommendedAmountUsd,
    reasons,
  };
  memory.append(entry);
  return report;
}

function buildAdvisorMessage(
  decision: HiveDecision,
  action: AdvisoryAction,
  amount: number,
  reasons: string[],
): string {
  return [
    "BORIS HIVE — CONSEILLER FINANCIER",
    "",
    `ACTIF : ${decision.asset}`,
    `PAIRE : ${decision.pair}`,
    `RECOMMANDATION : ${action}`,
    `SCORE : ${decision.totalScore}/100`,
    `QUALITÉ DES DONNÉES : ${decision.dataQuality}/100`,
    `RISQUE DE FAUX SIGNAL : ${decision.falseSignalRisk}/100`,
    `MONTANT INDICATIF : ${amount.toFixed(2)} USD`,
    "",
    "CONTRE-ANALYSE :",
    ...reasons.map((reason) => `- ${reason}`),
    "",
    "MODE CONSEIL UNIQUEMENT — AUCUN ORDRE N'EST ENVOYÉ.",
  ].join("\n");
}
