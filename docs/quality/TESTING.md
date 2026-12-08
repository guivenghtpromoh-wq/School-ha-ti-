# Tests et qualité

## Vérifications configurées
Un workflow GitHub Actions `.github/workflows/ci.yml` a été ajouté pour exécuter:
1. `npm run typecheck`
2. `npm test`
3. `npm run build`

Le script de vérification TypeScript utilise `tsc --noEmit`; le compilateur TypeScript est ajouté aux dépendances de développement.

## Tests ajoutés
- Rejet de jetons de session mal formés avec des segments supplémentaires.
- Rejet des téléversements pré-signés avec MIME/extension non autorisés.
- Rejet des fichiers pré-signés dépassant 15 Mo.

## État
Aucun résultat GitHub Actions n'était disponible lors de cette passe. Le statut de déploiement Vercel de la branche était en attente. Les tests et le build ne sont donc pas déclarés réussis.

## À exécuter avant fusion
- Tests complets sur une base PGlite neuve et une copie PostgreSQL.
- Tests IDOR multi-établissement sur les dix modules.
- Tests des relations et transactions de stock, prêts et paie.
- Tests d'accès aux dossiers médicaux et disciplinaires.
- Tests de régression finance, reçus, bulletins, présence, MFA et WebSocket.
