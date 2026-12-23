# Audit initial — espaces, modules, permissions et formulaires

**Date :** 23 décembre 2026  
**Branche de référence examinée :** `feat/school-haiti-complete-platform`  
**Commit de référence :** `5de996e8b71ac19137765b0e8249344a558bee2a`  
**Branche d’audit :** `audit/role-module-permissions-2026-12-23`  
**Nature :** audit statique initial. Aucun droit métier, aucune donnée et aucun environnement de production n’ont été modifiés.

## 1. Objectif

Vérifier la cohérence entre :
- les huit rôles scolaires : Direction, Administration, Comptabilité, RH, Services scolaires, Professeur, Élève et Parent ;
- les menus et les composants réellement accessibles dans l’interface ;
- les routes API et leurs middlewares ;
- les permissions attribuées aux membres du personnel ;
- les formulaires, les champs et les choix disponibles ;
- le parcours public de demande d’adhésion d’un établissement ;
- les périmètres d’organisation et les données propres à chaque élève, parent, classe ou établissement.

L’objectif est le moindre privilège : chaque personne voit et modifie uniquement les informations nécessaires à sa fonction. Une action masquée dans le menu doit aussi être refusée par l’API.

## 2. Anomalies confirmées dans le code

### P1 — Le formulaire public d’adhésion appelle une route API inexistante

**Frontend :** `src/components/public/SchoolRequestModal.tsx`  
Le formulaire appelle `apiFetch('/public/school-request')`. Le client ajoute automatiquement le préfixe `/api`, donc la requête devient `POST /api/public/school-request`.

**Backend :** `src/server/platformRoutes.ts`  
La route publique existante est `POST /school-requests`, donc `POST /api/school-requests`. Aucun handler `/public/school-request` n’a été trouvé.

**Tests :** les tests d’intégration vérifient `POST /api/school-requests`, pas la soumission réelle du composant public. Le test API passe donc sans détecter le mauvais chemin frontend.

**Conséquence :** le formulaire d’adhésion ne rejoint pas le handler qui enregistre la demande. L’erreur peut être présentée au client comme une réponse API/HTML incorrecte.

### P1 — L’interface d’administration plateforme utilise également de mauvais chemins pour les demandes

**Frontend :** `src/components/platform/PlatformAdminLayout.tsx`  
L’interface appelle notamment :
- `GET /platform/school-requests`
- `POST /platform/school-requests/:id/approve`
- `POST /platform/school-requests/:id/reject`

**Backend :** `src/server/platformRoutes.ts` expose :
- `GET /platform-admin/school-requests`
- `GET /platform-admin/school-requests/:id`
- `PATCH /platform-admin/school-requests/:id/status`
- `POST /platform-admin/school-requests/:id/approve`
- `POST /platform-admin/school-requests/:id/reject`

Aucun alias correspondant aux chemins `/platform/school-requests` n’a été trouvé. De plus, le chargement de la liste dans `PlatformAdminLayout.tsx` utilise `.catch(() => [])` : l’erreur de route est masquée et l’écran peut simplement afficher une liste vide. Les actions d’approbation et de rejet utilisent elles aussi le mauvais préfixe.

**Conséquence :** le parcours est incohérent à ses deux extrémités : la soumission publique utilise un mauvais chemin, puis l’interface d’administration utilise elle aussi des chemins différents de ceux du backend. Les tests existants vérifient les chemins backend `/platform-admin/...`, pas les appels du composant.

### P1 — Les permissions pédagogiques individuelles sont déclarées, mais pas appliquées aux routes pédagogiques

`personnelRoutes.ts` autorise l’attribution de ces permissions :
- `academic.grades.manage`
- `academic.attendance.take`
- `academic.courses.manage`
- `academic.timetables.manage`
- `academic.report_cards.manage`

Cependant, la recherche dans le dépôt ne retrouve leur utilisation que dans la liste blanche de `personnelRoutes.ts` et dans un test d’attribution. Les routes pédagogiques principales continuent d’utiliser des listes de rôles codées en dur, par exemple `DIRECTION` et `PROFESSEUR`, au lieu de vérifier les permissions correspondantes.

