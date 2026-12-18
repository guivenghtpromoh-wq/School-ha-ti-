# SCHOOL HAÏTI — Matrice d’autorisation des routes API

**Référence analysée :** branche `main`, commit `01f528d989d665c3429987006b14a6e7e42cd032`  
**Date :** 7 décembre 2026  
**Portée :** inventaire statique des déclarations de routes dans les quatre routeurs Express principaux.  
**Nombre de déclarations inventoriées :** 166 (les tableaux de chemins peuvent exposer plusieurs alias HTTP).

> Cette matrice décrit les middlewares visibles dans les déclarations de routes. « Session requise » ne signifie pas que l’autorisation métier est prouvée : les requêtes doivent aussi contrôler l’organisation, la propriété de la ressource et les relations associées. Aucun test d’intrusion ni parcours complet n’a été exécuté dans le cadre de cette inspection.

## 1. Résultat de l’examen

Le projet dispose d’une architecture de permissions réelle :
- `requireAuth` valide le jeton signé et la session en base, contrôle la portée SCHOOL/PLATFORM et compare l’organisation de l’utilisateur à celle de la session.
- `requireRole` refuse les comptes sans rôle scolaire autorisé.
- Les routes de la plateforme utilisent des permissions dédiées, par exemple `platform.schools.read`.
- Les opérations scolaires utilisent un helper `directionOnly` qui combine authentification et rôle DIRECTION.
- Plusieurs handlers appliquent des contrôles d’accès aux objets (élève, classe, enfant lié, affectation enseignant, facture, conversation, document).

Ces protections sont positives. Les principaux risques viennent des chemins d’exécution qui ne partagent pas les mêmes protections, des données sensibles accessibles à un rôle trop large et de validations manquantes sur certaines relations.

## 2. État des constats et corrections sur la branche active

Les constats historiques ci-dessous ont été relevés lors de l’audit initial de `main`. La vérification du code sur `feat/school-haiti-complete-platform` montre que plusieurs ont depuis été corrigés :

| Sujet | État vérifié sur la branche active |
|---|---|
| Handler Vercel | Corrigé : validation de l’environnement en production, CSP Helmet, limiteur général, limiteurs spécifiques aux routes d’authentification, CSRF et en-têtes de sécurité. |
| `GET /users/:id` | Corrigé : compte plateforme non propriétaire reçoit un profil public minimal ; le profil complet est limité à l’utilisateur lui-même ou à la Direction du même établissement. |
| Documents du personnel | Corrigé : vérification du dossier personnel dans le même établissement, validation du type et du titre, acceptation d’un document protégé du même tenant ou d’un objet du stockage configuré sous le préfixe de l’établissement ; téléchargement privé avec jointure tenant. |
| Dossiers médicaux et disciplinaires | Corrigé au niveau des routes : permissions explicites `student.health.read/manage` et `student.discipline.read/manage`, contrôle du tenant et journalisation des consultations. |
| Date de naissance par défaut | Corrigé : une date réelle au format AAAA-MM-JJ est obligatoire et validée ; aucune date inventée n’est substituée. |
| Attribution de l’enseignant à l’appel | Corrigé : la Direction doit choisir un enseignant de l’établissement ; le professeur est lié à son affectation réelle à la classe et à la matière. |
| Dossier RH détaillé | À arbitrer : les routes historiques de détail sont réservées à la Direction et renvoient des champs très sensibles (identité nationale, adresse, rémunération, notes et documents). Décider explicitement si la Direction conserve cet accès complet ou si certaines données exigent une permission dédiée. |
| Suppression d’un élève | Non corrigé : la route réalise encore une suppression physique. Un flux d’archivage réversible et une politique de conservation doivent être conçus avant modification. |
| Pièces jointes de messagerie | Contrôles présents : la conversation est relue dans le tenant, la pièce jointe est résolue dans le tenant, `requireDocumentAccess` est appliqué et seule l’URL documentaire protégée est stockée. Les tests d’écriture/lecture entre deux établissements restent à exécuter. |
| Relations multi-tenant | À tester systématiquement : vérifier chaque relation étrangère et chaque objet lié sur les parcours d’écriture/lecture avec deux établissements isolés. |

Les sous-sections historiques suivantes décrivent les risques tels qu’ils existaient sur la révision initiale de `main`. Elles ne doivent pas être lues comme des vulnérabilités encore présentes lorsque le tableau ci-dessus indique « Corrigé ».

## 2.1. Constats historiques classés

### P1 — Handler Vercel : protections non alignées

**Fichiers :** `api/index.ts`, `server.ts`.

