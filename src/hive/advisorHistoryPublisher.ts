import type { AdvisorReport } from "./advisorOrchestrator.js";

export async function publishAdvisorReport(
  report: AdvisorReport,
  env: NodeJS.ProcessEnv = process.env,
): Promise<boolean> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const secret = env.BORIS_HIVE_INGEST_SECRET?.trim();
  if (!baseUrl || !secret) {
    console.log("BORIS HIVE durable history skipped: Supabase ingestion is not configured.");
    return false;
  }
  try {
    const response = await fetch(\`\${baseUrl}/functions/v1/boris-hive-ingest\`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-boris-hive-secret": secret },
      body: JSON.stringify({ report }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.warn(\`BORIS HIVE durable history rejected by Supabase (HTTP \${response.status}).\`);
      return false;
    }
    return true;
  } catch (error) {
    console.warn("BORIS HIVE durable history could not be published:",
      error instanceof Error ? error.message : error);
    return false;
  }
}