**Conséquence :** un responsable peut attribuer une permission pédagogique à un membre du personnel, mais cette permission ne contrôle pas réellement l’accès aux routes concernées. Le système affiche donc une granularité de permissions qui n’est pas reliée à l’autorisation effective. Il faut relier chaque permission à ses routes, ou retirer les permissions inutilisées et définir explicitement les capacités pédagogiques.

### P1 — La Direction peut créer et publier des devoirs

**Frontend :** `src/components/academic/AssignmentsManager.tsx`  
`canCreate` vaut vrai pour `DIRECTION` ou `PROFESSEUR`. La Direction voit le bouton « Publier un devoir », le formulaire et la sélection de l’enseignant.

**Backend :** `src/server/routes.ts`  
Les routes `POST /assignments` et `POST /homework` acceptent `DIRECTION` et `PROFESSEUR`.

**Conséquence :** la règle est autorisée simultanément dans l’interface et dans l’API. Elle ne correspond pas à la règle métier demandée : la Direction ne doit pas créer les devoirs ni effectuer le suivi pédagogique courant. Cette responsabilité doit revenir au professeur affecté à la classe et à la matière.

### P1 — La Direction peut créer des cours et des évaluations et saisir des notes

**Cours :**
- `CoursesManager.tsx` définit `canManage = DIRECTION || PROFESSEUR`.
- `POST /courses` et `POST /courses/:id/lessons` acceptent les deux rôles.

**Évaluations et notes :**
- `GradesManager.tsx` expose à la Direction la création d’évaluation, la saisie des notes et les transitions de statut.
- `POST /assessments`, `POST /assessments/:id/grades` et `PATCH /assessments/:id/status` acceptent `DIRECTION` et `PROFESSEUR`.
- Le professeur est vérifié par affectation pour la saisie, mais la Direction conserve une voie d’accès opérationnelle.

**Conséquence :** les responsabilités pédagogiques sont mélangées. Il faut distinguer la préparation et la saisie pédagogique du contrôle administratif, de l’approbation et de la publication des résultats. La Direction ne doit pas se substituer à l’enseignant pour les devoirs, les évaluations et la saisie des notes.

### P1 — La création des versements est réservée à la Direction

**Frontend :** `src/components/finance/CashFinance.tsx`
- Le bouton « Configurer les versements » est affiché uniquement à `DIRECTION`.
- Le formulaire de création de versement est également limité à `DIRECTION`.
- Le chargement du contexte de versement et de la liste des versements est déclenché uniquement pour la Direction.

**Backend :** `src/server/routes.ts`
- `POST /finance/installments` exige `requireRole(['DIRECTION'])`.
- `GET /finance/installment-context` exige aussi `DIRECTION`.
- La liste des versements accepte Direction et Comptabilité, mais la création n’accepte pas Comptabilité.

**Conséquence :** la Comptabilité ne peut pas créer les échéanciers de versement. Cette opération doit être intégrée à son espace avec des permissions financières explicites. La Direction peut conserver un rôle de supervision ou d’approbation selon la règle métier retenue.

### P1 — La Direction dispose d’un accès financier opérationnel trop large

**Frontend :** `CashFinance.tsx` considère systématiquement `DIRECTION` comme `canManageCash`. Les opérations de caisse, encaissement, remboursement et consultation des paiements sont donc présentées à la Direction.

**Backend :**
- Les routes de factures et de paiements acceptent `DIRECTION` et `COMPTABILITE`.
- `requireFinanceStaffPermission` laisse passer la Direction sans permission personnelle explicite ; la Comptabilité doit posséder les permissions correspondantes.
- La création de versements reste, paradoxalement, réservée à la Direction.

**Conséquence :** le modèle d’autorisation n’est pas cohérent : la Direction peut effectuer des opérations quotidiennes de caisse, alors que la Comptabilité doit obtenir des permissions individuelles et ne peut pas créer les versements. Il faut séparer consultation/supervision, paramétrage des frais, encaissement, remboursement, clôture de caisse et comptabilité.

### P2 — Les permissions financières affichées dans l’interface ne correspondent pas aux permissions requises action par action