Constats visibles :
- le handler Vercel configure Helmet avec `contentSecurityPolicy: false` ;
- il applique un seul limiteur global à 1 000 requêtes par 15 minutes ;
- les limiteurs dédiés à la connexion, MFA, réauthentification et récupération de compte visibles dans `server.ts` ne sont pas montés dans ce handler ;
- l’appel explicite à `validateEnvironment()` n’est pas présent dans `api/index.ts`.

**Action :** extraire une configuration de sécurité commune, ajouter des limites spécifiques aux routes sensibles et valider l’environnement dans le handler serverless. Vérifier les tests de parité pour les deux modes de déploiement.

### P1 — Consultation de profils par l’espace plateforme sans permission dédiée

**Fichier :** `src/server/routes.ts`, handler `GET /users/:id`.

Le handler autorise le périmètre PLATFORM à recevoir un profil complet via la condition `isSelfOrDirection`, sans appeler explicitement une permission plateforme telle que `platform.users.read`. La route `/platform-admin/users` possède, elle, un contrôle de permission dédié.

**Risque :** un administrateur plateforme disposant d’un périmètre limité pourrait obtenir email, téléphone, identifiant institutionnel et autres champs du profil par cette route générique, même sans permission de lecture des utilisateurs. La portée exacte dépend des profils plateforme effectivement provisionnés.

**Action :** définir le comportement attendu pour PLATFORM sur cette route. Exiger une permission explicite ou limiter la réponse au profil public nécessaire. Ajouter un test pour un compte plateforme sans `platform.users.read`.

### P1 — Documents du personnel : cible non vérifiée et URL fournie par le client

**Fichier :** `src/server/personnelRoutes.ts`, `POST /direction/personnel/:id/documents`.

Le handler vérifie que `title`, `documentType` et `fileUrl` sont fournis, puis insère le document avec l’identifiant de personnel reçu dans l’URL. Dans le code inspecté, il ne vérifie pas préalablement que le membre du personnel existe dans l’organisation courante. Il accepte également un `fileUrl` arbitraire envoyé par le client, au lieu d’utiliser le flux de stockage scolaire validé.

**Risque :** création de références documentaires incohérentes ou rattachées à une cible d’un autre établissement si les contraintes relationnelles de la base ne bloquent pas ce cas ; liens externes non maîtrisés pour des pièces RH confidentielles.

**Action :** vérifier `personnel.id + organizationId` avant insertion, imposer le stockage privé contrôlé, valider type/format/taille et servir les documents par une route d’accès autorisée. Ajouter un test inter-établissements.

### P1 — Données médicales et disciplinaires accessibles à tout rôle DIRECTION

**Fichier :** `src/server/schoolOperationsRoutes.ts`, routes `/operations/health*` et `/operations/discipline*`.

Les handlers sont limités au rôle DIRECTION et filtrent les enregistrements par organisation. C’est une protection de tenant, mais elle ne distingue pas les membres de la Direction ayant un besoin légitime de consulter les données médicales ou les incidents sensibles.

**Risque :** accès interne trop large à des données particulièrement sensibles. Le code ne montre pas de permission plus fine pour ces routes.

**Action :** définir une permission métier spécifique et appliquer le principe du moindre privilège. Journaliser les consultations de dossiers médicaux et incidents, pas seulement les modifications. Vérifier les règles applicables avant de fixer les profils habilités.

### P1 — Informations RH très sensibles exposées au rôle DIRECTION

**Fichier :** `src/server/personnelRoutes.ts`, `GET /direction/personnel` et détail.

La liste renvoie notamment `nationalId`, adresse, salaire et notes à tout compte DIRECTION. Le détail renvoie aussi des documents, l’historique et les permissions.

**Risque :** l’accès est limité à l’organisation, mais il n’existe pas de séparation visible entre consultation administrative générale et consultation des données salariales ou d’identification nationale.

**Action :** établir une matrice de permissions RH plus précise, limiter les champs renvoyés selon l’action et tracer les consultations sensibles.

### P1 — Date de naissance par défaut inventée lors de la création d’un élève

**Fichier :** `src/server/routes.ts`, `POST /students`.

Le code utilise `birthDate || dateOfBirth || '2010-01-01'`. Si aucune date n’est fournie, une date arbitraire est enregistrée comme donnée réelle.

**Risque :** dossiers élèves inexacts, erreurs d’âge et de rapports, décisions administratives fondées sur une information fausse.

**Action :** rendre la date obligatoire si elle l’est dans les règles métier, ou permettre explicitement une valeur inconnue/null. Ne jamais inventer une date de naissance par défaut.

### P2 — Suppression physique d’un élève

**Fichier :** `src/server/routes.ts`, `DELETE /students/:id`.

