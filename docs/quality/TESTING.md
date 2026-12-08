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
Le premier passage a révélé une incompatibilité TypeScript/WebCrypto dans `src/api/client.ts`; elle a été corrigée avec un typage explicite `BufferSource`. Le CI final passe le typecheck, les 17 suites (144/144 tests), le build frontend et le commit de la baseline `0012_initial_schema.sql` avec son snapshot Drizzle. Le tableau de bord charge désormais ses modules à la demande et les dépendances React/icônes sont séparées en chunks; le plus gros chunk produit est sous 500 kB. Le preview Vercel est Ready.

## À exécuter avant fusion
- Tests complets sur une base PGlite neuve et une copie PostgreSQL.
- Tests IDOR multi-établissement sur les dix modules.
- Tests des relations et transactions de stock, prêts et paie.
- Tests d'accès aux dossiers médicaux et disciplinaires.
- Tests de régression finance, reçus, bulletins, présence, MFA et WebSocket.


## Limite lint
Le script historique `npm run lint` est encore un placeholder qui affiche un message sans analyser le code. Il ne doit pas être considéré comme une preuve de qualité. Le pipeline utilise actuellement le typecheck TypeScript, les tests Vitest et le build Vite. Une configuration ESLint complète doit être introduite séparément avec une correction progressive des avertissements du dépôt.