Dans `CashFinance.tsx`, l’accès de Comptabilité à l’interface de gestion est activé lorsque trois permissions sont présentes : `finance.payments.manage`, `finance.invoices.read` et `finance.cash.read`.

Cependant, l’ouverture et la clôture de caisse exigent aussi `finance.cash.manage` côté API. L’interface peut donc afficher les actions de caisse à un membre de la Comptabilité qui possède les trois permissions de la condition, mais pas la permission de gestion de caisse ; l’API refuse ensuite l’action.

**Conséquence :** l’interface doit calculer les droits par action, pas avec un seul booléen `canManageCash`. Le bouton d’encaissement, l’ouverture/fermeture de caisse, le remboursement, la lecture comptable et la création de versements doivent chacun dépendre de leur permission réelle.

### P1 — Les modules complémentaires génériques sont réservés exclusivement à la Direction

**Backend :** `src/server/schoolFeatureRoutes.ts`  
Les routes de lecture, création, modification et archivage des dossiers utilisent toutes `directionOnly`.

Le catalogue contient exactement ces 15 modules :
1. Planification pédagogique ;
2. Devoirs et travaux scolaires ;
3. Laboratoire numérique ;
4. Concours et olympiades ;
5. Portfolio académique ;
6. Maintenance des infrastructures ;
7. Stocks et fournitures ;
8. Transport scolaire ;
9. Cantine scolaire ;
10. Événements scolaires ;
11. Registre des visiteurs ;
12. Clubs et activités extrascolaires ;
13. Orientation professionnelle ;
14. Bourses scolaires ;
15. Formation du personnel.

**Frontend :** ces modules sont ajoutés au menu Direction dans `DashboardLayout.tsx`.

Le catalogue comporte 15 entrées : 10 modules avec des dossiers génériques et 5 raccourcis vers des écrans existants (devoirs, maintenance, inventaire, transport et cantine). Les routes du catalogue et de ses dossiers sont toutes Direction-only. En revanche, les cinq écrans existants disposent de leurs propres routes et de leurs propres règles : par exemple les devoirs sont aussi accessibles aux professeurs, et les opérations peuvent être accessibles aux Services scolaires avec des permissions.

**Conséquence :** le catalogue de 15 modules est bien réservé à Direction, mais cela ne signifie pas que les 15 fonctions métier sont toutes bloquées pour les autres rôles. Le menu Direction affiche 10 raccourcis `FEATURE_*` et 9 raccourcis `OPERATION_*`, tandis que plusieurs autres rôles ne voient qu’un seul accès général « Opérations ». Il faut rendre les modules visibles dans les bons espaces et leur attribuer des actions adaptées, sans dupliquer les écrans ni les données. Les activités pédagogiques, communautaires, de services et RH ne doivent pas être regroupées sous un seul rôle.

### P1 — La Direction peut créer et rédiger des suivis pédagogiques individuels

**Frontend :** `src/components/direction/EarlyWarningManager.tsx` intègre `StudentSupportPlansPanel.tsx`. Ce panneau permet de créer un plan de soutien, d’ajouter des objectifs, d’affecter des actions à un responsable et de rédiger des comptes-rendus de progression et des prochaines étapes.

**Backend :** `src/server/routes.ts` réserve les routes de création de plans, d’actions et de suivis au rôle `DIRECTION`, avec `students.manage`.

**Conséquence :** le rôle Direction peut créer et rédiger lui-même le suivi pédagogique. Pourtant, le panneau permet de désigner un responsable, mais les routes de création d’actions et de comptes-rendus restent réservées à Direction : la personne réellement chargée du suivi ne peut donc pas enregistrer elle-même son travail. Il faut séparer :
- la consultation et la supervision du plan par la Direction ;
- la création et la mise à jour des objectifs par les professionnels autorisés ;
- l’exécution des actions par le responsable désigné ;
- la rédaction du compte-rendu par la personne qui effectue réellement le suivi.

Le droit de participer à un plan ne doit pas automatiquement donner le droit de consulter tous les dossiers d’élèves ou les informations sensibles.

### P1 — Les permissions opérationnelles accordent un passe-droit général à la Direction

