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

## Vérifications automatisées ajoutées

- Accès étudiant, parent et professeur refusé après suspension et sortie ; accès historique Direction maintenu.
- Export administratif autorisé uniquement dans le tenant et sans URL de stockage.
- Tests d'intégration de révocation des sessions à la suspension, réactivation sans rétablir les anciennes sessions, puis désactivation du compte et révocation des sessions/codes d'activation au transfert.
- Tests IDOR transversaux pour dossier, finances, évaluations, documents liés à l'élève et messagerie ; un téléverseur ne contourne pas les restrictions de statut d'un document rattaché à un élève.
- Les tests de régression existants des phases 1 à 4 restent obligatoires.

## Limites restantes avant clôture

- CI finale obligatoire pour exécuter les nouveaux tests d'intégration et de sécurité.
- Compléter l'inventaire des routes de présence et des routes documentaires qui n'utilisent pas les helpers centraux, puis ajouter les tests manquants.
- Ajouter une validation opérationnelle documentée de restauration dans un environnement isolé.
- Définir les durées de conservation propres à chaque catégorie avec les responsables de l'établissement.
- Exécuter CI complète : migrations, TypeScript, tests, audits, builds frontend et conteneur.

**Statut : en cours.** Cette phase ne sera déclarée terminée qu'après correction de tous les échecs et validation de la CI complète. Les opérations de restauration réelle et l'approbation des durées légales de conservation restent des contrôles d'exploitation, pas des affirmations de CI.
