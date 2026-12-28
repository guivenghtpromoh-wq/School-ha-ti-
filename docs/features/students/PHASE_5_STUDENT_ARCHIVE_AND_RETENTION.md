# Phase 5 — Sortie, archivage sécurisé et validation finale

## Périmètre et décisions

Cette phase complète la machine à états et l'historique immuable livrés en Phase 4. Elle ne supprime aucun dossier scolaire et ne modifie pas les données historiques existantes.

### États de sortie

- `TRANSFERRED` : fin de l'accès scolaire dans l'établissement d'origine ; conservation du dossier et de la preuve du transfert.
- `GRADUATED` : fin de l'accès courant ; conservation du dossier académique nécessaire aux attestations et vérifications.
- `ARCHIVED` : dossier non opérationnel, consultable uniquement par les rôles administratifs autorisés.
- `SUSPENDED` : accès élève suspendu ; réactivation possible via la transition dédiée.

La Direction et l'Administration conservent l'accès administratif historique selon leurs permissions. Les élèves, parents et professeurs ne reçoivent pas d'accès au dossier sorti via le contrôle central de consultation des élèves.

### Révocation d'accès

Lors d'une suspension, d'un transfert, d'une diplomation ou d'un archivage :
- les sessions scolaires persistées du compte élève lié sont révoquées ;
- pour un transfert, une diplomation ou un archivage, le compte élève lié est désactivé ;
- les codes d'activation non utilisés associés au matricule sont révoqués ;
- lors d'une réactivation après suspension, le compte lié est réactivé mais une nouvelle authentification est requise.

Les sessions des parents ne sont pas révoquées globalement : un parent peut être lié à plusieurs enfants. L'accès à chaque enfant reste contrôlé individuellement par son lien familial et son statut.

### Export administratif

L'export JSON :
- est réservé aux utilisateurs authentifiés de Direction/Administration disposant de la permission de gestion des élèves ;
- est limité au tenant courant ;
- contient le dossier administratif, les liens familiaux, les inscriptions annuelles, les changements de classe et les événements métier ;
- n'expose aucun lien de stockage, clé d'objet, document binaire, dossier médical ou incident disciplinaire ;
- utilise `Cache-Control: private, no-store` et une journalisation d'audit.

L'export est une copie de données personnelles : il doit être transmis et stocké par un canal approuvé par l'établissement.

## Conservation et suppression

Aucune durée légale universelle n'est codée en dur. Les durées doivent être définies par l'établissement selon les obligations applicables et la catégorie documentaire, puis validées juridiquement avant activation d'une purge.

Principes obligatoires :
1. Les dossiers élèves et événements administratifs ne sont pas supprimés à la sortie.
2. Les journaux métier immuables ne sont jamais modifiés par l'interface ordinaire.
3. Les documents officiels sont conservés selon la politique approuvée.
4. Les fichiers temporaires ou orphelins ne peuvent être purgés qu'après rapprochement fiable avec les métadonnées et exclusion des pièces officielles.
5. Toute purge autorisée doit être limitée au tenant, journalisée, idempotente et précédée d'une période de quarantaine/restauration.
6. Une demande de suppression ou de rectification doit être traitée selon les règles légales, sans casser les obligations de conservation ni l'intégrité de l'audit.

## Sauvegarde et restauration — procédure de validation

Les scripts opérationnels versionnés sont `scripts/backup-postgres.sh` et `scripts/restore-postgres.sh`, appelés par `npm run db:backup` et `npm run db:restore`.

### Exercice PostgreSQL contrôlé

1. Préparer un environnement de restauration isolé, une base vide et une URL de connexion distincte de la production.
2. Fournir `BACKUP_SOURCE_DATABASE_URL`, `BACKUP_ENCRYPTION_KEY` et, si nécessaire, `BACKUP_DIR` au script de sauvegarde. La clé de chiffrement doit être stockée séparément de l'artefact.
3. Vérifier le fichier `.sha256` généré et transférer l'artefact chiffré vers un emplacement de sauvegarde indépendant.
4. Pour restaurer, fournir `BACKUP_FILE`, `BACKUP_ENCRYPTION_KEY`, `RESTORE_DATABASE_URL`, `PRODUCTION_DATABASE_URL` et `RESTORE_TARGET_APPROVED=YES` uniquement après vérification manuelle de la cible isolée.
5. Le script contrôle le checksum, le déchiffrement, la lisibilité de l'archive et le fait que la base cible soit vide avant d'appeler `pg_restore`. Il refuse une URL textuellement identique à l'URL de production.
6. Après restauration, appliquer les contrôles d'intégrité ci-dessous et consigner le résultat. Ne jamais utiliser une base de production comme cible de cet exercice.

La CI valide la syntaxe des scripts et leurs garde-fous au moyen d'outils PostgreSQL simulés. Ce test ne constitue pas un exercice de restauration réelle.

Une restauration de production n'est pas exécutée dans le cadre de cette PR. Avant mise en production, l'équipe d'exploitation doit :