**Backend :** `src/server/auth.ts` et `src/server/schoolOperationsRoutes.ts`.

Le helper `requireOperationalPermission(permission)` autorise directement tout compte `DIRECTION` sans vérifier la permission individuelle. Les autres membres du personnel doivent disposer d’une autorisation active dans leur fiche.

Ce contournement concerne notamment les opérations Admissions, Bibliothèque, Transport, Cantine, Inventaire, Maintenance et Internat. Les tableaux de middleware de ces routes incluent la Direction, puis le helper lui donne l’accès automatiquement.

**Frontend :** `SchoolOperations.tsx` applique la même logique :
- la Direction voit automatiquement tous les modules qui ne sont pas classés sensibles ;
- la Direction peut gérer automatiquement ces modules ;
- les autres rôles doivent disposer de permissions explicites.

**Conséquence :** le contrôle par permission existe, mais la Direction le contourne par défaut. Cela explique pourquoi elle possède des accès opérationnels qui devraient être confiés à Administration, Comptabilité, RH ou Services scolaires. Il faut remplacer cette exception globale par des droits de supervision précis et des habilitations par module/action.

**Exceptions sensibles à examiner séparément :**
- RH et paie : Direction/RH passent par des permissions explicites ;
- santé : la route est actuellement limitée au rôle Direction et à une permission personnelle ;
- discipline : Direction et Services scolaires avec permissions explicites ;
- annonces envoyées : routes réservées à Direction.

Ces exceptions ne doivent pas être élargies sans définir le besoin métier et la confidentialité des données.

### P2 — La matrice d’autorisation existante ne représente plus la branche examinée

Le document `docs/audit/API_AUTHORIZATION_MATRIX.md` annonce une analyse de `main`, commit `01f528d989d665c3429987006b14a6e7e42cd032`, datée du 7 décembre 2026, et 166 déclarations. Le scan statique de la branche examinée le 23 décembre retrouve déjà 190 déclarations dans `src/server/routes.ts`, 36 dans `platformRoutes.ts`, 19 dans `personnelRoutes.ts`, 79 dans `schoolOperationsRoutes.ts` et 5 dans `schoolFeatureRoutes.ts`.

Ces nombres sont des déclarations de routes, pas des vulnérabilités. Les routes opérationnelles utilisent des tableaux de middleware nommés, et plusieurs routes protégées par `requireAuth` appliquent des vérifications métier dans leur handler. La matrice doit donc être régénérée et complétée par l’analyse de chaque handler ; l’ancien inventaire ne peut pas servir de preuve de conformité actuelle.

### P2 — Les catalogues de modules ne sont pas alignés

Les couches examinées ne décrivent pas le même inventaire :
- le menu Direction contient 10 entrées `FEATURE_*` et 9 entrées `OPERATION_*`, en plus des modules scolaires centraux ;
- le catalogue backend `SCHOOL_FEATURES` contient 11 entrées ;
- le hub `SchoolOperations` contient 12 modules opérationnels, dont RH, santé et discipline ;
- certains éléments de menu renvoient à un hub partagé, d’autres à un écran existant.

**Conséquence :** le nombre, le nom, le propriétaire métier et les droits des modules ne sont pas définis dans un registre unique. Il faut un catalogue central qui associe chaque module à son écran, ses routes API, ses rôles, ses permissions et ses actions.

### P2 — Le rendu des écrans ne vérifie pas systématiquement le rôle

Dans `DashboardLayout.tsx`, plusieurs composants sont rendus sans garde de rôle au point de dispatch, notamment `BULLETINS`, `COURSES`, `ASSIGNMENTS`, `FINANCE`, `OPERATIONS`, `FEATURE_*` et plusieurs écrans de dossiers.

Les menus sont filtrés par rôle, mais le composant principal ne vérifie pas toujours le rôle avant de monter l’écran. Les routes API doivent rester la barrière de sécurité, mais l’interface doit aussi refuser proprement les écrans non autorisés et les accès directs ou états de navigation obsolètes.

### P2 — Les formulaires dynamiques n’affichent pas correctement tous les types de champs

