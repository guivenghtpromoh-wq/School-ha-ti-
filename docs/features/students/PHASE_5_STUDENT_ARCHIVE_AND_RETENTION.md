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
- Compléter les tests ciblés d'accès aux feuilles de présence historiques après sortie, si la politique de l'établissement exige de restreindre également l'historique aux professeurs.
- Ajouter une validation opérationnelle documentée de restauration dans un environnement isolé.
- Définir les durées de conservation propres à chaque catégorie avec les responsables de l'établissement.
- Exécuter CI complète : migrations, TypeScript, tests, audits, builds frontend et conteneur.

**Statut : code et CI validés ; clôture opérationnelle en attente.** La CI Push et Pull Request a réussi sur `94142ec707b36c1090750b1f898b794dc0484875`, y compris migrations PostgreSQL isolées, tests automatisés, TypeScript, audits de dépendances/licences, build frontend et conteneur de production. Les validations de restauration réelle et l'approbation des durées légales de conservation restent obligatoires avant de déclarer la Phase 5 entièrement terminée ; elles ne peuvent pas être remplacées par des tests simulés.
