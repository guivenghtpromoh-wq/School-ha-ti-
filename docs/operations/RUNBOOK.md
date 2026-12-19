# Guide d'exploitation — SCHOOL HAÏTI

## Démarrage et configuration
- Utiliser Node.js 24.12 ou une version ultérieure compatible avec `package.json` et les commandes définies dans `package.json`.
- Fournir les variables requises par `src/server/env.ts` via le gestionnaire de secrets de l'hébergeur.
- Ne jamais copier de secrets dans un ticket, un commit ou une capture d'écran.
- En production, le serveur doit recevoir `PORT` depuis l'hébergeur, avoir PostgreSQL TLS validé, Redis protégé et le fournisseur de stockage sélectionné explicitement configuré.
- Le stockage local est réservé au développement/test. En production, une erreur du fournisseur de stockage sélectionné doit faire échouer l'upload sans repli local ou inter-fournisseur.

## Vérifications quotidiennes
1. Contrôler l'état du service et du health check.
2. Vérifier les erreurs HTTP 5xx, les refus d'authentification anormaux et les erreurs de connexion PostgreSQL/Redis/S3.
3. Vérifier l'espace et la durée de rétention des sauvegardes.
4. Contrôler les tâches de notifications et les journaux d'audit.
5. Ne pas exporter de dossiers médicaux ou de données d'élèves dans les logs de diagnostic.

## Sauvegarde et restauration
- Procédure et scripts: `docs/operations/POSTGRES_BACKUP_RESTORE.md`, `scripts/backup-postgres.sh` et `scripts/restore-postgres.sh`.
- Commandes: `npm run db:backup` et `npm run db:restore`, après configuration des variables documentées dans la procédure.
- Programmer les sauvegardes PostgreSQL et du bucket privé dans l'infrastructure d'hébergement; les scripts ne créent pas eux-mêmes une planification.
- Conserver les sauvegardes séparément de l'environnement de production et la clé de chiffrement dans un coffre distinct.
- Tester régulièrement une restauration sur un environnement isolé et mesurer RPO/RTO.
- Avant toute migration, confirmer qu'une sauvegarde récente a été restaurée avec succès.
- Les fichiers de base de données locale et les uploads de test ne sont pas des sauvegardes de production.

## Incident de sécurité
1. Désactiver les sessions ou comptes affectés si nécessaire.
2. Révoquer les secrets exposés chez chaque fournisseur et renouveler les variables dans le coffre de secrets.
3. Préserver les journaux et les éléments de preuve; ne pas les modifier.
4. Vérifier l'accès aux données et l'étendue potentielle de l'incident.
5. Documenter l'heure, les systèmes touchés, les actions et la restauration.
6. Ne jamais supprimer des traces pour masquer un incident.

## Nettoyage des données de démonstration
Utiliser le registre Direction et marquer chaque identifiant exact comme test avec une justification. Vérifier la liste avant de confirmer le nettoyage. L'outil ne supprime pas les comptes, élèves, notes, présences, paiements ou écritures comptables.

## Références
- `docs/security/SECURITY.md`
- `docs/database/MIGRATIONS.md`
- `docs/data/DATA_CLEANUP.md`
- `docs/quality/TESTING.md`