**Frontend :** `src/components/direction/SchoolFeaturesHub.tsx`
- Le type `textarea` est déclaré dans le modèle de champ, mais le rendu générique ne traite que `select` ; tous les autres types deviennent un élément `input`. Les champs prévus comme zones de texte multilignes ne sont donc pas rendus comme des `textarea`.
- Les classes des champs générés ne définissent pas explicitement un fond de surface, contrairement à plusieurs formulaires opérationnels qui utilisent `bg-white`.
- Les propriétés `min` et `max` existent dans le catalogue, mais ne sont pas reprises dans les attributs HTML du champ généré. Le backend vérifie les bornes, mais l’interface ne guide pas correctement la saisie.

**Backend :** `parsePayload` vérifie les champs autorisés, les champs obligatoires, les nombres, les dates et les options de sélection. Les options de sélection sont donc validées côté serveur ; le problème concerne notamment le rendu et l’expérience de saisie.

**Conséquence :** les formulaires générés manquent de cohérence visuelle et certains types de champs ne correspondent pas à leur définition. Un composant de formulaire commun doit rendre correctement texte, nombre, date, sélection, cases à cocher et texte multiligne, avec fond, états focus/erreur, aide et validation.

### P2 — Plusieurs champs représentant des personnes ou des entités réelles sont de simples champs texte

Dans `src/server/schoolFeatureRoutes.ts`, le catalogue définit par exemple :
- `className`, `subject` et `teacherName` comme texte libre pour la planification pédagogique ;
- `studentMatricule` comme texte libre dans le portfolio et l’orientation ;
- `supervisor` comme texte libre pour les clubs ;
- `targetRoles` et `participants` comme texte libre pour la formation du personnel.

Le serveur ne vérifie que certains matricules d’élèves. Il ne relie pas la classe, la matière, l’enseignant, le responsable ou les participants à leurs véritables enregistrements dans l’établissement.

**Conséquence :** un utilisateur peut saisir un nom ou une classe qui n’existe pas, faire une faute de frappe ou utiliser une personne d’un autre périmètre. Ces champs doivent devenir des sélecteurs alimentés par les données réelles, avec validation côté serveur de l’identifiant choisi et de son appartenance à l’établissement. Les listes multi-valeurs doivent avoir un vrai contrôle de sélection plutôt qu’un texte libre.

## 3. Cartographie fonctionnelle cible à examiner

Cette cartographie est une proposition de séparation des responsabilités, pas une modification déjà appliquée.

| Espace | Responsabilité principale à préserver |
|---|---|
| Direction | Pilotage, consultation globale, décisions, validation et publication selon les règles de l’établissement ; pas de création de devoirs ni de saisie pédagogique courante. |
| Administration | Dossiers élèves et familles, inscriptions/admissions, documents et opérations administratives autorisées. |
| Comptabilité | Versements, factures, encaissements, remboursements, reçus, caisse et écritures comptables selon permissions. |
| RH | Dossiers du personnel, contrats, congés et paie ; données confidentielles limitées aux permissions RH. |
| Services scolaires | Bibliothèque, transport, cantine, internat, inventaire et maintenance ; santé et discipline selon habilitations particulières. |
| Professeur | Classes et matières affectées, cours, leçons, devoirs, présences, évaluations, notes et suivi pédagogique. |
| Élève | Consultation de ses cours, devoirs, résultats, bulletins publiés, horaires et informations personnelles autorisées. |
| Parent | Consultation limitée aux enfants effectivement liés au compte : devoirs, résultats, bulletins publiés, présences, horaires et factures/reçus. |

Pour les bulletins, distinguer au minimum : calcul, vérification, approbation, publication et consultation. Le rôle qui saisit les notes ne doit pas automatiquement disposer du droit de publier les bulletins.

Pour chaque module, distinguer les actions `read`, `create`, `update`, `delete/archive`, `approve` et `publish`. Une permission globale « gérer le module » est trop large pour les données financières, RH, médicales et pédagogiques.

## 4. Contrôles positifs à conserver

