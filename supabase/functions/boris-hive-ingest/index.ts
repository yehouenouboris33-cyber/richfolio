import { createClient } from "jsr:@supabase/supabase-js@2";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed." }, 405);
  const expectedSecret = Deno.env.get("HIVE_INGEST_SECRET");
  const ownerUserId = Deno.env.get("HIVE_OWNER_USER_ID");
  const suppliedSecret = req.headers.get("x-boris-hive-secret") ?? "";
  if (!expectedSecret || !ownerUserId || !constantTimeEqual(suppliedSecret, expectedSecret)) {
    return json({ ok: false, error: "Unauthorized." }, 401);
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("BORIS HIVE ingestion is missing Supabase service configuration.");
    return json({ ok: false, error: "Server configuration unavailable." }, 503);
  }

  const body = await req.json().catch(() => null) as { report?: Record<string, unknown> } | null;
  const report = body?.report;
  if (!report || typeof report !== "object") return json({ ok: false, error: "Invalid report." }, 400);
  const observedAt = report.observedAt;
  const pair = report.pair;
  const sourceDecision = report.sourceDecision;
  const action = report.action;
  const reasons = report.reasons;
  const agents = report.agents;
  if (
    typeof observedAt !== "string" || !Number.isFinite(Date.parse(observedAt)) ||
    typeof pair !== "string" || !/^[A-Z0-9]{3,20}$/.test(pair) ||
    !["STRONG BUY", "BUY", "HOLD", "WAIT", "NO TRADE"].includes(String(sourceDecision)) ||
    !["BUY", "WAIT", "NO TRADE"].includes(String(action)) ||
    !isNumber(report.score) || report.score < 0 || report.score > 100 ||
    !isNumber(report.dataQuality) || report.dataQuality < 0 || report.dataQuality > 100 ||
    !isNumber(report.falseSignalRisk) || report.falseSignalRisk < 0 || report.falseSignalRisk > 100 ||
    !isNumber(report.recommendedAmountUsd) || report.recommendedAmountUsd < 0 ||
    typeof report.approvedByRiskEngine !== "boolean" ||
    !Array.isArray(reasons) || reasons.length > 12 ||
    !reasons.every((reason) => typeof reason === "string" && reason.length <= 300) ||
    !agents || typeof agents !== "object" || JSON.stringify(agents).length > 8000
  ) return json({ ok: false, error: "Report fields failed validation." }, 400);

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await admin.from("advisor_history").insert({
    user_id: ownerUserId,
    observed_at: new Date(observedAt).toISOString(),
    pair,
    source_decision: sourceDecision,
    advisory_action: action,
    score: report.score,
    data_quality: report.dataQuality,
    false_signal_risk: report.falseSignalRisk,
    recommended_amount_usd: report.recommendedAmountUsd,
    approved_by_risk_engine: report.approvedByRiskEngine,
    agents,
    reasons,
  });
  if (error) {
    console.error("BORIS HIVE advisor history insert failed:", error.message);
    return json({ ok: false, error: "Could not save advisor history." }, 500);
  }
  return json({ ok: true });
});
