# Lot 10 — Sécurité ultime de School Haïti

**Branche dédiée :** `security/lot-10-ultimate`  
**Base :** `569ca1b91a313f08255b556d1e6d733087699f77`  
**Statut :** audit initial ouvert — aucune certification de sécurité  
**Règle :** aucun déploiement, merge, force-push ou changement de secrets fournisseur sans autorisation et procédure contrôlée.

## Objectif

Auditer puis renforcer toute la plateforme : portail public, dix espaces, API, base PostgreSQL, authentification, autorisations, stockage, temps réel, infrastructure, chaîne CI/CD, sauvegardes et données personnelles. Le niveau de sécurité doit être vérifié par des tests négatifs et des preuves reproductibles, pas seulement par la présence de middlewares.

## Constats établis avant les tests du Lot 10

| Priorité | Constat | Preuve / portée | État |
|---|---|---|---|
| Critique | Des identifiants de services ont été exposés dans un ancien `.env.example` de l'historique Git. | Les identifiants concernés ont été révoqués selon la confirmation explicite de l'opérateur (2026-12-19). | Révocation confirmée par l'opérateur |
| Élevée | Les secrets exposés nécessitaient une révocation fournisseur. | L'opérateur confirme que cette opération est déjà terminée; aucune nouvelle révocation n'est demandée. | Clos selon confirmation opérateur |
| Élevée | La branche de sécurité créée est actuellement non protégée. | Métadonnées GitHub de `security/lot-10-ultimate`: protection désactivée, aucun contrôle obligatoire. | Configuration GitHub à durcir |
| Élevée | La sécurité réelle de production n'est pas certifiable par les seuls tests du dépôt. | Pas d'accès aux journaux fournisseurs, à la base de production, aux configurations Cloudflare/Railway ou à un environnement de préproduction dans cette session. | Vérification externe requise |
| À auditer | Contrôles d'authentification, MFA/réauthentification, permissions, isolation multi-établissement, IDOR, CSRF, WebSocket, téléversements, documents privés, secrets, journalisation et restauration. | Code et tests existants identifiés; couverture et efficacité à revalider. | Ouvert |

## Périmètre obligatoire

1. **Identité et sessions** — Firebase Auth/Admin, échange de session, cookies, signature, expiration, révocation, MFA, récupération de compte, bootstrap et réauthentification sensible.
2. **Autorisations** — RBAC/permissions minimales, séparation Super Admin/Direction, accès par objet, propriétaire, établissement, classe, matière, relation parent-enfant et affectation du personnel.
3. **Isolation multi-tenant** — toutes les lectures/écritures SQL, filtres d'organisation côté serveur, identifiants forgés, exports, recherches, tâches asynchrones et stockage.
4. **API et navigateur** — validation Zod, mass assignment, injection SQL, XSS, CSRF, CORS, Helmet/CSP, limites de débit, quotas, erreurs et divulgation d'informations.
5. **Fichiers et données sensibles** — téléversements, signatures, types réels, taille, antivirus/inspection si disponible, URLs pré-signées, accès privé, santé, discipline, documents, certificats et rétention.
6. **Temps réel** — authentification et autorisation de chaque connexion, canal, conversation et événement; contrôle d'origine; révocation en cours de connexion.
7. **Cryptographie et secrets** — stockage, rotation, chiffrement au repos/en transit, clés MFA/bootstrap, sauvegardes, variables d'environnement et historique Git.
8. **Infrastructure Cloudflare + Railway** — proxy de confiance, TLS, DNS, règles WAF/rate limiting, secrets, réseau, accès administratifs, logs, health checks et absence d'exposition de services internes.
9. **Base et continuité** — privilèges SQL, contraintes, migrations, sauvegardes chiffrées, restauration testée, RPO/RTO, audit des opérations sensibles.
10. **Chaîne de livraison** — dépendances, lockfile, scripts, GitHub Actions, permissions minimales des workflows, protection des branches, artefacts et provenance.
11. **Auditabilité et réponse aux incidents** — logs sans secrets, événements inviolables autant que possible, alertes, procédures de révocation et plan de réponse.
12. **Confidentialité et mineurs** — minimisation, séparation des données, accès des parents, données médicales, durée de conservation et publication publique.

## Méthode et critères de clôture

