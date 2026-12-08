# Liste de contrôle de mise en production

## Secrets et accès
- [ ] Révoquer tous les identifiants qui figuraient dans l'ancien `.env.example`.
- [ ] Créer de nouvelles valeurs pour SESSION_SECRET et BOOTSTRAP_ENCRYPTION_KEY.
- [ ] Mettre les secrets uniquement dans le coffre de l'hébergeur.
- [ ] Confirmer que les rôles Direction, Professeur, Élève et Parent respectent le moindre privilège.
- [ ] Vérifier les domaines autorisés, CORS, CSRF, cookies et `trust proxy`.

## Base de données
- [ ] Exporter le schéma de chaque environnement.
- [ ] Comparer les tables réelles à `src/db/schema.ts`.
- [ ] Produire les migrations initiales réelles pour une base vide; les migrations 0001–0011 actuelles sont des placeholders.
- [ ] Tester les migrations sur une copie restaurée et sur une base vide.
- [ ] Vérifier contraintes, index, clés étrangères et intégrité des données.
- [ ] Confirmer une sauvegarde et une restauration testée.

## Services externes
- [ ] PostgreSQL utilise TLS avec validation de certificat.
- [ ] Redis est privé et authentifié.
- [ ] Le bucket S3 est privé, avec CORS et permissions minimales.
- [ ] Vérifier les uploads, téléchargements et URLs pré-signées.
- [ ] Vérifier WebSocket/WebRTC et les URLs d'origine.
- [ ] Vérifier les domaines et certificats HTTPS.

## Qualité
- [ ] `npm run typecheck` passe.
- [ ] `npm test` passe sur une base PGlite neuve.
- [ ] `npm run build` passe.
- [ ] Tests IDOR inter-établissements réussis pour chaque nouveau module.
- [ ] Tests d'accès aux données médicales et disciplinaires réussis.
- [ ] Tests de régression finance, notes, bulletins, présence, MFA et documents réussis.
- [ ] Vérification manuelle des parcours sur ordinateur et mobile.
- [ ] Aucun secret ni donnée réelle de test n'est commité.

## Déploiement et retour arrière
- [ ] Déployer d'abord en préproduction.
- [ ] Vérifier health checks, logs, connexions DB, Redis et S3.
- [ ] Tester les parcours Direction, enseignant, parent et élève.
- [ ] Préparer la version précédente et le plan de rollback.
- [ ] Obtenir la validation du responsable avant la production.

**Ne pas publier si un contrôle obligatoire est en échec ou si le schéma de production n'a pas été inventorié.**
