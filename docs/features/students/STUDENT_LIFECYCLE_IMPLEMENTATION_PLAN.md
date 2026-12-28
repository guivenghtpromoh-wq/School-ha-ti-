# Cycle de vie complet des élèves — plan d'exécution

**Branche :** `feat/direction-permissions-governance`  
**PR unique :** #122  
**Statut :** Phases 1 à 4 validées ; Phase 5 — code et CI validés, clôture opérationnelle en attente.

## Objectif

Couvrir le parcours administratif et scolaire d'un élève, de la demande d'admission et de l'inscription définitive jusqu'à la sortie et à l'archivage sécurisé. Les données doivent rester isolées par établissement, les opérations traçables et les autorisations vérifiées côté serveur.

L'audit a confirmé que les demandes publiques de création d'établissement ne constituent pas une préinscription d'élève et qu'aucun parcours public de préinscription d'élève n'était raccordé. Un flux distinct est donc ajouté, sans confondre une demande de préinscription avec un élève inscrit.

## Phase 1 — Audit, modèle métier et fondations

- Cartographier les modèles, migrations, routes et écrans élèves existants.
- Définir les états autorisés et leurs transitions, avec règles de validation.
- Définir le dossier élève, les responsables légaux, les liens familiaux et l'historique d'inscription.
- Définir les contraintes tenant, unicité des matricules, intégrité référentielle et stratégie de migration réversible.
- Identifier les données sensibles et les permissions propres à chaque action.
- Documenter les écarts, invariants de sécurité, modèle cible, matrice de permissions et stratégie de migration réversible dans `PHASE_1_STUDENT_LIFECYCLE_AUDIT.md`.
- Définir les tests de fondation à exécuter avec les migrations des phases fonctionnelles.
- Ne pas créer de tables isolées avant d'avoir les routes et parcours qui les utilisent ; aucune migration destructive dans cette phase.

**Critères de sortie :** audit et décisions métier versionnés ; invariants tenant et permissions explicités ; CI complète réussie sur la PR. Les migrations PostgreSQL et tests de contraintes seront exécutés lors de l'ajout effectif des entités, dans les phases 2 à 5.

## Phase 2 — Admission et inscription définitive

- Raccorder le traitement des demandes de préinscription existantes : examen, acceptation, refus et demande de complément.
- Transformer une demande acceptée en dossier élève définitif sans doublon ni création prématurée de compte.
- Collecter et valider les informations administratives requises.
- Générer un matricule unique par établissement selon la configuration existante.
- Gérer les pièces justificatives avec stockage privé, validation des fichiers et accès autorisé.
- Produire un état clair du dossier et un reçu/numéro de suivi administratif.

**Critères de sortie :** parcours complet testé de la demande à l'inscription définitive ; idempotence ; pièces non publiques ; aucune donnée de démonstration.

## Phase 3 — Dossier élève, familles et affectation scolaire

- Créer et maintenir le dossier administratif de l'élève.
- Associer un ou plusieurs parents/tuteurs avec lien, responsable principal, contact d'urgence et règles de visibilité.
- Affecter l'élève à une année scolaire, une classe et, si applicable, une section.
- Gérer les changements de classe et réaffectations avec historique daté, motif et auteur.
- Gérer les documents scolaires et les informations de contact sans exposer les champs sensibles.
- Garantir que les écrans et API utilisent les mêmes règles d'accès.

**Critères de sortie :** parcours de création et modification testé ; liens famille/enfant corrects ; historique non écrasé ; isolation tenant vérifiée.

## Phase 4 — Suivi administratif et événements du parcours

- Gérer les statuts administratifs (inscrit, actif, suspendu, transféré, diplômé, archivé) selon une machine à états contrôlée.
- Gérer les suspensions, reprises, transferts entrants/sortants et changements d'établissement sans effacer l'historique.
- Suivre les renouvellements d'inscription et réinscriptions par année scolaire.
- Conserver les événements administratifs, décisions, motifs, dates et acteurs dans une chronologie.
- Prévoir les notifications utiles sans révéler d'informations sensibles.
- Vérifier les interactions avec présence, emploi du temps, finances et bulletins sans donner de droits pédagogiques ou financiers non prévus.