- Cartographier les surfaces et les flux de données avant modification.
- Examiner le code source et les configurations, puis écrire des tests reproduisant chaque risque confirmé.
- Classer chaque constat par gravité, exploitabilité, impact, preuve, correction et test de non-régression.
- Corriger par petits changements ciblés sur cette branche; conserver le comportement métier légitime.
- Exécuter typecheck, tests unitaires/intégration/sécurité, migrations sur base isolée, build et scans de secrets/dépendances.
- Tester explicitement les refus d'accès (401/403/404 selon le contrat), les tentatives inter-établissements, les rôles et les ressources appartenant à d'autres utilisateurs.
- Valider les paramètres Cloudflare/Railway et les rotations avec les opérateurs dans leurs consoles; ne jamais demander ni inscrire des secrets dans Git ou dans le chat.
- Produire un rapport final avec les preuves, les risques résiduels, les actions opérateur et les contrôles qui restent impossibles à vérifier.

**Le Lot 10 ne sera clos que si aucun constat critique/élevé non accepté ne subsiste, si les tests de sécurité passent sur le SHA final, si les secrets exposés sont effectivement révoqués/rotés, si la configuration d'hébergement est vérifiée et si une restauration de sauvegarde est démontrée.** Un scan CI vert seul ne suffit pas.


### Quatrième revue ciblée — isolation multi-établissement et permissions

- **Contrôles d'accès aux élèves** : les helpers `requireStudentAccess`, `requireParentChildAccess`, `requireTeacherClassAccess` et `requireTeacherSubjectAccess` recherchent les dossiers/classes/matières dans le `organizationId` de la session. Les parents sont limités aux liens enregistrés dans `studentGuardians`; les enseignants aux classes/matières affectées dans `teacherAssignments`; les élèves à leur propre dossier. La Direction reste limitée à son établissement. Constat de code favorable, à compléter par les tests CI et les tests d'intégration.
- **Finance** : `GET /finance/invoices` impose le `organizationId` de la session et limite les élèves à leur dossier, les parents à leurs enfants; les enseignants sont refusés. Les rôles Direction/Comptabilité peuvent consulter les factures de leur établissement, avec filtrage optionnel par élève. Les requêtes examinées joignent les factures aux élèves; l'audit de toutes les mutations financières reste ouvert.
- **Santé scolaire** : les routes examinées exigent Direction + permissions `student.health.read/manage`, filtrent les dossiers et élèves par établissement, mettent les réponses en `private, no-store` et journalisent les consultations. Les listes ne retournent pas les notes médicales détaillées.
- **Discipline** : les routes examinées exigent Direction ou Services scolaires avec permission `student.discipline.read/manage`; les lectures et jointures vérifient l'établissement, et les réponses sensibles sont marquées no-store. La granularité des permissions et les règles de conservation restent à vérifier.
- **Dossiers du personnel** : les routes consultées filtrent les fiches, documents, historique, permissions, comptes liés, enseignants, RH et sessions par `organizationId`. Le téléchargement des documents du personnel joint la fiche du personnel dans le même établissement et journalise l'accès.
- **Écart P1 maintenu — documents d'élèves pour ADMINISTRATION** : `GET /documents/:id/download` donne un accès direct à tout document lié à un élève du même établissement au rôle `ADMINISTRATION` après la permission générale `documents.read`, sans vérifier la relation avec l'élève ni une permission par catégorie. Cela confirme le constat P1 déjà décrit; aucune correction n'est appliquée tant que la politique métier sur les documents scolaires, médicaux et disciplinaires n'est pas décidée.
- **Amélioration de couverture de test** : le test inter-tenant de factures existant utilisait l'identifiant utilisateur comme `studentId`, au lieu de l'identifiant réel du dossier élève. Un test supplémentaire utilise désormais le véritable `studentAId` et attend un refus `403` pour un élève d'un autre établissement. Commit de test : `8e4134f9728ad70c338ae57b094ed6e6c327c525`. Résultat CI de ce nouveau commit à confirmer.
- **Limite** : ces observations proviennent du code de la branche et des tests présents. Elles ne prouvent pas à elles seules que toutes les routes des dix espaces, les données de production ou les règles d'infrastructure sont sûres.


### Cinquième revue ciblée — responsabilité financière des parents

