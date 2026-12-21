/**
 * Risk Management Engine — BORIS WEALTH HIVE INTELLIGENCE PRO
 * Capital = 0 or insufficient → NO TRADE. No leverage or short selling.
 */
export type Decision = "STRONG BUY" | "BUY" | "HOLD" | "WAIT" | "SELL" | "NO TRADE";

export interface RiskInput {
  availableCapitalUsd: number;
  monthlyContributionUsd?: number;
  entryPrice: number;
  invalidationPrice: number;
  riskPctOfCapital?: number;
  estimatedFeesPct?: number;
  spreadPct?: number;
  ordermin?: number | null;
  costmin?: number | null;
  existingExposureUsd?: number;
  maxPositionPct?: number;
}

export interface RiskResult {
  decision: Decision;
  allowedSizeUsd: number;
  reason: string;
  riskAmountUsd: number;
  notes: string[];
}

function blocked(reason: string, notes: string[] = []): RiskResult {
  return {
    decision: "WAIT",
    allowedSizeUsd: 0,
    reason,
    riskAmountUsd: 0,
    notes,
  };
}

export function evaluateRisk(input: RiskInput): RiskResult {
  const notes: string[] = [];
  const capital = input.availableCapitalUsd;

  if (!Number.isFinite(capital) || capital < 0) {
    return blocked("Solde disponible invalide", [
      "Le capital doit être un nombre fini et positif ou nul.",
    ]);
  }

  if (capital === 0) {
    return {
      decision: "NO TRADE",
      allowedSizeUsd: 0,
      reason: "CAPITAL INSUFFISANT — solde vérifié = 0 USD",
      riskAmountUsd: 0,
      notes: [
        "Aucun capital disponible.",
        "Un versement prévu n'est jamais un solde disponible.",
      ],
    };
  }

  const riskPct = input.riskPctOfCapital ?? 0.01;
  const feesPct = (input.estimatedFeesPct ?? 0.26) / 100;
  const spreadPct = (input.spreadPct ?? 0) / 100;
  const maxPosPct = input.maxPositionPct ?? 0.1;
  const existingExposure = input.existingExposureUsd ?? 0;
  const ordermin = input.ordermin ?? null;
  const costmin = input.costmin ?? null;

  if (
    ![
      input.entryPrice,
      input.invalidationPrice,
      riskPct,
      feesPct,
      spreadPct,
      maxPosPct,
      existingExposure,
    ].every(Number.isFinite) ||
    input.entryPrice <= 0 ||
    riskPct <= 0 ||
    riskPct > 0.05 ||
    feesPct < 0 ||
    spreadPct < 0 ||
    feesPct + spreadPct >= 1 ||
    maxPosPct <= 0 ||
    maxPosPct > 1 ||
    existingExposure < 0
  ) {
    return blocked("Paramètres de risque invalides", [
      "Vérifier le capital, l'exposition, les prix, les frais et les limites de risque.",
    ]);
  }

  if (
    (costmin !== null && (!Number.isFinite(costmin) || costmin < 0)) ||
    (ordermin !== null && (!Number.isFinite(ordermin) || ordermin <= 0))
  ) {
    return blocked("Minimum d'ordre Kraken invalide", [
      "Les minimums Kraken doivent provenir des métadonnées vérifiées de la paire.",
    ]);
  }

  // This engine only sizes long spot purchases. A long invalidation level
  // must be strictly below entry; accepting an above-entry level would invert
  // the risk calculation and could overstate the permitted position.
  if (
    !Number.isFinite(input.invalidationPrice) ||
    input.invalidationPrice <= 0 ||
    input.invalidationPrice >= input.entryPrice
  ) {
    return {
      decision: "WAIT",
      allowedSizeUsd: 0,
      reason: "Niveau d'invalidation invalide pour une position spot longue",
      riskAmountUsd: Math.round(capital * riskPct * 100) / 100,
      notes: [
        "Le niveau d'invalidation doit être strictement inférieur au prix d'entrée.",
      ],
    };
  }

  const stopDistance =
    (input.entryPrice - input.invalidationPrice) / input.entryPrice;
  if (stopDistance <= 0 || !Number.isFinite(stopDistance)) {
    return blocked("Distance d'invalidation invalide", [
      "Impossible de calculer la taille de position.",
    ]);
  }

  const riskAmount = capital * riskPct;
  // Include both taker fees and one full quoted spread in the stop-loss
  // distance. The cash cap also reserves the entry-side fee and half-spread.
  const effectiveLossPct = stopDistance + 2 * feesPct + spreadPct;
  const sizeByRisk = riskAmount / effectiveLossPct;
  const maxByCapital = Math.max(
    0,
    capital * maxPosPct - existingExposure,
  );
  const entryCashBuffer = 1 + feesPct + spreadPct / 2;
  let allowed = Math.min(sizeByRisk, maxByCapital / entryCashBuffer);

  if (costmin !== null && allowed < costmin) {
    notes.push(`Taille calculée < costmin Kraken (${costmin} USD)`);
    allowed = 0;
  }
  if (ordermin !== null) {
    const minNotional = ordermin * input.entryPrice;
    if (allowed < minNotional) {
      notes.push(
        `Taille calculée < ordermin Kraken (≈ ${minNotional.toFixed(2)} USD)`,
      );
      allowed = 0;
    }
  }

  if (!Number.isFinite(allowed) || allowed <= 0) {
    return {
      decision: "NO TRADE",
      allowedSizeUsd: 0,
      reason: "Taille calculée insuffisante après frais / minimums d'ordre",
      riskAmountUsd: Math.round(riskAmount * 100) / 100,
      notes,
    };
  }

  return {
    decision: "BUY",
    allowedSizeUsd: Math.round(allowed * 100) / 100,
    reason: "Risque acceptable selon les règles de préservation du capital",
    riskAmountUsd: Math.round(riskAmount * 100) / 100,
    notes,
  };
}

export function isTradeAllowed(result: RiskResult): boolean {
  return (
    result.decision !== "NO TRADE" &&
    result.decision !== "WAIT" &&
    result.allowedSizeUsd > 0
  );
}