**Critères de sortie :** transitions valides/invalides testées ; historique immuable ; aucune mutation collatérale non autorisée.

## Phase 5 — Sortie, archivage sécurisé et validation finale

- Définir les règles de sortie, transfert, diplomation et archivage.
- Archiver sans supprimer les éléments nécessaires à la conservation légale et à l'audit.
- Appliquer rétention, accès restreint, export autorisé et protection des documents.
- Révoquer ou désactiver proprement les accès et codes d'activation selon le statut.
- Vérifier les sauvegardes/restaurations et les suppressions autorisées des fichiers temporaires.
- Exécuter la matrice de tests multi-rôles et multi-établissements, TypeScript, tests, audits, migrations et builds.

**Critères de sortie :** aucun accès non autorisé après sortie/archivage ; restauration et intégrité vérifiées ; CI complète réussie.

## Règles d'exécution

- Les cinq phases restent dans la même PR #122 et sur la même branche.
- Un « Go » autorise l'exécution complète de la phase suivante, jusqu'à ses critères de sortie, y compris corrections et relance des tests.
- Ne pas ouvrir une PR supplémentaire pour découper ces phases.
- Ne pas fusionner la PR, ne pas déployer et ne pas modifier Cloudflare/Railway sans demande explicite.
- Ne pas retirer les droits opérationnels déjà confirmés du Directeur : création/gestion des dossiers élèves ordinaires, parents/tuteurs et emplois du temps selon le périmètre convenu. Les données médicales, disciplinaires, RH et autres champs sensibles restent protégés par des permissions dédiées.
- Ne pas élargir les droits des autres rôles par effet de bord.
- Ne jamais utiliser de faux dossiers, fausses familles ou données de démonstration dans les environnements réels.

## Avancement Phase 2 — en cours

Le dépôt contenait déjà une table `admissions` et un écran Direction de traitement interne, mais aucun parcours public de préinscription d'élève ni de conversion transactionnelle vers le dossier définitif n'était raccordé.

Travaux déjà intégrés dans la branche :

- Ajout d'une préinscription publique liée au code d'établissement, sans création de compte utilisateur.
- Ajout d'un code de suivi aléatoire à forte entropie ; seule son empreinte SHA-256 est stockée. Le suivi public ne révèle pas l'identité du candidat.
- Ajout de la consultation publique des classes de l'établissement.
- Ajout des états `NEEDS_INFORMATION` et `WITHDRAWN`, avec motif obligatoire pour demande de complément et refus.
- Interdiction de marquer manuellement une demande comme `ENROLLED` : la conversion dédiée crée le dossier élève dans une transaction et lie l'identifiant du dossier à la demande.
- Conversion idempotente : une demande ne peut pas créer deux dossiers élèves ; le code d'activation n'est renvoyé qu'à la première conversion.
- Ajout d'une contrainte unique PostgreSQL sur `(organization_id, matricule)`. La migration bloque sans modifier les dossiers si des doublons historiques existent ; ceux-ci doivent être réconciliés avant migration.
- Création du code d'activation hashé, sans création prématurée de compte élève ou parent.
- Ajout des pièces justificatives privées, validées par signature binaire, stockées via le fournisseur configuré et consultables/téléchargeables uniquement par les rôles autorisés.
- Ajout du formulaire public, du suivi de demande, du dépôt de pièces et des actions Direction.
- Ajout de tests d'intégration du parcours public, des transitions, de l'absence d'exposition des données personnelles et de la conversion idempotente.

**Validation Phase 2 :** CI Push, CI Pull Request et les deux scans de secrets ont réussi sur le commit `5cddde66fb95a763a540f2dda65c4ad90b05884f`. La Phase 2 est validée ; le PR reste ouvert, en brouillon et non fusionné.

## Validation Phase 3 — terminée

La CI Push et la CI Pull Request, ainsi que les deux scans de secrets, ont réussi sur le commit `7d307a4ee46522340c4331ef9a7ef795dd6d7d8d`. La Phase 3 est validée. Le PR reste ouvert, en brouillon et non fusionné.

## Avancement Phase 3 — terminé

Travaux intégrés dans la branche :

