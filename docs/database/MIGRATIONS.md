# Base de données et migrations

## Constat
Les fichiers SQL `0001` à `0011` présents dans le dépôt sont des migrations vides fonctionnellement (`SELECT 1;`). Le gestionnaire les enregistre comme appliquées, mais elles ne créent pas les tables de `src/db/schema.ts`.

La migration `0012_initial_schema.sql` est générée depuis `src/db/schema.ts` et crée le schéma complet pour une base vide. Le snapshot Drizzle correspondant est conservé dans `migrations/meta/`.

## Risque
Une base neuve peut ne pas avoir les tables métier attendues. Une base existante peut avoir été créée manuellement ou par un processus externe non versionné. Il ne faut pas supposer que toutes les bases ont le même schéma.

## Procédure sûre
1. Faire une sauvegarde PostgreSQL complète et tester sa restauration.
2. Exporter le schéma réel de chaque environnement (sans données personnelles).
3. Comparer les tables, colonnes, contraintes, index et clés étrangères à `src/db/schema.ts`.
4. Écrire des migrations SQL incrémentales et relisibles pour les écarts constatés.
5. Tester sur une copie de la base, puis sur une base vide.
6. Vérifier les données, les contraintes et les performances avant déploiement.
7. Ne jamais utiliser un `DROP`, `TRUNCATE` ou une synchronisation destructive automatique sur la base réelle.

## Dernière migration ajoutée sur la branche de travail

- `0019_virtual_classrooms.sql` crée les séances virtuelles planifiées et les enregistrements de présence, avec clés étrangères, contrainte d’unicité par séance/utilisateur, contraintes de statut/durée et index de consultation.
- Cette migration est ajoutée à la branche `feat/school-haiti-complete-platform`. Elle n’a pas été exécutée sur une base de production.
- Avant toute mise en production, vérifier que chaque environnement possède bien la baseline adoptée et que la sauvegarde PostgreSQL est restaurable.

## Blocage
Aucun accès à la base de production ni export de son schéma n'était disponible pendant cette passe. La baseline est donc validée uniquement pour une base vide; l'adoption sur une base existante reste bloquée jusqu'à comparaison et sauvegarde.


## Exécution concurrente des migrations

Sur PostgreSQL, `initDatabase()` acquiert un verrou consultatif PostgreSQL dédié avant de lire l'état du schéma et conserve la même connexion jusqu'à la fin des migrations. Les autres instances attendent ce verrou au lieu d'exécuter simultanément les mêmes fichiers SQL. Le verrou est libéré dans un bloc `finally` même lorsqu'une migration échoue.

En mode test, chaque processus utilise une instance PGlite en mémoire et ignore `DATABASE_URL` afin qu'une variable d'environnement locale ne puisse pas rediriger les tests vers une base distante.

## Garde-fou pour une base existante
Au démarrage, `initDatabase()` vérifie si le schéma PostgreSQL contient déjà des tables métier. Si oui et si `0012_initial_schema` n'est pas enregistrée comme appliquée, le démarrage s'arrête volontairement. Cela évite de rejouer une baseline sur une base de production préexistante.

Pour une base existante:
1. Faire une sauvegarde PostgreSQL et tester sa restauration.
2. Comparer toutes les tables/colonnes/index/contraintes réels à `src/db/schema.ts`.
3. Préparer les migrations d'évolution manquantes et les tester sur une copie.
4. Marquer la baseline comme adoptée uniquement après validation du schéma existant; ne pas exécuter la baseline complète sur une base déjà peuplée.

Pour une base vide, laisser le mécanisme de migrations appliquer les fichiers SQL versionnés dans l’ordre lexical. Les migrations incrémentales postérieures à `0012` doivent être conservées et exécutées après la baseline.