1. Vérifier qu'une sauvegarde PostgreSQL récente et chiffrée est disponible.
2. Vérifier que les objets privés du fournisseur de stockage sont inclus dans la stratégie de sauvegarde ou de réplication.
3. Restaurer la base dans un environnement isolé, sans accès aux services de production.
4. Restaurer les objets de stockage correspondants dans un bucket ou préfixe isolé.
5. Vérifier les migrations, les clés étrangères, les nombres de dossiers et les empreintes des documents d'échantillon.
6. Vérifier qu'aucune URL ou identité de production n'est rendue accessible depuis l'environnement restauré.
7. Exécuter les tests d'accès multi-tenant et les tests de téléchargement privé.
8. Documenter le point de restauration, la durée, les écarts et l'approbation de l'équipe responsable.

Une sauvegarde déclarée « réussie » sans exercice de restauration ne satisfait pas le critère de restauration.

### Registre de conservation à approuver

Aucune durée n'est préremplie : les champs doivent être décidés par l'établissement et validés par le responsable juridique ou compétent. Tant que ce registre n'est pas approuvé, aucune purge automatique de documents officiels ou de dossiers élèves ne doit être activée.

| Catégorie | Durée approuvée | Déclencheur de calcul | Responsable approbateur | Gel légal / litige |
|---|---|---|---|---|
| Dossier administratif élève | À définir | À définir | À renseigner | À définir |
| Inscriptions annuelles et historique de classe | À définir | À définir | À renseigner | À définir |
| Pièces justificatives d'admission | À définir | À définir | À renseigner | À définir |
| Documents scolaires officiels | À définir | À définir | À renseigner | À définir |
| Documents médicaux | À définir selon règles spécifiques | À définir | À renseigner | À définir |
| Documents disciplinaires | À définir selon règles spécifiques | À définir | À renseigner | À définir |
| Fichiers temporaires et objets orphelins | À définir après quarantaine | Date de mise en quarantaine | À renseigner | Exclusion obligatoire |
| Événements d'audit immuables | À définir selon obligations applicables | À définir | À renseigner | Exclusion obligatoire |


## Audit complémentaire des routes de présence et des documents

Audit effectué sur les routes de la branche :

- Les routes de consultation des séances et des feuilles de présence sont réservées à la Direction et aux professeurs ; les professeurs doivent être affectés à la classe et, pour une matière, à l'affectation correspondante.
- La création/mise à jour d'une feuille de présence vérifie en lot que chaque élève appartient au tenant et à la classe ciblée et que son statut est `ENROLLED` ou `ACTIVE`. Une sortie ne peut donc pas être ajoutée à une nouvelle feuille de présence.
- Les documents liés à un élève appliquent le contrôle de statut via `requireStudentAccess` pour les accès élève/parent/professeur. La Direction conserve l'accès administratif historique dans son tenant.
- Les téléchargements locaux et protégés vérifient le tenant, le rattachement du document et les permissions particulières pour les catégories médicales, disciplinaires et RH. Les URLs privées ne sont pas exposées dans l'export d'archive.
- Les registres historiques restent consultables par la Direction et par un professeur autorisé sur sa classe ; cette consultation historique ne réactive pas l'accès portail de l'élève sorti.

## Vérifications automatisées ajoutées

- Accès étudiant, parent et professeur refusé après suspension et sortie ; accès historique Direction maintenu.
- Export administratif autorisé uniquement dans le tenant et sans URL de stockage.
- Tests d'intégration de révocation des sessions à la suspension, réactivation sans rétablir les anciennes sessions, puis désactivation du compte et révocation des sessions/codes d'activation au transfert.
- Tests IDOR transversaux pour dossier, finances, évaluations, documents liés à l'élève et messagerie ; un téléverseur ne contourne pas les restrictions de statut d'un document rattaché à un élève.
- Les tests de régression existants des phases 1 à 4 restent obligatoires.

## Limites restantes avant clôture

- CI finale : terminée avec succès sur le commit `94142ec707b36c1090750b1f898b794dc0484875` (Push et Pull Request).
- Tests ciblés de consultation des registres historiques après sortie : à compléter si l'établissement décide de restreindre aussi l'historique enseignant ; la règle actuelle conserve l'historique à la Direction et aux professeurs autorisés sur leur classe.
- Exercice réel de restauration PostgreSQL et des objets privés : non exécuté, car il nécessite un jeu de sauvegarde et des accès d'exploitation qui ne sont pas fournis dans le dépôt.
- Durées de conservation par catégorie : à faire approuver par les responsables de l'établissement avant toute purge.

**Statut : code et CI validés ; clôture opérationnelle en attente.** La CI Push et Pull Request a réussi sur `94142ec707b36c1090750b1f898b794dc0484875`, y compris migrations PostgreSQL isolées, tests automatisés, TypeScript, audits de dépendances/licences, build frontend et conteneur de production. Les validations de restauration réelle et l'approbation des durées légales de conservation restent obligatoires avant de déclarer la Phase 5 entièrement terminée ; elles ne peuvent pas être remplacées par des tests simulés.