- Ajout d'un modèle d'inscription annuelle distinct du dossier permanent, avec unicité élève/année scolaire et index de recherche par année/classe.
- Ajout d'un historique append-only des affectations de classe, avec classe précédente, classe cible, année scolaire, date d'effet, motif et auteur.
- Toute modification de classe via la route existante exige désormais un motif et une année scolaire courante ; la réaffectation met à jour l'inscription annuelle et conserve l'événement précédent.
- Une réaffectation de classe ne déclenche plus de création automatique de facture ; les effets financiers restent séparés de la mutation administrative.
- La création d'un dossier élève et la conversion d'une admission créent une inscription annuelle et une première affectation historisée lorsque l'établissement possède une année courante configurée.
- Le lien parent/enfant porte désormais sa propre relation familiale, indépendante de la relation générale du responsable.
- Ajout d'une route de gestion du lien familial par élève, avec contrôle tenant, choix du responsable principal, financier et d'urgence.
- Ajout d'un endpoint de dossier administratif regroupant les données de l'élève, les liens familiaux, les inscriptions annuelles et l'historique des classes ; accès réservé à Direction/Administration.
- Migration `0085_student_family_annual_enrollment.sql` : précontrôle des doublons familiaux, ajout de la relation sur le lien, contrainte d'unicité, tables d'inscription annuelle et d'historique.
- Ajout de tests d'intégration couvrant création, inscription annuelle, relation familiale, réaffectation motivée, historique et isolation inter-établissements.
- Le parcours de création, l'import en masse et la conversion d'admission créent l'inscription annuelle et l'affectation initiale historisée lorsque l'année courante existe.
- L'interface Direction affiche le dossier administratif avec famille, inscriptions, historique de classe et métadonnées des documents ; les changements de classe demandent un motif.
- L'interface permet de modifier la relation familiale, le responsable principal, le contact financier et le contact d'urgence ; la liste des responsables affiche la relation propre à chaque enfant.

**Restant avant validation de la Phase 3 :** vérifier la migration PostgreSQL, TypeScript, les tests d'intégration et la CI complète sur la PR ; corriger les échecs éventuels. Les historiques existants ne sont pas rétro-remplis avec des dates inventées.


## Validation Phase 4 — terminée

- Machine à états administratifs contrôlée : inscrit, actif, suspendu, transféré, diplômé, archivé et prise en charge du statut historique retiré ; les transitions interdites sont rejetées.
- Journal métier des événements séparé des journaux techniques, avec acteur, motif, date d'effet et horodatage d'enregistrement.
- Immutabilité des événements garantie au niveau PostgreSQL.
- Les transferts sortants clôturent l'inscription annuelle active comme retirée ; la diplomation et l'archivage la clôturent comme terminée.
- Réinscription annuelle transactionnelle avec validation de l'année, de la période, de l'établissement, prévention des doublons et historique des changements de classe.
- Notifications génériques aux responsables, sans statut précis, motif ni donnée sensible.
- Routes protégées par les permissions de gestion des élèves et l'isolation inter-établissements.
- Les accès scolaires existants reconnaissent le statut actif sans réouvrir les accès des élèves suspendus, transférés, diplômés, archivés ou retirés.
- Les changements de statut directs par l'ancienne route de modification du dossier sont refusés ; les décisions passent par le parcours dédié.
- Les événements historiques ne sont pas reconstitués avec des dates inventées.

**Validation CI :** commit `41635886390d35ae52094188031901f2712d6349` — CI Push et CI Pull Request réussies, scans de secrets Push/PR réussis, migrations PostgreSQL, TypeScript, tests automatisés, build frontend et build du conteneur de production réussis.

La Phase 4 est validée. Le PR reste ouvert, en brouillon et non fusionné.


## Avancement Phase 5 — code et CI validés, clôture opérationnelle en attente

Audit du périmètre de sortie et d'archivage :

- Les statuts `TRANSFERRED`, `GRADUATED` et `ARCHIVED` existent déjà dans la machine à états de la Phase 4 ; ils ne doivent pas être réimplémentés.
- Les élèves, parents et professeurs ne peuvent déjà consulter que les dossiers `ENROLLED` ou `ACTIVE` via le contrôle central `requireStudentAccess`. L'accès Direction au dossier archivé est conservé pour les obligations administratives et d'audit.
- Les codes d'activation sont hashés et disposent d'un indicateur de révocation ; les sessions sont persistées et révocables.
- Le stockage distant expose des opérations de suppression explicites, mais aucune politique universelle de rétention ni procédure automatique de purge des dossiers scolaires n'est présumée.
- La sauvegarde et la restauration de production ne peuvent pas être déclarées vérifiées par un simple test applicatif ; elles exigent une restauration contrôlée dans un environnement isolé.