La route effectue une suppression physique après contrôle de l’organisation. L’impact sur les notes, présences, bulletins, factures, paiements, reçus et historiques dépend des contraintes FK et des règles de suppression configurées dans le schéma.

**Action :** inspecter toutes les clés étrangères et cascades. Pour les dossiers scolaires réels, préférer une désactivation/archivage réversible et conserver les historiques. Ne pas changer le comportement sans migration et plan de conservation validés.

### P2 — Attribution d’enseignant lors d’un appel créé par la Direction

**Fichier :** `src/server/routes.ts`, `POST /attendance`.

Lorsque l’appel est créé par DIRECTION, le handler sélectionne le premier enseignant trouvé dans l’organisation pour renseigner `teacherId`. Il ne demande pas à la Direction de désigner l’enseignant réellement responsable de la séance.

**Risque :** attribution erronée dans l’historique et les rapports de présence.

**Action :** utiliser l’enseignant explicitement associé à la séance ou rendre la sélection obligatoire ; vérifier son appartenance à l’organisation et son affectation à la classe/matière.

### P2 — Cohérence de tenant des relations liées

Plusieurs handlers filtrent correctement la ressource principale par `organizationId`. Pour les jointures, références étrangères et écritures associées, il faut vérifier systématiquement que **chaque objet lié** appartient aussi au même établissement : classe, matière, enseignant, élève, utilisateur, document, compte comptable, véhicule, route, employé RH et destinataire de notification.

**Action :** ajouter des contraintes composites lorsque cela est adapté, des validations de relations côté serveur et des tests où l’identifiant lié appartient à un autre établissement.

### P2 — Conversations et pièces jointes

Les handlers d’envoi et de lecture vérifient l’appartenance de l’utilisateur à la conversation ; la lecture vérifie aussi l’organisation de la conversation. L’envoi vérifie la ligne de membre mais ne relit pas explicitement l’organisation de la conversation dans le même handler. Le champ `attachmentUrl` est accepté dans le payload du message.

**Action :** vérifier explicitement la conversation et son organisation avant insertion, valider que chaque pièce jointe est une ressource privée autorisée, et empêcher les URLs externes ou non signées de devenir un contournement du contrôle documentaire. Ajouter des tests sur conversations mal formées et identifiants d’un autre tenant.

### P2 — Contrôle des données RH liées

Le détail personnel vérifie la fiche principale dans l’organisation, puis lit le compte utilisateur lié avec un filtre par identifiant utilisateur seul. La cohérence de cette relation dépend donc aussi de l’intégrité de `personnel.userId` et des contraintes du schéma.

**Action :** vérifier le lien avec `users.organizationId = orgId` et s’assurer que les contraintes de base interdisent un lien vers un compte d’un autre établissement.

## 3. Contrôles positifs observés

Les points suivants sont bien représentés dans le code inspecté :
- authentification par session en base, révocation et expiration ;
- comparaison du périmètre de session et de l’organisation de l’utilisateur ;
- rôle scolaire reconstruit depuis l’utilisateur en base, pas depuis un rôle client ;
- contrôles parent-enfant via la table de liaison ;
- contrôles d’affectation enseignant/classe/matière dans les helpers d’autorisation ;
- filtrage des listes d’élèves, factures, paiements et quittances par rôle et organisation ;
- vérification de l’appartenance à l’établissement pour les téléchargements de documents ;
- permissions dédiées pour la plupart des routes d’administration plateforme ;
- journalisation de nombreuses opérations d’écriture.

Ces contrôles doivent être préservés et renforcés, pas remplacés par une refonte simplificatrice.

## 4. Inventaire des routes observées

Les chemins et middlewares ci-dessous sont extraits des déclarations de routes des quatre routeurs principaux. Les règles d’accès aux objets restent à vérifier dans le corps de chaque handler.