- L’authentification scolaire est séparée du périmètre d’administration plateforme.
- Les sessions vérifient l’organisation du compte.
- Plusieurs modules opérationnels utilisent des permissions individuelles et des contrôles d’organisation.
- Les données de santé et de discipline sont identifiées comme sensibles dans les opérations.
- Le backend valide les options de sélection et les bornes numériques des formulaires dynamiques.
- Les routes de demande d’adhésion et d’approbation existent côté backend ; le problème constaté est leur raccordement aux chemins frontend.

Les corrections ne doivent pas supprimer ces contrôles ni remplacer les permissions serveur par de simples masquages de boutons.

## 5. Ce que les tests actuels confirment — et ce qu’ils ne vérifient pas

Les tests ne sont pas absents ; certains valident même explicitement les règles trop larges qui doivent maintenant être revues :

- `tests/security/staff_role_permission_matrix.test.ts` affirme que Direction passe sans grant explicite pour les opérations et les finances. Ces assertions reflètent les helpers actuels ; elles devront être modifiées si la Direction devient un rôle de supervision sans gestion quotidienne.
- `tests/integration/academic-roles.test.ts` vérifie le scénario où le professeur soumet les notes et où la Direction publie les résultats. Cette séparation est à conserver, mais le test ne prouve pas que la Direction est empêchée de créer des devoirs, des évaluations ou de saisir elle-même les notes.
- `tests/integration/administration_permissions.test.ts` vérifie que Direction peut consulter des dossiers sensibles santé/discipline lorsqu’une permission explicite lui est accordée.
- Les tests de demande d’adhésion vérifient les routes backend `/api/school-requests` et `/api/platform-admin/school-requests`, mais ne testent pas les chemins réellement appelés par `SchoolRequestModal` et `PlatformAdminLayout`.
- Aucun test relevé dans les fichiers examinés ne vérifie que Direction reçoit un refus pour `POST /assignments`, `POST /homework`, la création de plans de suivi pédagogique ou la saisie de notes.

Il faudra donc mettre à jour les tests en même temps que la matrice métier. Un test qui confirme l’ancienne règle n’est pas une preuve que cette règle correspond au besoin actuel.

## 6. Audit restant à exécuter

Cet audit est initial et statique ; il ne constitue pas encore une validation complète des huit rôles. Les travaux suivants restent nécessaires :

Un travail distinct sur l’accès élève/parent est déjà présent dans la PR brouillon [#119](https://github.com/guivenghtpromoh-wq/School-ha-ti-/pull/119), branche `fix/student-role-academic-access`. Il n’est pas fusionné dans la branche examinée ; ses corrections devront être intégrées à la matrice globale avant toute décision de fusion.

1. Reconstituer l’inventaire unique des modules et écrans, puis attribuer un propriétaire métier à chacun.
2. Examiner toutes les routes API des routeurs scolaires, RH, plateforme, opérations, finances et pédagogie, y compris les lectures, écritures, transitions et suppressions.
3. Vérifier pour chaque route : rôle, permission individuelle, organisation, propriété de l’objet, classe/matière/affectation et relation parent-enfant.
4. Comparer les menus, les composants rendus, les boutons et les formulaires pour chacun des huit rôles.
5. Vérifier tous les formulaires : fond, lisibilité, libellés, choix, champs obligatoires, valeurs par défaut, validations, états d’erreur et soumission API.
6. Ajouter des tests négatifs : un rôle non autorisé ne peut ni voir ni modifier via l’interface ou appeler directement l’API.
7. Ajouter des tests d’isolation entre deux établissements et entre deux familles/élèves.
8. Ajouter un test de bout en bout du formulaire public d’adhésion jusqu’à la liste plateforme, puis jusqu’à l’approbation.
9. Vérifier les parcours sur petit écran et les traductions français/créole.
10. Régénérer la matrice d’autorisation API : la matrice existante indique une analyse de `main` datée du 7 décembre 2026 et ne suffit pas à certifier l’état actuel.

## 7. Règle de changement

Aucune modification globale de permissions ne doit être appliquée avant que l’inventaire et la matrice cible soient vérifiés. Les corrections confirmées de raccordement API et de rendu des formulaires pourront ensuite être isolées, testées et soumises en PR brouillon. Aucun merge, déploiement ou changement de production n’est inclus dans cet audit.
