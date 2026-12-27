# Cycle de vie complet des élèves — plan d'exécution

**Branche :** `feat/direction-permissions-governance`  
**PR unique :** #122  
**Statut :** Phase 1 validée par CI complète ; Phase 2 en cours ; Phases 3 à 5 non commencées.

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

**Restant avant validation de la Phase 2 :** exécuter la CI complète sur l'ensemble des changements, corriger tous les échecs, vérifier les migrations PostgreSQL et les tests d'isolation/permissions, puis confirmer que le parcours fonctionne de bout en bout. La Phase 2 reste non validée tant que ces contrôles ne sont pas tous réussis.