| Méthode | Chemin déclaré | Source | Middleware visible |
|---|---|---|---|
| `GET` | `'/auth/status'` | `src/server/routes.ts:198` | Contrôle dans le handler à vérifier |
| `POST` | `'/auth/login'` | `src/server/routes.ts:208` | Contrôle dans le handler à vérifier |
| `POST` | `'/auth/mfa-verify'` | `src/server/routes.ts:400` | Contrôle dans le handler à vérifier |
| `POST` | `'/auth/reauthenticate'` | `src/server/routes.ts:499` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/auth/logout'` | `src/server/routes.ts:549` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/auth/activate'` | `src/server/routes.ts:576` | Contrôle dans le handler à vérifier |
| `POST` | `'/auth/forgot-password'` | `src/server/routes.ts:707` | Contrôle dans le handler à vérifier |
| `POST` | `'/auth/reset-password'` | `src/server/routes.ts:767` | Contrôle dans le handler à vérifier |
| `GET` | `'/auth/verify'` | `src/server/routes.ts:844` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/auth/me'` | `src/server/routes.ts:857` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/auth/update-public-key'` | `src/server/routes.ts:876` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/auth/change-password'` | `src/server/routes.ts:911` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/classes'` | `src/server/routes.ts:960` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/classes/:id'` | `src/server/routes.ts:1010` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/classes'` | `src/server/routes.ts:1041` | Session + rôle ['DIRECTION'] |
| `GET` | `'/subjects'` | `src/server/routes.ts:1075` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/subjects'` | `src/server/routes.ts:1089` | Session + rôle ['DIRECTION'] |
| `GET` | `'/teachers'` | `src/server/routes.ts:1113` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/teachers/:id'` | `src/server/routes.ts:1231` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/teachers'` | `src/server/routes.ts:1304` | Session + rôle ['DIRECTION'] |
| `GET` | `'/students'` | `src/server/routes.ts:1393` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/students/:id'` | `src/server/routes.ts:1501` | Session; autorisation objet/tenant à vérifier dans handler |
| `PUT` | `'/students/:id'` | `src/server/routes.ts:1556` | Session + rôle ['DIRECTION'] |
| `DELETE` | `'/students/:id'` | `src/server/routes.ts:1606` | Session + rôle ['DIRECTION'] |
| `POST` | `'/students'` | `src/server/routes.ts:1639` | Session + rôle ['DIRECTION'] |
| `GET` | `'/guardians'` | `src/server/routes.ts:1723` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/guardians'` | `src/server/routes.ts:1839` | Session + rôle ['DIRECTION'] |
| `GET` | `'/attendance'` | `src/server/routes.ts:1942` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/attendance'` | `src/server/routes.ts:2018` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `GET` | `'/timetable'` | `src/server/routes.ts:2113` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/timetable'` | `src/server/routes.ts:2203` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `GET` | `'/terms'` | `src/server/routes.ts:2313` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/assessments'` | `src/server/routes.ts:2336` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/assessments'` | `src/server/routes.ts:2407` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `PATCH` | `'/assessments/:id/status'` | `src/server/routes.ts:2501` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `GET` | `'/assessments/:id/grades'` | `src/server/routes.ts:2565` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/assessments/:id/grades'` | `src/server/routes.ts:2622` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `POST` | `'/report-cards/generate'` | `src/server/routes.ts:2920` | Session + rôle ['DIRECTION'] |
| `POST` | `'/bulletins/generate'` | `src/server/routes.ts:2921` | Session + rôle ['DIRECTION'] |
| `GET` | `'/report-cards'` | `src/server/routes.ts:2991` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/bulletins'` | `src/server/routes.ts:2992` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/finance/registers'` | `src/server/routes.ts:3003` | Session + rôle ['DIRECTION'] |
| `POST` | `'/finance/registers/open'` | `src/server/routes.ts:3016` | Session + rôle ['DIRECTION'] |
| `POST` | `'/finance/sessions/:id/close'` | `src/server/routes.ts:3073` | Session + rôle ['DIRECTION'] |
| `GET` | `'/finance/invoices'` | `src/server/routes.ts:3143` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/finance/invoices'` | `src/server/routes.ts:3256` | Session + rôle ['DIRECTION'] |
| `POST` | `'/finance/payments'` | `src/server/routes.ts:3302` | Session + rôle ['DIRECTION'] |
| `GET` | `'/finance/payments'` | `src/server/routes.ts:3549` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/finance/receipts'` | `src/server/routes.ts:3646` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/finance/receipts/:receiptNumber'` | `src/server/routes.ts:3697` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/finance/journal'` | `src/server/routes.ts:3753` | Session + rôle ['DIRECTION'] |
| `GET` | `'/social/posts'` | `src/server/routes.ts:3772` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/social/posts'` | `src/server/routes.ts:3815` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/social/posts/:id/react'` | `src/server/routes.ts:3853` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/social/posts/:id/comments'` | `src/server/routes.ts:3888` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/social/posts/:id/comments'` | `src/server/routes.ts:3919` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/users/search'` | `src/server/routes.ts:3957` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/users/:id'` | `src/server/routes.ts:3985` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/conversations'` | `src/server/routes.ts:4127` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/messaging/conversations'` | `src/server/routes.ts:4128` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/conversations'` | `src/server/routes.ts:4131` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/messages'` | `src/server/routes.ts:4269` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/messaging/messages'` | `src/server/routes.ts:4270` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/conversations/:id/messages'` | `src/server/routes.ts:4271` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/conversations/:id/messages'` | `src/server/routes.ts:4335` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/messaging/conversations/:id/messages'` | `src/server/routes.ts:4336` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/courses'` | `src/server/routes.ts:4343` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/courses'` | `src/server/routes.ts:4376` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `GET` | `'/courses/:id/lessons'` | `src/server/routes.ts:4429` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/courses/:id/lessons'` | `src/server/routes.ts:4445` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `GET` | `'/courses/:id/virtual-sessions'` | `src/server/routes.ts` | Session + appartenance au cours + isolation de l’établissement |
| `POST` | `'/courses/:id/virtual-sessions'` | `src/server/routes.ts` | Session + rôle DIRECTION/PROFESSEUR + contrôle d’accès au cours + validation des dates, durée et URL HTTPS |
| `GET` | `'/courses/:id/virtual-sessions/:sessionId/attendance'` | `src/server/routes.ts` | Session + rôle DIRECTION/PROFESSEUR + appartenance au cours |
| `PATCH` | `'/courses/:id/virtual-sessions/:sessionId/attendance/:userId'` | `src/server/routes.ts` | Session + rôle DIRECTION/PROFESSEUR + élève inscrit dans la classe du cours + présence `PRESENT/ABSENT` |
| `POST` | `'/courses/:id/virtual-sessions/:sessionId/join'` | `src/server/routes.ts` | Session + rôle DIRECTION/PROFESSEUR/ELEVE + appartenance au cours + séance active |
| `POST` | `'/courses/:id/virtual-sessions/:sessionId/leave'` | `src/server/routes.ts` | Session + rôle DIRECTION/PROFESSEUR/ELEVE + appartenance au cours + présence active |
| `PATCH` | `'/courses/:id/virtual-sessions/:sessionId/status'` | `src/server/routes.ts` | Session + rôle DIRECTION/PROFESSEUR + appartenance au cours |
| `GET` | `'/assignments'` | `src/server/routes.ts:4504` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/homework'` | `src/server/routes.ts:4505` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/assignments'` | `src/server/routes.ts:4552` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `POST` | `'/homework'` | `src/server/routes.ts:4553` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `GET` | `'/dashboard/stats'` | `src/server/routes.ts:4559` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/audit-logs'` | `src/server/routes.ts:4675` | Session + rôle ['DIRECTION'] |
| `GET` | `'/direction/audit-logs'` | `src/server/routes.ts:4676` | Session + rôle ['DIRECTION'] |
| `GET` | `'/webrtc/ice-servers'` | `src/server/routes.ts:4685` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/documents'` | `src/server/routes.ts:4759` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/documents'` | `src/server/routes.ts:4875` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `POST` | `'/documents/presign-upload'` | `src/server/routes.ts:4953` | Session + rôle ['DIRECTION', 'PROFESSEUR'] |
| `GET` | `'/documents/:id/download'` | `src/server/routes.ts:4981` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `['/direction/personnel', '/personnel']` | `src/server/personnelRoutes.ts:71` | Session + rôle ['DIRECTION'] |
| `GET` | `'/direction/personnel/:id'` | `src/server/personnelRoutes.ts:134` | Session + rôle ['DIRECTION'] |
| `POST` | `['/direction/personnel', '/personnel']` | `src/server/personnelRoutes.ts:216` | Session + rôle ['DIRECTION'] |
| `PUT` | `'/direction/personnel/:id'` | `src/server/personnelRoutes.ts:334` | Session + rôle ['DIRECTION'] |
| `POST` | `'/direction/personnel/:id/suspend'` | `src/server/personnelRoutes.ts:394` | Session + rôle ['DIRECTION'] |
| `POST` | `'/direction/personnel/:id/reactivate'` | `src/server/personnelRoutes.ts:447` | Session + rôle ['DIRECTION'] |
| `GET` | `'/direction/personnel/:id/permissions'` | `src/server/personnelRoutes.ts:495` | Session + rôle ['DIRECTION'] |
| `POST` | `'/direction/personnel/:id/permissions'` | `src/server/personnelRoutes.ts:531` | Session + rôle ['DIRECTION'] |
| `GET` | `'/direction/personnel/:id/documents'` | `src/server/personnelRoutes.ts:602` | Session + rôle ['DIRECTION'] |
| `POST` | `'/direction/personnel/:id/documents'` | `src/server/personnelRoutes.ts:619` | Session + rôle ['DIRECTION'] |
| `GET` | `'/direction/personnel/:id/history'` | `src/server/personnelRoutes.ts:661` | Session + rôle ['DIRECTION'] |
| `GET` | `'/direction/personnel/functions'` | `src/server/personnelRoutes.ts:689` | Session + rôle ['DIRECTION'] |
| `POST` | `'/direction/personnel/functions'` | `src/server/personnelRoutes.ts:704` | Session + rôle ['DIRECTION'] |
| `GET` | `'/direction/personnel/departments'` | `src/server/personnelRoutes.ts:728` | Session + rôle ['DIRECTION'] |
| `POST` | `'/direction/personnel/departments'` | `src/server/personnelRoutes.ts:743` | Session + rôle ['DIRECTION'] |
| `POST` | `'/direction/personnel/:id/invitation'` | `src/server/personnelRoutes.ts:769` | Session + rôle ['DIRECTION'] |
| `GET` | `['/platform-bootstrap/verify/:token', '/bootstrap/platform-admin/verify/:token']` | `src/server/platformRoutes.ts:146` | Limiteur bootstrap; public avant création du compte |
| `GET` | `['/platform-bootstrap/mfa-setup/:token', '/bootstrap/platform-admin/mfa-setup/:token']` | `src/server/platformRoutes.ts:196` | Limiteur bootstrap; public avant création du compte |
| `POST` | `['/platform-bootstrap/submit/:token', '/bootstrap/platform-admin/submit/:token']` | `src/server/platformRoutes.ts:275` | Limiteur bootstrap; public avant création du compte |
| `POST` | `'/school-requests'` | `src/server/platformRoutes.ts:536` | Limiteur public; endpoint de demande |
| `GET` | `'/platform-admin/stats'` | `src/server/platformRoutes.ts:576` | Session + administrateur plateforme |
| `GET` | `['/platform-admin/schools', '/platform/schools']` | `src/server/platformRoutes.ts:618` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/schools/:id'` | `src/server/platformRoutes.ts:670` | Session + permission plateforme nommée |
| `POST` | `'/platform-admin/schools'` | `src/server/platformRoutes.ts:751` | Session + permission plateforme nommée |
| `PATCH` | `'/platform-admin/schools/:id'` | `src/server/platformRoutes.ts:922` | Session + permission plateforme nommée |
| `POST` | `['/platform-admin/schools/:id/suspend', '/platform/schools/:id/suspend']` | `src/server/platformRoutes.ts:960` | Session + permission plateforme nommée |
| `POST` | `'/platform-admin/schools/:id/archive'` | `src/server/platformRoutes.ts:996` | Session + permission plateforme nommée |
| `POST` | `'/platform-admin/schools/:id/reactivate'` | `src/server/platformRoutes.ts:1031` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/school-requests'` | `src/server/platformRoutes.ts:1061` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/school-requests/:id'` | `src/server/platformRoutes.ts:1088` | Session + permission plateforme nommée |
| `PATCH` | `'/platform-admin/school-requests/:id/status'` | `src/server/platformRoutes.ts:1107` | Session + permission plateforme nommée |
| `POST` | `'/platform-admin/school-requests/:id/reject'` | `src/server/platformRoutes.ts:1138` | Session + permission plateforme nommée |
| `POST` | `'/platform-admin/school-requests/:id/approve'` | `src/server/platformRoutes.ts:1184` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/users'` | `src/server/platformRoutes.ts:1396` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/personnel'` | `src/server/platformRoutes.ts:1437` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/support'` | `src/server/platformRoutes.ts:1476` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/reports'` | `src/server/platformRoutes.ts:1496` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/audit'` | `src/server/platformRoutes.ts:1534` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/security'` | `src/server/platformRoutes.ts:1564` | Session + permission plateforme nommée |
| `GET` | `'/platform-admin/settings'` | `src/server/platformRoutes.ts:1594` | Session + administrateur plateforme |
| `POST` | `'/platform-admin/reauth'` | `src/server/platformRoutes.ts:1607` | Session + administrateur plateforme |
| `GET` | `'/operations/admissions'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/ADMINISTRATION + `admissions.read` |
| `POST` | `'/operations/admissions'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/ADMINISTRATION + `admissions.manage` |
| `GET` | `'/operations/admissions/classes'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/ADMINISTRATION + `admissions.read`; identifiants et noms des classes de l’établissement |
| `PATCH` | `'/operations/admissions/:id/status'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/ADMINISTRATION + `admissions.manage` |
| `GET/POST` | `'/operations/library/books'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `library.read/manage` selon méthode |
| `GET` | `'/operations/library/borrowers'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `library.read`; retourne uniquement ID, nom et rôle |
| `GET/POST` | `'/operations/library/loans'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `library.read/manage` selon méthode |
| `POST` | `'/operations/library/loans/:id/return'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `library.manage` |
| `GET/POST` | `'/operations/transport/vehicles'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `transport.read/manage` selon méthode |
| `GET/POST` | `'/operations/transport/routes'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `transport.read/manage` selon méthode |
| `GET` | `'/operations/transport/students'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `transport.read`; données minimales des élèves inscrits |
| `GET/POST` | `'/operations/transport/assignments'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `transport.read/manage` selon méthode |
| `GET/POST` | `'/operations/canteen/menus'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `canteen.read/manage` selon méthode |
| `GET` | `'/operations/canteen/students'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `canteen.read`; données minimales des élèves inscrits |
| `GET/POST` | `'/operations/canteen/subscriptions'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `canteen.read/manage` selon méthode |
| `GET/POST` | `'/operations/inventory/items'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `inventory.read/manage` selon méthode |
| `GET` | `'/operations/inventory/transactions'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `inventory.read` |
| `POST` | `'/operations/inventory/transactions'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `inventory.manage` |
| `GET/POST/PATCH` | `'/operations/maintenance'` et `'/operations/maintenance/:id/status'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `maintenance.read/manage` selon méthode |
| `GET` | `'/operations/hr/personnel'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/RH + `hr.records.read`; retourne les dossiers administratifs actifs qui ne possèdent pas encore de dossier RH |
| `GET` | `'/operations/hr/users'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/RH + `hr.records.read`; retourne uniquement les comptes actifs du personnel |
| `GET/POST` | `'/operations/hr/employees'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/RH + `hr.records.read/manage`; la création d’un dossier exige un dossier administratif actif du même établissement ; le compte de connexion reste facultatif |
| `PATCH` | `'/operations/hr/employees/:id/status'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + `hr.records.manage`; synchronise le statut du dossier administratif, désactive/réactive le compte selon le statut, révoque les sessions à la suspension/fin d’emploi et clôture les contrats actifs/rejette les congés en attente à la fin d’emploi |
| `GET/POST` | `'/operations/hr/contracts'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/RH + `hr.records.read/manage` selon méthode |
| `GET/POST/PATCH` | `'/operations/hr/leaves'` et `'/operations/hr/leaves/:id/status'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/RH + `hr.records.read/manage` selon méthode |
| `GET/POST` | `'/operations/hr/payroll'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/RH + `hr.payroll.read/manage` selon méthode ; permissions distinctes des dossiers RH |
| `POST` | `'/operations/hr/payroll/:id/approve'` | `src/server/schoolOperationsRoutes.ts` | `hr.payroll.manage`; verrouillage transactionnel, approbation interdite au créateur, acteur et date enregistrés |
| `POST` | `'/operations/hr/payroll/:id/pay'` | `src/server/schoolOperationsRoutes.ts` | `hr.payroll.manage`; paiement uniquement après approbation, date non future, acteur du paiement enregistré et transition idempotente |
| `GET` | `'/operations/hr/me/payslips'` | `src/server/schoolOperationsRoutes.ts` | Session scolaire ; bulletins APPROVED/PAID du seul compte connecté, réponses privées sans cache |
| `GET` | `'/operations/health/students'` et `'/operations/health'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `student.health.read` |
| `GET/PUT` | `'/operations/health/:studentId'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `student.health.read/manage` selon méthode |
| `GET` | `'/operations/discipline/students'` et `'/operations/discipline'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `student.discipline.read` |
| `POST` | `'/operations/discipline'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `student.discipline.manage` |
| `GET/POST` | `'/operations/boarding/rooms'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `boarding.read/manage` selon méthode |
| `GET` | `'/operations/boarding/students'` et `'/operations/boarding/assignments'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `boarding.read` |
| `POST` | `'/operations/boarding/assignments'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `boarding.manage` |
| `PATCH` | `'/operations/boarding/assignments/:id/status'` | `src/server/schoolOperationsRoutes.ts` | Session + tenant + rôle DIRECTION/SERVICES_SCOLAIRES + `boarding.manage` |
| `GET` | `'/operations/notifications'` | `src/server/schoolOperationsRoutes.ts:456` | Session; autorisation objet/tenant à vérifier dans handler |
| `POST` | `'/operations/notifications'` | `src/server/schoolOperationsRoutes.ts:461` | Session + rôle DIRECTION (helper directionOnly) |
| `POST` | `'/operations/notifications/:id/read'` | `src/server/schoolOperationsRoutes.ts:478` | Session; autorisation objet/tenant à vérifier dans handler |
| `GET` | `'/operations/demo-data'` | `src/server/schoolOperationsRoutes.ts:490` | Session + rôle DIRECTION (helper directionOnly) |
| `POST` | `'/operations/demo-data/register'` | `src/server/schoolOperationsRoutes.ts:495` | Session + rôle DIRECTION (helper directionOnly) |
| `DELETE` | `'/operations/demo-data'` | `src/server/schoolOperationsRoutes.ts:508` | Session + rôle DIRECTION (helper directionOnly) |

