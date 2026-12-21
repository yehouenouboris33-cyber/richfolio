# BORIS WEALTH HIVE INTELLIGENCE PRO — Architecture

## Objectif
Infrastructure d'intelligence financière modulaire, sécurisée et auditable construite par-dessus Richfolio.

## Principes non négociables
- Capital réel uniquement (jamais inventé).
- Capital disponible nul ou non vérifié → NO TRADE.
- Pas d'effet de levier, pas de vente à découvert.
- Risk Engine avec droit de veto.
- Kraken en lecture seule : aucun endpoint de placement d'ordre.
- Secrets uniquement dans les variables d'environnement / GitHub Secrets.
- Une décision générée n'est jamais une exécution d'ordre.

## Modules livrés / intégrés

| Module | Fichier | Rôle |
|---|---|---|
| Kraken Client | `src/kraken/client.ts` | Ticker, AssetPairs, OHLC et récupération des bougies clôturées |
| Kraken Private Client | `src/kraken/privateClient.ts` | BalanceEx et TradeVolume en lecture seule ; solde USD et frais taker réels |
| Technical Analysis | `src/hive/technicalAnalysis.ts` | EMA20/EMA50, RSI14, ATR14 et alignement H1/H4/D1 |
| Kraken Monitor | `src/hive/krakenMonitor.ts` | Surveillance du spread, statut du marché et qualité des données |
| Kraken Decision Adapter | `src/hive/krakenDecisionAdapter.ts` | Relie les données Kraken aux moteurs de décision et de risque |
| Risk Engine | `src/hive/riskEngine.ts` | Taille de position, contrôles des minimums, veto sur les entrées invalides |
| Decision Engine | `src/hive/decisionEngine.ts` | Score /100 et décision consultative |
| Telegram BORIS | `src/hive/telegramBoris.ts` | Notifications Telegram |
| News | `src/fetchNews.ts` | NewsAPI + filtrage du sentiment par Gemini, si les clés sont disponibles |

## Score quantitatif

- Analyse technique : 25
- Momentum & volumes : 20
- Tendance multi-timeframe : 15
- Liquidité & qualité marché : 15
- Fondamental & actualités : 15
- Rapport rendement/risque : 10

Seuils :
- 85–100 → STRONG BUY (sous réserve des contrôles de risque et de qualité)
- 70–84 → BUY
- 50–69 → WAIT
- < 50 → WAIT

Une analyse technique seule ne peut pas déclencher BUY : un verdict de sentiment actualités validé est requis. En l'absence de NEWS_API_KEY, de verdict Gemini ou de données suffisantes, le moteur reste en WAIT.

## Automatisations
- Le workflow Crypto Monitor exécute le module Kraken lors des événements crypto.
- Le planificateur Cloudflare cible `yehouenouboris33-cyber/richfolio` et son déploiement est automatisé par `.github/workflows/deploy-scheduler.yml` après fusion sur `main`, si les secrets Cloudflare sont configurés.
- Le workflow manuel `boris-test` permet de vérifier Kraken + Telegram.
- Le solde USD disponible est lu via Kraken BalanceEx : solde détenu moins montants réservés. Les crédits sont volontairement exclus pour respecter l'interdiction d'emprunt.
- Seuls les portefeuilles USD/ZUSD comptent comme liquidités disponibles ; USDT/USDC ne sont pas convertis en USD et ne financent donc pas un achat dans cette version.
- Les frais taker réels sont lus via Kraken TradeVolume pour chaque paire ; sans frais vérifiés, le moteur reste en WAIT. Sans clés privées read-only valides, le capital reste à 0 USD et toute recommandation d'achat est bloquée.
- La clé Kraken doit avoir uniquement la permission `Funds → Query` ; ne jamais activer les permissions d'ordre, de trading ou de retrait.

## Travaux restants
1. Ajouter/valider les secrets `KRAKEN_API_KEY`, `KRAKEN_API_SECRET` (permission Funds → Query uniquement), `NEWS_API_KEY`, `GEMINI_API_KEY_CRYPTO`, `TELEGRAM_BOT_TOKEN` et `TELEGRAM_CHAT_ID`.
2. Pour le déploiement Cloudflare automatique, ajouter `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit + Account: Read), `CLOUDFLARE_ACCOUNT_ID` et `SCHEDULER_GITHUB_TOKEN` (fine-grained PAT limité à ce dépôt, Contents: Read and write).
3. Fusionner la PR après validation ; le workflow déploie le Worker, met à jour son secret `GITHUB_TOKEN` et configure les quatre Cron Triggers. Vérifier le résultat du déploiement dans Actions.
4. Exécuter le test réel Kraken + Telegram depuis Actions.
5. Valider la lecture BalanceEx read-only du solde USD, puis ajouter la lecture des positions et du prix de revient (sans endpoint de trading).
6. Développer la décision SELL/HOLD fondée sur les positions réelles et le prix de revient.
7. Ajouter un journal complet des signaux et le suivi de leur performance.
8. Ajouter un journal de signaux et un paper trading avec frais/spread.
9. Réaliser une période de validation sans argent réel avant toute utilisation opérationnelle.

## Validation automatisée
- `npm run typecheck`
- `npm run format:check`
- `npm test`
- Les trois contrôles sont exécutés dans le workflow CI sur chaque mise à jour de PR.

## Politique de sécurité par défaut
- Solde non vérifié ou absent : 0 USD disponible.
- Aucun dépôt futur n'est compté avant confirmation sur le compte.
- Aucune dette, marge, vente à découvert ou exécution automatique.
