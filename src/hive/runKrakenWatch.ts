import { runKrakenWatch } from "./krakenMonitor.js";
import { sendBorisNotification } from "./telegramBoris.js";

try {
  const result = await runKrakenWatch();
  if (process.argv.includes("--test-notification")) {
    const sent = await sendBorisNotification(
      [
        "BORIS WEALTH HIVE — TEST DE CONNEXION",
        "",
        "Test manuel demandé depuis GitHub Actions.",
        `Marchés Kraken vérifiés : ${result.checked}`,
        `Alertes de marché : ${result.warnings}`,
        `Erreurs de données : ${result.failures}`,
        "",
        "Mode lecture seule. Aucun ordre n'a été envoyé.",
      ].join("\n"),
    );
    if (!sent) {
      console.error(
        "Telegram test could not be sent. Check TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.",
      );
      process.exitCode = 1;
    } else {
      console.log("BORIS HIVE test notification sent.");
    }
  }
} catch (error) {
  console.error("BORIS HIVE Kraken watch failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