## 4.1. Signalisation WebSocket des classes virtuelles

Les messages de salle sont traités dans `server.ts` sur `/ws/signaling`. Le handshake exige une session HTTP valide, une session non révoquée en base, un compte actif et une origine autorisée.

| Message | Autorisation serveur | Effet |
|---|---|---|
| `ROOM_JOIN` | Séance de l’établissement, statut `IN_PROGRESS`, Direction, professeur responsable du cours ou élève inscrit dans la classe | Inscrit le participant dans une salle Redis limitée à six personnes et notifie les membres déjà présents. |
| `ROOM_HEARTBEAT` | Socket ayant rejoint cette salle et autorisation de séance toujours valide | Renouvelle la présence temporaire du participant. |
| `ROOM_LEAVE` | Socket membre de la salle | Retire le participant et notifie les autres membres. |
| `ROOM_OFFER`, `ROOM_ANSWER`, `ROOM_ICE` | Expéditeur et destinataire membres actifs de la même salle ; rôle et établissement de l’expéditeur revérifiés | Relais SDP/ICE vers le destinataire par le canal Redis de signalisation. |

Les messages de salle ne reçoivent pas de jeton de session dans l’URL : l’authentification repose sur le cookie de session HttpOnly du handshake. Les contrôles d’appartenance sont faits côté serveur ; les identifiants envoyés par le navigateur ne suffisent pas à autoriser un accès.

