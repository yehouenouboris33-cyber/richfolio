# BORIS WEALTH HIVE INTELLIGENCE PRO — Architecture

## Objectif
Infrastructure d'intelligence financière modulaire, sécurisée et auditable construite par-dessus le dépôt Richfolio existant.

## Principes non négociables
- Capital réel uniquement (jamais inventé)
- Capital = 0 → NO TRADE
- Pas d'effet de levier, pas de vente à découvert
- Risk Engine a un droit de veto absolu
- Mode Kraken initial : READ ONLY
- Secrets uniquement en variables d'environnement / GitHub Secrets

## Modules livrés (v0.1)

| Module | Fichier | Rôle |
|--------|---------|------|
| Kraken Client | `src/kraken/client.ts` | API publique (Ticker, OHLC, Depth, AssetPairs, SystemStatus) |
| Risk Engine | `src/hive/riskEngine.ts` | Calcul taille de position + veto |
| Decision Engine | `src/hive/decisionEngine.ts` | Score /100 + décision finale |
| Telegram BORIS | `src/hive/telegramBoris.ts` | Format de notification exact |

## Score quantitatif (configurable)

- Analyse technique : 25
- Momentum & volumes : 20
- Tendance multi-timeframe : 15
- Liquidité & qualité marché : 15
- Fondamental & actualités : 15
- Rapport rendement/risque : 10

Seuils :
- 85–100 → STRONG BUY (sous réserve Risk Engine)
- 70–84 → BUY
- 50–69 → WAIT
- < 50 → WAIT

## Prochaines étapes prioritaires
1. Brancher le client Kraken dans le pipeline crypto existant
2. Injecter le Risk Engine avant toute recommandation
3. Remplacer/compléter le format Telegram par le template BORIS
4. Historisation des signaux
5. Paper trading

## Profil d'investissement (configuration initiale)
- Pays : Burkina Faso
- Plateforme : Kraken
- Expérience : débutant
- Risque : modéré
- Capital actuel : 0 USD (à mettre à jour uniquement avec solde réel vérifié)
- Versement mensuel indicatif : 25–50 USD (jamais traité comme disponible)
