# Sauvegarde et restauration PostgreSQL

Les scripts de ce dépôt fournissent une procédure manuelle contrôlée. Ils ne configurent pas une planification, un stockage externe ou des identifiants chez l'hébergeur.

## Sauvegarde chiffrée

Prérequis: `pg_dump`, `openssl` et `sha256sum` installés sur l'hôte d'exploitation.

Définir les variables dans un gestionnaire de secrets ou dans la session sécurisée (ne pas les committer):

- `BACKUP_SOURCE_DATABASE_URL`: URL PostgreSQL source.
- `BACKUP_ENCRYPTION_KEY`: phrase secrète forte et unique, conservée séparément des sauvegardes.
- `BACKUP_DIR`: répertoire de destination (facultatif; défaut `./backups`).

Exécuter `bash scripts/backup-postgres.sh`. Le script crée un dump au format custom, le chiffre avec OpenSSL AES-256-CBC/PBKDF2, écrit un fichier SHA-256 et limite les permissions locales. Copier ensuite les deux fichiers vers un stockage de sauvegarde distinct de l'hôte et vérifier leur rétention. Le fichier de clé ne doit jamais être stocké à côté du dump.

## Restauration sur une base isolée et vide

Prérequis: `pg_restore`, `psql`, `openssl` et `sha256sum`.

Définir:

- `BACKUP_FILE`: chemin du dump chiffré.
- `BACKUP_ENCRYPTION_KEY`: même phrase secrète que pour le chiffrement.
- `RESTORE_DATABASE_URL`: base cible isolée, précréée et vide.
- `PRODUCTION_DATABASE_URL`: URL de production utilisée comme garde-fou de comparaison.
- `RESTORE_TARGET_APPROVED=YES`: confirmation explicite après vérification indépendante de l'identité de la cible.

Exécuter `bash scripts/restore-postgres.sh`. Le script vérifie le checksum, déchiffre dans un fichier temporaire à permissions privées, valide le format du dump, refuse une URL strictement identique à celle de production et refuse toute base cible contenant déjà des tables utilisateur. Il n'utilise ni `--clean` ni `--create`.

**Limites importantes:** la comparaison d'URL ne détecte pas deux URL différentes qui pointent vers le même cluster/base. Avant de confirmer, comparer l'identité réelle du serveur et le nom de base avec ceux de la production. Le script ne peut pas prouver à lui seul que la cible est isolée. Une restauration réussie doit être suivie de contrôles applicatifs, contraintes, comptes, pièces jointes et permissions.

## Validation opérationnelle requise

L'exécution réelle de ces scripts contre les environnements de l'organisation n'a pas été effectuée dans cette branche: aucun identifiant de base, coffre de secrets ni destination de sauvegarde externe n'est disponible ici. Avant la mise en production, l'équipe d'exploitation doit réaliser un exercice complet sur une base isolée, mesurer RPO/RTO, vérifier la restauration des fichiers privés et configurer la planification/rétention côté hébergeur.