## 5. Tests de sécurité obligatoires

Créer des tests d’intégration utilisant au minimum deux établissements isolés (A et B), avec comptes Direction, Professeur, Élève, Parent et comptes plateforme aux permissions différentes.

| Scénario | Résultat attendu |
|---|---|
| Direction A lit un élève B par ID | 403 ou 404, aucune donnée révélée. |
| Professeur A lit un élève hors de ses classes | Refus. |
| Parent A lit un dossier d’un enfant non lié | Refus. |
| Élève A lit facture/quittance d’un autre élève | Refus. |
| Compte A utilise une classe, matière ou employé RH de B dans une écriture | Refus et aucune ligne créée. |
| Professeur tente d’accéder aux finances | Refus. |
| Personnel RH A joint un document à un membre du personnel B | Refus. |
| Compte plateforme sans permission users.read appelle GET /users/:id | Refus ou profil public minimal, selon politique approuvée. |
| Professeur sans permission médicale tente /operations/health | Refus. |
| Utilisateur non membre tente d’envoyer/lire un message | Refus. |
| Pièce jointe d’un autre établissement est utilisée dans un message | Refus. |
| Session révoquée appelle une route privée | 401. |
| Même requête sensible passe par Express et Vercel | Mêmes protections et même résultat. |
| Création d’élève sans date de naissance | Erreur de validation ou valeur explicitement inconnue, jamais une date inventée. |

