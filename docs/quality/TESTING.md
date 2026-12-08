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
Premier passage CI: installation des dépendances réussie; le typecheck a révélé une incompatibilité TypeScript/WebCrypto sur les buffers décodés dans `src/api/client.ts`. Le code a été corrigé avec un typage explicite `BufferSource`. Un nouveau passage CI doit confirmer ce correctif; les tests et le build ne sont pas déclarés réussis tant que ce run n'est pas terminé. Le déploiement de prévisualisation Vercel de la branche a été signalé Ready.

## À exécuter avant fusion
- Tests complets sur une base PGlite neuve et une copie PostgreSQL.
- Tests IDOR multi-établissement sur les dix modules.
- Tests des relations et transactions de stock, prêts et paie.
- Tests d'accès aux dossiers médicaux et disciplinaires.
- Tests de régression finance, reçus, bulletins, présence, MFA et WebSocket.


## Limite lint
Le script historique `npm run lint` est encore un placeholder qui affiche un message sans analyser le code. Il ne doit pas être considéré comme une preuve de qualité. Le pipeline utilise actuellement le typecheck TypeScript, les tests Vitest et le build Vite. Une configuration ESLint complète doit être introduite séparément avec une correction progressive des avertissements du dépôt.
