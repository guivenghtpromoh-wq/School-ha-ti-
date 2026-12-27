# Phase 1 — Audit technique et fondations du cycle de vie élève

**Dépôt :** `guivenghtpromoh-wq/School-ha-ti-`  
**Branche / PR :** `feat/direction-permissions-governance` / #122  
**Date de l'audit :** 27 décembre 2026  
**Périmètre :** schéma Drizzle, routes Express, validation Zod, autorisation, interface Direction, migrations et tests existants.

## 1. Conclusion exécutive

Le dépôt dispose déjà d'un socle opérationnel : création et modification d'élèves, matricules, affectation courante à une classe, codes d'activation à usage unique, responsables légaux, liens familiaux, import en masse, lecture des dossiers, et rattachement de certaines échéances financières.

Ce socle ne constitue toutefois pas encore un cycle de vie complet. Le modèle `students` représente principalement l'état courant de l'élève. Il ne conserve pas nativement les inscriptions successives par année, l'historique des classes, les décisions d'admission, les événements de statut ou les sorties.

**Décision de fondation :** ne pas remplacer le dossier élève existant. Le conserver comme identité administrative courante et ajouter progressivement des entités métier historiques, tenant-scoped et auditées. La Phase 1 ne lance aucune migration destructive et n'altère aucun droit existant.

## 2. État actuel vérifié

### 2.1 Données existantes

- `students` contient l'établissement, le compte utilisateur éventuel, le matricule, le nom, le genre, la date de naissance, la classe courante, le statut courant et la date de création.
- `guardians` représente un responsable lié à un compte utilisateur scolaire.
- `student_guardians` relie les élèves aux responsables et stocke les indicateurs principal, financier et urgence.
- `classes` et `academic_years` existent déjà.
- `activation_codes` permet de stocker les empreintes des codes, leur masque, leur expiration et leur état d'utilisation/révocation.
- Les documents disposent déjà d'un lien possible vers un élève dans le modèle documentaire général.
- Des tables de suivi spécialisées existent déjà pour les plans de soutien, mais elles ne remplacent pas l'historique administratif du dossier.

### 2.2 Routes et interfaces existantes

- `GET /students` : pagination, recherche et filtrage, avec restrictions différentes pour Direction/Administration, professeurs, parents et élèves.
- `GET /students/:id` : contrôle d'accès à l'objet.
- `POST /students` et `PUT /students/:id` : création et mise à jour du dossier.
- `POST /students/bulk-import` : création en masse.
- `POST /students/:id/activation-code` : renouvellement avant activation du compte.
- `GET /guardians`, `POST /guardians` et import en masse : gestion des responsables.
- L'écran Direction permet déjà la consultation, la création et la modification de dossiers élèves.

### 2.3 Sécurité et isolation déjà présentes

- Les lectures et écritures principales filtrent les élèves par `organizationId`.
- Les classes sont vérifiées dans l'établissement lors des créations et modifications ordinaires.
- Les associations parent-enfant sont contrôlées côté serveur.
- Les professeurs sont limités à leurs classes ; les élèves à leur propre dossier ; les parents à leurs enfants liés.
- Les codes d'activation sont stockés sous forme d'empreinte et ne sont affichés qu'à la création/au renouvellement.
- Le rôle Direction possède déjà les droits opérationnels ordinaires confirmés pour les élèves et responsables légaux. Ces droits doivent être conservés.

## 3. Écarts et risques à traiter dans les phases suivantes