Pour chaque scénario, vérifier à la fois la réponse HTTP et l’absence de modification en base.

## 6. Ordre de correction recommandé

1. **P0 opérationnel avant ouverture publique :** vérifier et renouveler les secrets exposés, puis faire passer tous les tests inter-établissements.
2. **P1 sécurité :** aligner le handler Vercel, limiter l’accès plateforme à GET /users/:id, sécuriser les documents RH et définir des permissions fines pour les dossiers médicaux, disciplinaires et salariaux.
3. **P1 intégrité des données :** supprimer la date de naissance fictive par défaut.
4. **P2 intégrité métier :** revoir la suppression d’élèves et l’attribution d’enseignant lors de l’appel.
5. **P2 relations multi-tenant :** auditer chaque FK et relation entrante.
6. **P2 messagerie :** vérifier tenant et pièces jointes dans le handler d’envoi.
7. Rejouer la CI, les tests de sécurité et la recette sur un environnement de staging.

## 7. Limites de cette matrice

- Elle inventorie les routes déclarées dans les quatre routeurs indiqués, pas les éventuelles routes ajoutées dynamiquement par d’autres modules ou services.
- Les contrôles visibles ont été examinés de manière ciblée ; chaque handler n’a pas fait l’objet d’un test d’exécution.
- Les effets de cascade et contraintes relationnelles doivent être confirmés dans le schéma complet et les migrations.
- Les statuts de permission et rôles réels provisionnés en production ne sont pas accessibles depuis une revue statique.
- Les constats marqués « risque » doivent être confirmés par tests avant d’être qualifiés de vulnérabilités exploitables.

**Conclusion :** les bases d’autorisation sont présentes, mais les zones sensibles RH/médicales, les documents du personnel, le handler Vercel et les données par défaut doivent être corrigés ou validés avant d’ouvrir largement la plateforme.