Travaux Phase 5 déjà intégrés, validation en attente :

- Lors d'une suspension, les sessions scolaires de l'élève sont révoquées.
- Lors d'un transfert, d'une diplomation ou d'un archivage, les sessions sont révoquées, le compte élève lié est désactivé et les codes d'activation non utilisés associés au matricule sont révoqués.
- Lors d'une réactivation depuis l'état suspendu, le compte élève lié est réactivé ; une nouvelle authentification est nécessaire puisque les anciennes sessions ont été révoquées.
- Ajout d'un export JSON du dossier administratif, des liens familiaux et des historiques. L'export est réservé aux rôles et permissions de gestion des élèves, est journalisé et ne contient aucun lien privé de stockage.
- Ajout de tests d'accès IDOR après archivage et de contrôle d'autorisation de l'export, avec conservation de l'accès historique de Direction.
- Le premier run CI a identifié une seule assertion incorrecte : un utilisateur d'un autre établissement reçoit volontairement `404` (ressource masquée pour éviter l'énumération inter-tenant), et non `403`. Le test a été corrigé pour vérifier ce comportement de confidentialité ; aucun relâchement de l'autorisation n'a été effectué.

Points restant avant validation :

- Tests d'intégration ajoutés pour vérifier la révocation des sessions lors d'une suspension, leur maintien en révocation après réactivation, puis la désactivation du compte, la révocation de toutes les sessions et des codes d'activation lors d'un transfert.
- Contrôle d'accès transversal renforcé : les tests IDOR couvrent désormais dossier, finances, évaluations, documents liés à l'élève (y compris lorsque l'élève est le téléverseur) et messagerie pour suspension, transfert, diplomation et archivage.
- Correction d'un contournement documentaire : l'identité du téléverseur ne permet plus de contourner le statut du dossier lorsque le document est lié à un élève.
- Les membres ELEVE ne peuvent plus utiliser une ancienne appartenance à une conversation après suspension/sortie ; les professeurs doivent conserver un profil personnel actif.
- Le contrôle `requireFinanceAccess` exige un statut `ENROLLED` ou `ACTIVE` pour les accès élève/parent aux factures ; les tests couvrent les statuts de sortie.
- Vérifier aussi les parcours de présence et toutes les routes de téléchargement/consultation documentaire qui ne passent pas par les helpers centraux.
- Définir une politique de conservation par catégorie documentaire avec approbation des responsables de l'établissement ; aucune durée légale ne sera inventée.
- Exécuter un exercice réel de restauration PostgreSQL + stockage dans un environnement isolé, avec accès autorisé et preuves d'intégrité.
- Exécuter migrations, TypeScript, tests, audits, builds frontend et conteneur de production sur le commit final, puis corriger tout échec.

La Phase 5 n'est pas considérée comme terminée avant réussite de la CI complète et validation des limites opérationnelles de sauvegarde/restauration.


### Validation CI Phase 5 — commit `94142ec707b36c1090750b1f898b794dc0484875`

- CI Push : réussite.
- CI Pull Request : réussite.
- Scans de secrets Push et Pull Request : réussite.
- Migrations PostgreSQL 16 isolées et chaîne de migrations commise : réussite.
- TypeScript, tests automatisés, audit sécurité des dépendances, audit des licences, build frontend et conteneur de production : réussite.
- La fixture auteur référencée par les événements de cycle de vie immuables est conservée dans le nettoyage de test ; ses sessions de test sont supprimées.

**Contrôles opérationnels non exécutés :** restauration réelle PostgreSQL + objets de stockage dans un environnement isolé, approbation des durées de conservation par catégorie documentaire et vérification opérationnelle de la quarantaine/purge. La Phase 5 ne peut pas être annoncée comme entièrement terminée tant que ces contrôles ne sont pas documentés.
