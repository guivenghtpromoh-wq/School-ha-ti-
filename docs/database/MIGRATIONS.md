# Base de données et migrations

## Constat
Les fichiers SQL `0001` à `0011` présents dans le dépôt sont des migrations vides fonctionnellement (`SELECT 1;`). Le gestionnaire les enregistre comme appliquées, mais elles ne créent pas les tables de `src/db/schema.ts`.

La migration `0012_demo_data_registry.sql` ajoute uniquement la table de registre des données de démonstration.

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

## Blocage
Aucun accès à la base de production ni export de son schéma n'était disponible pendant cette passe. La création du schéma initial complet reste donc ouverte.