- **Vulnérabilité confirmée dans le code** : le modèle `student_guardians` comporte un booléen `isFinancial` distinct du lien parent-enfant général. Les routes de consultation des factures, paiements et reçus utilisaient toutefois `getGuardianChildrenIds`, qui retourne tous les enfants liés sans vérifier `isFinancial`. Un parent lié mais non responsable financièrement pouvait donc obtenir des données financières de l'élève. Le helper `requireFinanceAccess` avait la même faiblesse pour les demandes ciblant un élève.
- **Correction sur la branche dédiée** : ajout de `getGuardianFinancialChildrenIds`, qui conserve les contrôles `organizationId` et `guardianId` et filtre explicitement `isFinancial = true`. Le contrôle `requireFinanceAccess` pour les parents utilise désormais cette liste. Les routes `GET /finance/invoices`, `GET /finance/payments` et `GET /finance/receipts` limitent désormais les parents aux liens financiers. La route `GET /finance/receipts/:receiptNumber`, qui utilisait encore le contrôle général parent-enfant, a également été corrigée pour appeler `requireFinanceAccess`. Les autres espaces continuent d'utiliser les liens parent-enfant généraux, sans modifier la visibilité familiale ou scolaire.
- **Tests de non-régression ajoutés** : le scénario IDOR établit deux liens pour le même parent : un lien financier et un lien familial non financier. Le parent conserve l'accès scolaire au deuxième enfant, mais le helper financier doit lui refuser l'accès aux factures. Un test d'intégration vérifie également qu'un élève d'un autre établissement ne peut pas cibler le véritable ID de dossier d'élève dans l'API des factures.
- **Commits** : `dd574cc` (helper d'autorisation), `e1812f0` (routes financières), `7acf1a8` (tests). Le correctif du helper a été complété par la restauration explicite du droit familial général dans `requireStudentAccess`, puis par le contrôle financier sur le détail d'une quittance. Commits complémentaires : `965259b` et `bcc8281`. Les exécutions CI du SHA courant doivent terminer avant de déclarer la correction validée.
- **Priorité** : P1 — confidentialité des données financières d'élèves et respect de la responsabilité financière définie par l'établissement.


### Sixième revue ciblée — RH, rendez-vous, notifications et opérations scolaires

- **Paie RH** : les listes et mutations sont limitées par `organizationId`; la création vérifie que l'employé appartient à l'établissement et qu'il est actif. L'approbation impose un maker-checker (le créateur ne peut pas approuver sa propre fiche), et le paiement n'est possible qu'après approbation. Le endpoint des bulletins personnels filtre sur `hrEmployees.userId = session.userId`, sur le même établissement et sur les statuts APPROVED/PAID, avec réponses no-store. Aucun IDOR confirmé dans les handlers examinés.
- **Dossiers RH/personnel** : les consultations, documents, permissions, historique, comptes liés et téléchargements sont limités par l'établissement; le téléchargement joint le document au dossier personnel du même établissement et journalise l'accès. Ces routes sont actuellement réservées au rôle DIRECTION; l'accès RH via les routes opérationnelles séparées est contrôlé par `hr.records.*` et `hr.payroll.*`.
- **Santé et discipline** : les routes examinées imposent l'établissement dans les lectures et mutations, vérifient l'existence de l'élève/dossier dans le même établissement, et les réponses sensibles utilisent `private, no-store`. Les consultations médicales détaillées et historiques sont journalisées. Les routes de discipline vérifient également les liens élèves et utilisateurs sur le même établissement.
- **Rendez-vous** : les parents ne peuvent demander un rendez-vous que pour un enfant lié; les élèves uniquement pour eux-mêmes. Les rendez-vous et événements sont limités au demandeur, au personnel concerné, ou à Direction/Administration, avec contrôle d'établissement. Les réponses de consultation sont no-store.
- **Notifications** : boîte personnelle, compteurs, préférences et marquage comme lu filtrent simultanément sur l'établissement et l'utilisateur connecté. Les envois Direction sélectionnent les destinataires actifs dans l'établissement et respectent les préférences.
- **Achats et inventaire** : les handlers examinés filtrent les demandes, lignes, fournisseurs, articles, approbations et réceptions par établissement; les décisions et réceptions verrouillent les demandes et vérifient leur état. Aucun IDOR confirmé sur les extraits contrôlés; une revue exhaustive de chaque route d'achat et de chaque transition reste nécessaire.
- **Limite de portée** : cette revue est une inspection ciblée du code, pas une preuve d'exécution de chaque route. Elle ne remplace pas les tests d'intégration multi-tenant ni un test d'intrusion complet.


### CI — correction des tests après renforcement CSRF

- L'exécution CI du commit `9026441` a passé les contrôles de scripts, sauvegarde/restauration simulées, dépendances, migrations, licences et TypeScript, mais a échoué pendant les tests automatisés : 30 tests échouaient sur 391, dans 7 fichiers. Les réponses observées étaient des refus CSRF `403` car plusieurs requêtes de test mutantes ne fournissaient ni jeton CSRF ni en-tête Origin; les assertions attendaient ensuite des statuts métier.
- Le middleware CSRF n'a pas été assoupli. Les tests d'intégration et de sécurité concernés ont été mis à jour pour simuler une requête same-origin en ajoutant `Origin: http://127.0.0.1` aux opérations POST/PUT/PATCH/DELETE. Les tests spécifiques qui vérifient le refus CSRF restent distincts.
- Commit de correction des fixtures/tests : `3c7bf07`. Le dernier ajustement documentaire de `authorization.ts` est `2abb151`. L'exécution CI sur la tête actuelle doit encore terminer; aucun résultat vert n'est revendiqué à ce stade.
- Le build Cloudflare Pages de la branche sécurité pour le commit `9026441` a réussi et a produit un aperçu de branche. Il s'agit d'un aperçu de branche, pas d'un déploiement de production.
## Hors périmètre automatique

Aucun accès direct aux comptes fournisseurs, aucune rotation de secrets, aucun changement de production, aucune réécriture de l'historique Git, aucun force-push et aucun déploiement ne sont effectués sans autorisation explicite et procédure de sauvegarde/validation.

## Journal des travaux

### Démarrage
- Création de la branche dédiée `security/lot-10-ultimate` depuis le SHA `569ca1b`.
- Vérification du workflow CI du SHA de base : réussite complète, y compris TypeScript, tests automatisés, build frontend et conteneur de production. Cette réussite n'est pas une certification de sécurité.
- Revue des documents de sécurité existants : à cette date, le guide signalait une rotation non confirmée. Mise à jour le 2026-12-19 : l'opérateur confirme que les identifiants exposés ont déjà été révoqués; cette opération n'est plus une tâche en attente.
- Métadonnées GitHub de la branche dédiée : protection désactivée. À corriger dans les paramètres du dépôt avec des contrôles obligatoires avant fusion.

### Première revue ciblée du code — points à vérifier avant correction

- **Proxy de confiance figé à un saut (`server.ts`)** : Express utilise `app.set('trust proxy', 1)`. Ce réglage n'est sûr que si le nombre et l'ordre des proxies sont exactement ceux attendus. La topologie Cloudflare → Railway et les en-têtes effectivement transmis doivent être vérifiés avant de modifier ce réglage. Risque potentiel : attribution incorrecte de l'adresse IP et contournement de limites par IP si la chaîne de confiance est mal configurée. Aucun contournement n'est déclaré confirmé à ce stade.
- **CSP permissive (`server.ts`)** : `script-src` autorise `unsafe-inline`; plusieurs directives acceptent largement `https:`; `frame-ancestors` autorise des domaines Google et `run.app`. Il faut inventorier les besoins réels (Firebase, vidéos, ressources) et durcir sans casser l'application. Ce constat est une dette de durcissement, pas une preuve d'exploitation XSS.
- **Exceptions CSRF (`src/server/auth.ts`)** : plusieurs familles de chemins sont exemptées via `req.path.includes(...)`. Il faut inventorier chaque route réellement montée sous ces préfixes et prouver qu'elle est non mutative, protégée par un secret/token indépendant ou exclusivement Bearer. Les exemptions par sous-chaîne sont plus larges que des correspondances exactes de routes.
- **Cohérence de session WebSocket (`server.ts`)** : le handshake valide le jeton signé et retrouve une session par son hash, mais ne compare pas explicitement tous les champs du payload signé (`id`, `scope`, `organizationId`, `platformIdentityId`) à la ligne DB comme le fait `requireAuth`. L'impact dépend de l'intégrité des lignes de session; aligner les invariants HTTP et WebSocket et ajouter des tests de falsification/incohérence.
- **Validation des variables d'environnement (`src/server/env.ts`)** : le port est converti par `parseInt` sans contrôle explicite de NaN/plage; plusieurs valeurs de configuration sont lues ailleurs directement depuis `process.env`. Auditer l'utilisation effective de la configuration centralisée et les valeurs invalides. Pas de vulnérabilité d'accès démontrée.
- **Rate limiting Redis** : le code est conçu pour échouer sans fallback mémoire en production, ce qui est positif. Il faut cependant tester le comportement effectif d'`express-rate-limit` lorsque le store Redis lève une erreur et confirmer que la requête est refusée (fail-closed) sur toutes les instances.

Ces points restent **à confirmer par tests et par vérification de la configuration réelle**. Aucun de ces constats potentiels n'est étiqueté comme vulnérabilité exploitée.

### Deuxième revue ciblée — documents privés et preuves CI

- **Documents liés aux élèves — autorisation administrative trop large à arbitrer** : la route `GET /documents/:id/download` exige `documents.read`. Pour le rôle `ADMINISTRATION`, ce middleware vérifie une permission active sur le dossier du personnel, puis le handler accorde l'accès sans vérifier le lien parent-enfant, l'affectation ou une permission par catégorie de document. Un membre de l'administration possédant `documents.read` peut donc télécharger tous les documents rattachés à des élèves de son établissement. L'isolation entre établissements reste vérifiée par `organizationId`, mais la séparation interne des documents ordinaires et des documents hautement sensibles n'est pas démontrée. **Décision requise** : déterminer si `documents.read` autorise réellement tous les dossiers d'élèves, ou s'il faut des permissions distinctes (par exemple documents scolaires, médicaux et disciplinaires) et une journalisation renforcée. Ce point est classé **P1 à arbitrer**, pas comme exploitation confirmée.
- **Contrôle de session WebSocket** : la fonction `isWebSocketSessionConsistent` compare désormais identité, portée, établissement, identité plateforme, révocation et expiration. Les tests dédiés couvrent les incohérences principales (8 cas).
- **Preuve CI sur le dernier commit examiné** : le commit `b1e9e1c690956007d1962d81f4a08e226b5401b9` a terminé avec succès les workflows `School Haiti CI` et `Historical secret scan (read-only)`. Cela valide les contrôles automatisés exécutés par ces workflows uniquement; cela ne prouve ni la révocation des secrets historiques ni la sécurité de la production.
- **État des secrets historiques (mise à jour 2026-12-19)** : l'opérateur confirme que les identifiants exposés listés dans `CREDENTIAL_ROTATION_REQUIRED.md` ont déjà été révoqués. Aucune nouvelle révocation n'est requise dans ce lot. Le scan historique réussi reste une preuve de scan du dépôt, distincte de cette confirmation opérateur.



### Troisième revue ciblée — CSRF des demandes d'établissement

- **Vulnérabilité confirmée dans l'ancienne règle d'exemption** : le contrôle CSRF utilisait `req.path.includes('/school-requests')`. Cette sous-chaîne correspondait aussi aux routes authentifiées `/platform-admin/school-requests/:id/status`, `/reject` et `/approve`. Ces opérations de gestion étaient donc exclues du contrôle CSRF malgré l'authentification par cookie. Les gardes de permission plateforme et de réauthentification restaient présentes, mais ne remplacent pas une protection CSRF.
- **Correction appliquée sur la branche dédiée** : remplacement des exemptions par une fonction de correspondance exacte. Seuls `POST /school-requests` et les deux routes de soumission bootstrap avec jeton dans le chemin restent exemptés. Les routes de connexion et mutations de compte ne sont plus exemptées et doivent fournir un jeton CSRF valide ou une origine strictement identique.
- **Tests de non-régression ajoutés** : chemins de gestion plateforme, routes ressemblantes, chemins bootstrap et mutations d'authentification.
- **État de validation** : correction et tests poussés; exécution CI du commit de test en attente au moment de cette revue. Aucun déploiement ni changement de production.
- **Risque résiduel à examiner** : les soumissions publiques de demandes d'établissement restent exemptées de CSRF; leur protection contre l'abus doit reposer sur les limites de débit, les validations et les contrôles anti-automatisation. Les endpoints bootstrap reposent sur des jetons de capacité à usage contrôlé; leur expiration, usage unique et révocation doivent être vérifiés séparément.