| Domaine | Constat | Décision |
|---|---|---|
| Admission | Aucune entité de demande d'admission d'élève n'est identifiée dans le flux scolaire audité. `school_requests` concerne l'ouverture d'un établissement, pas l'admission d'un élève. | Distinguer une demande de préinscription élève du dossier inscrit ; réutiliser les éventuels formulaires publics existants après inventaire ciblé. |
| Inscription annuelle | `students` ne porte qu'une classe et un statut courants ; aucune inscription annuelle dédiée n'est identifiée. | Ajouter une entité d'inscription par année scolaire avec unicité élève/année et statut propre. |
| Historique de classe | Le changement de `classId` remplace la valeur courante. | Créer un historique d'affectation daté, avec classe source/cible, année, motif et auteur. |
| Statuts | Le statut est un texte libre au niveau du schéma ; les commentaires ne couvrent pas les statuts visibles dans l'interface. | Définir un vocabulaire stable et une machine à transitions côté domaine et base. |
| Matricule | La vérification d'unicité est applicative ; une vérification préalable seule ne protège pas contre deux créations concurrentes. | Ajouter une contrainte unique tenant + matricule, après détection et résolution des éventuels doublons historiques. |
| Intégrité tenant | Les tables portent généralement `organizationId`, mais les relations élève/classe/responsable reposent largement sur des contrôles applicatifs et des clés étrangères simples. | Ajouter des contraintes composites tenant-aware quand elles sont compatibles avec les données historiques et Drizzle/PostgreSQL. |
| Responsables | La relation est portée en partie par `guardians.relationship`, alors qu'un même responsable peut avoir des relations différentes selon chaque enfant. Le lien n'a pas de contrainte d'unicité élève/responsable. | Porter la relation familiale au niveau du lien, empêcher les doublons et garantir au plus un responsable principal selon la règle métier retenue. |
| Mise à jour | La route de mise à jour accepte des champs depuis `req.body` sans schéma strict dédié ; le statut peut être modifié directement. Un changement de classe/statut peut créer des factures d'échéances actives. | Introduire une validation stricte et séparer mutation administrative, transition de statut et effet financier. Toute facturation doit être idempotente et explicite. |
| Audit | Les journaux actuels enregistrent les opérations, mais ne constituent pas un historique métier structuré et immuable du parcours. | Ajouter une chronologie d'événements métier indépendante des journaux techniques. |
| Documents | Le lien documentaire générique ne suffit pas à définir les catégories, accès, rétention et preuves d'archivage du dossier élève. | Formaliser classification, accès, conservation et téléchargement privé avant le raccordement des pièces d'admission. |

## 4. Modèle métier cible retenu

Les noms ci-dessous sont des noms conceptuels. Les noms SQL définitifs seront alignés sur les conventions existantes lors de l'implémentation.

### 4.1 Dossier élève

Le dossier élève demeure l'identité permanente au sein de l'établissement. Il ne doit pas être supprimé lorsqu'une année se termine ou lorsqu'un élève quitte l'établissement.

Il contient les données d'identité et les références courantes utiles à l'interface. Les données de santé, de discipline et autres informations à accès restreint ne doivent pas être ajoutées au dossier général.

### 4.2 Demande d'admission

Une demande est un objet distinct du dossier élève. Elle possède un identifiant de suivi, l'établissement, les informations minimales du candidat, les pièces privées, le statut, les dates et les décisions (acteur, motif, horodatage).

États proposés : `SUBMITTED`, `UNDER_REVIEW`, `NEEDS_INFORMATION`, `ACCEPTED`, `REJECTED`, `WITHDRAWN`.

L'acceptation ne crée pas automatiquement un compte utilisateur. La conversion en dossier élève doit être transactionnelle et idempotente : une même demande ne peut produire deux dossiers.

### 4.3 Inscription annuelle

Une inscription relie un dossier élève à une année scolaire et à une classe/section selon la structure de l'établissement. Elle conserve le statut de cette année, les dates de début/fin, la décision et l'auteur. Une réinscription crée un nouvel enregistrement ; elle n'écrase pas l'année précédente.

Contrainte cible : une inscription active unique par élève et année scolaire, avec règles explicites pour les changements et réinscriptions.

### 4.4 Affectation et historique de classe

Chaque affectation enregistre l'élève, l'année scolaire, la classe, la période d'effet, le motif, l'auteur et la date d'enregistrement. La classe courante peut rester dénormalisée sur `students` pour compatibilité, mais l'historique devient la source de vérité temporelle.

### 4.5 Responsables légaux

Le responsable reste lié à son compte scolaire. La relation familiale, le statut de responsable principal, financier et d'urgence sont portés par le lien élève-responsable, car ces attributs peuvent varier d'un enfant à l'autre.

Les autorisations parentales sont calculées à partir des liens actifs dans le même établissement ; un parent ne peut jamais obtenir accès par simple connaissance d'un identifiant d'élève.

### 4.6 Événements et transitions

Chaque événement de parcours conserve : établissement, élève, type, état précédent/nouveau, motif, acteur, horodatage et métadonnées minimales non sensibles. Les événements historiques ne sont pas modifiables par les interfaces ordinaires.

Les changements d'état doivent passer par des fonctions métier explicites ; les routes ne doivent pas accepter un statut arbitraire via un champ générique.

## 5. Machine à états — principes

Les états administratifs courants retenus sont :

