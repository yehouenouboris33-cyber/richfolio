/**
 * Telegram formatter — BORIS WEALTH HIVE.
 * Uses only environment secrets; never logs the bot token.
 */
export async function sendBorisNotification(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.log("Telegram not configured — notification skipped");
    return false;
  }
  const message = text.length > 4000 ? text.slice(0, 3990) + "\n…" : text;
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: message, disable_web_page_preview: true }),
  });
  let payload: { ok?: boolean; description?: string } | null = null;
  try {
    payload = (await response.json()) as { ok?: boolean; description?: string };
  } catch {
    // A non-JSON response is treated as a delivery failure.
  }
  if (!response.ok || payload?.ok !== true) {
    console.error(
      `Telegram send failed: HTTP ${response.status}${payload?.description ? ` — ${payload.description}` : ""}`,
    );
    return false;
  }
  return true;
}
export function formatNoOpportunity(): string {
  return [
    "BORIS WEALTH HIVE INTELLIGENCE PRO",
    "",
    "AUCUNE OPPORTUNITÉ VALIDÉE.",
    "CAPITAL PRÉSERVÉ.",
  ].join("\n");
}
