import fs from "node:fs";
import path from "node:path";

const token = process.env.TELEGRAM_BOT_TOKEN;
const chatId = process.env.TELEGRAM_CHAT_ID;
if (!token || !chatId) {
  throw new Error("Configuration manquante : TELEGRAM_BOT_TOKEN et TELEGRAM_CHAT_ID doivent être définis dans GitHub Actions Secrets.");
}

const pairs = ["XBTUSD", "ETHUSD"];
const stateDir = ".boris-lite";
const statePath = path.join(stateDir, "state.json");
fs.mkdirSync(stateDir, { recursive: true });
let state = {};
try { state = JSON.parse(fs.readFileSync(statePath, "utf8")); } catch {}

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Kraken HTTP ${response.status}`);
  const json = await response.json();
  if (json.error?.length) throw new Error(json.error.join(", "));
  return json.result;
}
function ema(values, period) {
  const k = 2 / (period + 1);
  return values.slice(1).reduce((acc, value) => acc * (1 - k) + value * k, values[0]);
}
function rsi(values, period = 14) {
  let gains = 0, losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    if (change > 0) gains += change; else losses -= change;
  }
  const avgGain = gains / period, avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}
function fmt(value) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: value >= 100 ? 2 : 4 }).format(value);
}

const lines = [
  "BORIS WEALTH HIVE LITE",
  "Surveillance Kraken • BTC / ETH • Données publiques",
  "Lecture seule — aucun ordre ni retrait n'est possible.",
  ""
];
const nextState = { ...state };
for (const pair of pairs) {
  try {
    const [tickerResult, ohlcResult] = await Promise.all([
      getJson(`https://api.kraken.com/0/public/Ticker?pair=${pair}`),
      getJson(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=60`)
    ]);
    const ticker = Object.values(tickerResult)[0];
    const candles = Object.entries(ohlcResult).find(([key, value]) => key !== "last" && Array.isArray(value))?.[1];
    if (!ticker || !candles || candles.length < 55) throw new Error("Historique OHLC insuffisant.");
    // Exclude the still-open hourly candle from indicator calculations.
    const closes = candles.slice(0, -1).map(candle => Number(candle[4])).filter(Number.isFinite);
    if (closes.length < 50) throw new Error("Pas assez de bougies clôturées.");
    const price = Number(ticker.c[0]);
    const fast = ema(closes.slice(-50), 20);
    const slow = ema(closes.slice(-50), 50);
    const momentum = rsi(closes, 14);
    let signal = "ATTENTE";
    let explanation = "Tendance non confirmée : aucune entrée proposée.";
    if (fast > slow && closes.at(-1) > fast && momentum >= 50 && momentum <= 68) {
      signal = "CONFIGURATION HAUSSIÈRE";
      explanation = "EMA20 au-dessus de l'EMA50, cours au-dessus de l'EMA20 et RSI modéré. Configuration à étudier, pas un ordre d'achat.";
    } else if (fast < slow && closes.at(-1) < fast && momentum < 45) {
      signal = "TENDANCE BAISSIÈRE";
      explanation = "EMA20 sous EMA50 et momentum faible. Éviter une nouvelle entrée ; aucune vente automatique.";
    }
    const previous = state[pair] || {};
    const movePct = previous.price ? Math.abs((price - previous.price) / previous.price) * 100 : 999;
    const changed = previous.signal !== signal;
    const due = !previous.sentAt || Date.now() - Date.parse(previous.sentAt) >= 24 * 60 * 60 * 1000;
    const moved = movePct >= 1.5;
    if (changed || due || moved) {
      lines.push(
        `${pair === "XBTUSD" ? "BTC" : "ETH"} / USD — ${signal}`,
        `Prix : ${fmt(price)} USD | RSI 14 : ${momentum.toFixed(1)}`,
        `EMA20 : ${fmt(fast)} | EMA50 : ${fmt(slow)}`,
        explanation,
        ""
      );
      nextState[pair] = { signal, price, sentAt: new Date().toISOString() };
    } else {
      nextState[pair] = { ...previous, price };
    }
    console.log(`${pair}: ${signal}; price=${price}; RSI=${momentum.toFixed(1)}`);
  } catch (error) {
    lines.push(`${pair} — DONNÉES INDISPONIBLES : ${error.message}`, "");
    console.error(`${pair}: ${error.message}`);
  }
}

if (lines.length === 4) {
  console.log("Aucun changement de signal ni mouvement significatif : notification ignorée.");
} else {
  lines.push("Capital déclaré : 0 USD. Montant à engager : 0 USD.");
  lines.push("Les signaux sont indicatifs ; frais, liquidité et disponibilité locale restent à vérifier avant toute décision.");
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: lines.join("\\n"), disable_web_page_preview: true }),
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json();
  if (!response.ok || result.ok !== true) throw new Error(`Échec Telegram : ${result.description || response.status}`);
  console.log("Notification Telegram envoyée.");
}
fs.writeFileSync(statePath, JSON.stringify(nextState, null, 2));