- `ENROLLED` : inscription enregistrée, dossier en cours de prise en charge.
- `ACTIVE` : élève actif dans l'établissement et l'année courante.
- `SUSPENDED` : suspension administrative temporaire, avec motif et dates.
- `TRANSFERRED` : sortie par transfert ; la destination et la date sont conservées si connues.
- `GRADUATED` : parcours achevé selon les règles de l'établissement.
- `ARCHIVED` : dossier placé en conservation restreinte, sans suppression des traces nécessaires.

Règles : pas de passage direct arbitraire ; toute transition exige un acteur autorisé, une date et un motif lorsque requis. Une réinscription après transfert/diplomation/archivage suit une procédure explicite et ne réactive pas silencieusement l'ancien historique. Les règles exactes et les cas de retour seront implémentés et testés en Phase 4/5.

## 6. Matrice de permissions — fondation

| Action | Direction | Administration | Parent / Élève / Professeur |
|---|---|---|---|
| Lire le répertoire général | Oui, établissement entier | Selon permission dédiée | Non, sauf périmètre objet/écran dédié |
| Créer et modifier un dossier ordinaire | Oui | Selon permission dédiée | Non |
| Gérer parents/tuteurs et liens | Oui | Selon permission dédiée | Parent : lecture de ses propres liens uniquement |
| Affecter classe / inscrire à une année | Oui | Selon permission dédiée | Non |
| Changer statut / transférer / archiver | Selon procédure et droit dédié si opération sensible | Selon permission dédiée | Non |
| Lire données médicales ou disciplinaires | Non par défaut | Non par défaut | Non |
| Lire les documents autorisés du dossier | Selon catégorie et besoin | Selon permission dédiée | Uniquement documents explicitement partageables |

Cette matrice ne doit pas retirer les droits ordinaires déjà confirmés au Directeur. Les droits des autres rôles ne sont pas élargis.

## 7. Principes de migration et de compatibilité

1. Aucune suppression ni réécriture destructive des dossiers existants.
2. Les nouvelles tables sont ajoutées par migrations versionnées et accompagnées de contraintes/index.
3. Les données historiques existantes sont reprises avec une provenance explicite ; aucune date ou année scolaire n'est inventée.
4. Les lignes dont l'historique ne peut pas être reconstitué restent identifiées comme données héritées, avec date de début inconnue si nécessaire.
5. Les migrations sont testées sur PostgreSQL isolé avec données synthétiques de test uniquement.
6. Les contraintes uniques sont ajoutées après un contrôle de doublons et un plan de résolution documenté.
7. Les API existantes restent compatibles jusqu'à migration contrôlée des écrans et clients.

## 8. Plan de tests de fondation

- Un matricule identique peut exister dans deux établissements différents, mais pas deux fois dans le même établissement.
- Une classe d'un autre établissement ne peut jamais être affectée à un élève.
- Un lien responsable-élève ne peut jamais traverser les établissements.
- Un parent ne voit que les enfants liés à son compte dans son établissement.
- Un professeur ne voit que les élèves de ses classes affectées.
- Un élève ne voit que son propre dossier et les données publiées/partagées.
- Une demande d'admission ne crée pas de compte ni d'inscription définitive avant décision et conversion explicite.
- Une conversion répétée ne crée pas de doublon.
- Un changement de classe conserve l'affectation précédente.
- Une transition de statut invalide est refusée sans effet de bord.
- Les changements administratifs ne créent pas de factures en double.
- L'archivage ne supprime ni documents conservables ni événements historiques.

## 9. Décisions de portée

- Les portails publics de préinscription existants doivent être inventoriés et réutilisés, pas remplacés par un second formulaire parallèle.
- Les inscriptions scolaires, les comptes d'authentification et les liens familiaux sont trois objets distincts.
- Le statut du dossier ne remplace pas le statut de l'inscription annuelle.
- Les informations sensibles restent hors du dossier courant général.
- Direction conserve les droits opérationnels ordinaires confirmés pour les dossiers élèves, responsables légaux et emplois du temps.
- Aucun changement de production, déploiement ou fusion n'est inclus dans cette phase.

## 10. Résultat de la Phase 1

L'audit confirme le socle existant, identifie les écarts et fixe le modèle cible ainsi que les invariants de sécurité et de migration. Les nouvelles tables et transitions seront implémentées dans les phases fonctionnelles suivantes afin de ne pas créer de schéma prématuré sans parcours API/UI correspondant.

**État :** audit et décisions de fondation documentés. La Phase 1 sera déclarée terminée après validation CI de ce commit documentaire et mise à jour du suivi de la PR.
