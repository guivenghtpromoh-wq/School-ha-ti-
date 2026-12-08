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
Le premier passage a révélé une incompatibilité TypeScript/WebCrypto dans `src/api/client.ts`; elle a été corrigée avec un typage explicite `BufferSource`. Un passage CI ultérieur a confirmé le typecheck, les 17 suites (144/144 tests) et le build frontend. L'étape de commit automatique de la baseline a ensuite échoué à cause d'une mise à jour concurrente de la branche; le workflow a été renforcé avec fetch/rebase et trois tentatives de push. Un nouveau CI vérifie également le découpage à la demande des modules du tableau de bord. Le preview Vercel a été signalé Ready.

## À exécuter avant fusion
- Tests complets sur une base PGlite neuve et une copie PostgreSQL.
- Tests IDOR multi-établissement sur les dix modules.
- Tests des relations et transactions de stock, prêts et paie.
- Tests d'accès aux dossiers médicaux et disciplinaires.
- Tests de régression finance, reçus, bulletins, présence, MFA et WebSocket.


## Limite lint
Le script historique `npm run lint` est encore un placeholder qui affiche un message sans analyser le code. Il ne doit pas être considéré comme une preuve de qualité. Le pipeline utilise actuellement le typecheck TypeScript, les tests Vitest et le build Vite. Une configuration ESLint complète doit être introduite séparément avec une correction progressive des avertissements du dépôt.
