# SCHOOL HAÏTI — Audit du dépôt au 11 décembre 2026

**Dépôt :** `guivenghtpromoh-wq/School-ha-ti-`  
**Branche auditée :** `main`  
**Branche documentaire :** `docs/school-haiti-functional-spec-audit-2026-12-11`  
**Date :** 11 décembre 2026  
**Nature :** audit statique ciblé, complétant les audits déjà présents dans `docs/audit/`.

> Aucun code applicatif n'a été modifié pour cet audit. Les conclusions ci-dessous sont limitées aux fichiers et documents effectivement inspectés. Les tests, la base de données distante et les environnements de déploiement n'ont pas été exécutés ou interrogés pendant cette passe. Une présence de table, de route ou de composant ne prouve pas qu'un parcours métier fonctionne de bout en bout.

## 1. Résumé exécutif

Le dépôt contient déjà une base applicative substantielle. Il ne faut pas reconstruire School Haïti depuis zéro. Le schéma Drizzle comporte déjà de nombreux domaines qui correspondent à la cible fonctionnelle : organisation multi-campus, comptes, élèves, parents, enseignants, emploi du temps, présences, notes, bulletins, cours, devoirs, quiz, messagerie, appels, réseau social, finances, RH, bibliothèque, transport, cantine, inventaire, maintenance, santé, discipline, documents, notifications, audit et administration plateforme.

Le défaut UX signalé par l'utilisateur est confirmé : dans `src/components/dashboard/DashboardLayout.tsx`, le bloc `OVERVIEW` est partagé entre les rôles scolaires et présente la même structure de bienvenue, statistiques et actions rapides. Les menus latéraux varient, mais cela ne suffit pas à fournir des espaces réellement distincts.

Le code comporte également une console super administrateur distincte. Contrairement à une interprétation basée uniquement sur le menu de `DashboardLayout`, `src/App.tsx` redirige les sessions de portée PLATFORM vers `/platform-admin/dashboard` et monte `PlatformAdminLayout`. Le super administrateur n'est donc pas simplement un élève dans le routeur principal ; la console dédiée reste toutefois limitée dans l'interface inspectée.

## 2. Méthode et fichiers inspectés

Fichiers lus directement sur `main` :
- `package.json`
- `src/App.tsx`
- `src/components/dashboard/DashboardLayout.tsx`
- `src/components/platform/PlatformAdminLayout.tsx`
- `src/context/AuthContext.tsx`
- `src/context/LanguageContext.tsx`
- `src/db/schema.ts`
- `src/db/index.ts`
- `src/db/migrate.ts`
- `src/server/env.ts`
- `src/server/storage.ts`
- `server.ts`
- `api/index.ts`
- `docs/audit/REPOSITORY_AUDIT.md`
- `docs/audit/AUDIT_PRELIMINARY.md`
- `docs/audit/API_AUTHORIZATION_MATRIX.md`

Les documents d'audit antérieurs ont été considérés comme des éléments de contexte datés, pas comme une preuve que leurs tests ont été rejoués le 11 décembre.

## 3. Pile technique observée

Les scripts et dépendances de `package.json` indiquent :
- React 19, React DOM, TypeScript ;
- Vite 8 et Tailwind CSS 4 ;
- React Router 7 ;
- Node.js avec Express 4 et `tsx` ;
- PostgreSQL, Drizzle ORM et PGlite pour les environnements locaux/tests ;
- Redis/Upstash et ioredis ;
- stockage compatible S3 via AWS SDK ;
- WebSocket et outils WebRTC ;
- Vitest et Supertest.

Scripts observés :
- `dev: tsx server.ts`
- `build: vite build`
- `preview: vite preview`
- `test: vitest run --no-file-parallelism`
- `typecheck: tsc --noEmit`
- `db:generate: drizzle-kit generate ...`

Aucun script `lint` n'apparaît dans le `package.json` lu. Le constat d'un ancien audit mentionnant une commande lint factice doit donc être considéré comme historique/non confirmé dans l'état courant.

## 4. Architecture des espaces — constats

### 4.1 Authentification et routeur

`src/context/AuthContext.tsx` déclare les rôles :
- `DIRECTION`
- `PROFESSEUR`
- `ELEVE`
- `PARENT`
- `PLATFORM_SUPERADMIN`

Le modèle utilisateur contient aussi `scope` PLATFORM/TENANT et des identifiants d'organisation/identité plateforme.

`src/App.tsx` :
- monte `PlatformAdminLayout` sous `/platform-admin/*` si l'utilisateur a la portée PLATFORM et une identité plateforme ;
- redirige les utilisateurs de portée PLATFORM vers `/platform-admin/dashboard` ;
- utilise `DashboardLayout` pour les utilisateurs d'établissement.

**Constat :** la séparation de route du super administrateur existe déjà. Les espaces Secrétariat, Comptabilité et RH ne sont pas des rôles de premier niveau dans l'union TypeScript actuelle. Leur ajout doit être conçu avec des permissions/fonctions granulaires, et non en ajoutant aveuglément des rôles sans analyser les middlewares et la base.

### 4.2 Navigation scolaire

`DashboardLayout.tsx` possède des menus distincts pour DIRECTION, PROFESSEUR et PARENT. Le cas par défaut fournit le menu élève. Les modules chargés incluent notamment personnel, classes/matières, responsables, audit, présences, notes, emploi du temps, bulletins, cours, finances, messagerie, réseau social et opérations scolaires.

**Constat P1 UX :** le contenu de `OVERVIEW` est partagé. Les mêmes cartes statistiques et les mêmes actions rapides sont affichées quel que soit le rôle. Les données statistiques sont chargées uniquement pour DIRECTION, tandis que le gabarit commun est utilisé pour tous. Il faut créer des tableaux de bord par rôle et des états sans données cohérents, sans inventer de chiffres.

### 4.3 Console super administrateur

`PlatformAdminLayout.tsx` montre des onglets pour établissements, demandes, sécurité/clés et audit. Il charge les données via des routes `/platform/*`, prévoit la réauthentification avant certaines actions et permet le provisionnement d'une école.

**À approfondir :** couverture réelle des comptes, permissions, assistance, abonnements, état des services, sauvegardes et restauration ; vérifier les endpoints, droits et parcours complets avant d'étendre l'interface.

## 5. Langues

`LanguageContext.tsx` définit les codes `fr` et `ht`, avec le français comme langue initiale. Les traductions sont un dictionnaire de clés statiques.

**Constat :** la base bilingue existe. La couverture intégrale n'est pas démontrée. Certains composants contiennent encore des libellés français écrits directement dans le JSX ; chaque espace et chaque état doit être audité pour repérer les chaînes non traduites, clés manquantes et incohérences terminologiques en créole haïtien.

## 6. Inventaire du schéma détecté

Le fichier `src/db/schema.ts` contient notamment les tables suivantes (liste issue des déclarations Drizzle repérées) :

| Domaine | Tables/entités détectées |
|---|---|
| Organisation | organizations, campuses, academicYears, terms |
| Identité | users, sessions, passwordResets, activationCodes, platformIdentities, platformPermissions |
| Scolarité | classes, subjects, teachers, teacherAssignments, students, guardians, studentGuardians |
| Pédagogie | timetables, attendanceSessions, attendanceRecords, assessments, grades, gradeHistory, reportCards, admissions, assignments, assignmentSubmissions, courses, lessons, quizzes, quizQuestions, quizAttempts |
| Communication | posts, comments, reactions, follows, socialReports, groups, groupMembers, conversations, conversationMembers, messages, calls, callParticipants, notifications |
| Finances | invoices, cashRegisters, cashSessions, payments, receipts, accounts, journalEntries, journalLines |
| RH | hrEmployees, hrContracts, hrLeaves, hrPayroll, personnel, personnelFunctions, personnelDepartments, personnelPermissions, personnelDocuments, personnelHistory |
| Services | libraryBooks, libraryLoans, transportVehicles, transportRoutes, transportAssignments, canteenMenus, canteenSubscriptions, inventoryItems, inventoryTransactions, maintenanceTickets |
| Données sensibles et contrôle | healthRecords, disciplineIncidents, documents, auditLogs, documentSequences, idempotencyKeys |
| Plateforme | schoolRequests, bootstrapState, platformSystemSettings, demoDataRegistry |

**Limite :** cette liste prouve uniquement que des déclarations de tables existent dans le schéma. Elle ne prouve ni l'existence de toutes les migrations sur les bases déployées, ni l'existence d'un écran complet, ni le bon fonctionnement des opérations.

### Modules spécialisés

Le schéma comprend déjà des entités de bibliothèque, transport, cantine, santé, inventaire et maintenance. L'internat et la gestion structurée de chambres/lits/résidents ne sont pas identifiés dans la liste des tables lue. Les cours, leçons, appels, quiz, conversations et appels vidéo ont des entités repérées, mais le parcours complet de classes virtuelles doit être vérifié.

## 7. Base de données et migrations

`src/db/index.ts` :
- utilise PostgreSQL lorsque `DATABASE_URL` est configurée ;
- utilise PGlite hors production lorsque l'URL n'est pas présente ;
- refuse de démarrer en production sans `DATABASE_URL` ;
- inspecte la présence d'un schéma existant ;
- bloque l'application de la baseline initiale si un schéma existe sans version de baseline reconnue.

`src/db/migrate.ts` applique séquentiellement les fichiers SQL non encore enregistrés dans `schema_migrations`.

Les audits existants signalent des migrations historiques essentiellement vides et une migration baseline `0012_initial_schema.sql`. Cela doit être revalidé avec les fichiers actuels et, surtout, avec le schéma réel de chaque environnement.

**Risque P0/P1 :** aucune migration ne doit être lancée sur une base existante avant inventaire du schéma, sauvegarde vérifiée et restauration testée. Ne jamais supposer que la base de test ou de production est vide.

## 8. Sécurité et données sensibles

Contrôles positifs repérés dans le code ou la documentation :
- authentification serveur et sessions ;
- validation centralisée de l'environnement ;
- limitation de débit générale et spécifique aux routes d'authentification dans le serveur Express ;
- CSRF et Helmet ;
- stockage privé et URLs signées courtes pour les documents ;
- contrôle de portée PLATFORM/TENANT et middlewares de rôle ;
- MFA/TOTP et réauthentification pour certaines opérations ;
- journaux d'audit et tests dédiés à plusieurs scénarios de sécurité.

Les protections doivent néanmoins être vérifiées route par route. La matrice existante `docs/audit/API_AUTHORIZATION_MATRIX.md` documente un inventaire statique de 166 déclarations de routes au 7 décembre 2026 et des risques à examiner.

Points à traiter avant ouverture générale :
- tests négatifs d'isolation inter-établissements pour toutes les routes, exports, recherches, téléchargements, WebSocket et tâches asynchrones ;
- permissions RH séparant données administratives, salaire et identifiants sensibles ;
- permissions médicales et disciplinaires plus fines que le seul rôle Direction ;
- validation du rattachement organisationnel des documents du personnel ;
- vérification de la date de naissance obligatoire ou explicitement inconnue ; ne jamais utiliser une date arbitraire ;
- audit des suppressions d'élèves et de leurs effets sur notes, présences, factures et historiques ;
- limitation des informations personnelles accessibles aux comptes plateforme ;
- politique de conservation des données de mineurs, santé et communications.

Ne pas inclure de secrets dans le cahier ou les commits. Les documents existants signalent que des identifiants ont été exposés dans le passé ; la rotation auprès des fournisseurs doit être confirmée indépendamment du nettoyage du dépôt.

## 9. Serveur principal et handler API

Les fichiers `server.ts` et `api/index.ts` ont été inspectés. Le serveur principal utilise `process.env.PORT` avec validation de plage. Le handler serverless configure une CSP de production, les limiteurs généraux et dédiés à l'authentification, et appelle la validation d'environnement en production.

Les constats antérieurs sur l'absence de CSP, de limites spécifiques et de validation d'environnement dans le handler ne reflètent donc pas les fichiers actuels inspectés.

**Point à approfondir :** le serveur persistant démarre le service WebSocket/signaling ; le handler HTTP serverless n'offre pas à lui seul la même architecture de connexion persistante. La stratégie temps réel doit être explicitement choisie et testée selon l'environnement de déploiement retenu.

## 10. Stockage de fichiers

`src/server/storage.ts` impose le stockage S3 en production et lève une erreur explicite si la configuration ou l'upload S3 échoue. Le repli local est réservé au développement/test dans le code inspecté.

À vérifier par tests :
- type MIME réel, taille, extension et contenu ;
- noms et clés non contrôlés par l'utilisateur ;
- association au bon établissement ;
- URL signée courte et contrôle avant émission ;
- suppression, rétention, sauvegarde et restauration ;
- absence de fichiers privés servis depuis le répertoire public.

## 11. Qualité et tests

Les scripts de tests et de typecheck existent dans `package.json`. Les audits antérieurs rapportent une CI réussie et 144 tests à une date antérieure. **Ces tests n'ont pas été relancés pendant la présente passe.**

À faire :
- exécuter `npm ci`, `npm run typecheck`, `npm test` et `npm run build` dans un environnement contrôlé ;
- vérifier les tests sur base vierge et copie représentative ;
- mesurer la couverture des parcours par rôle et module ;
- ajouter des tests d'acceptation Android ;
- ajouter un vrai lint si le projet souhaite cette étape (aucun script lint n'a été observé dans le package actuel) ;
- examiner les dépendances et les alertes de sécurité.

## 12. Écarts entre la cible et l'existant

| Domaine cible | État du dépôt selon inspection statique | Action d'audit |
|---|---|---|
| Direction | Menu et modules scolaires présents ; aperçu commun | Vérifier parcours et créer tableau de bord spécifique |
| Professeur | Menu et modules pédagogiques présents | Vérifier affectations, devoirs, corrections, restrictions |
| Élève | Menu par défaut et modules communs présents | Vérifier profil, soumissions et données personnelles |
| Parent | Menu dédié et lien parent-enfant dans le schéma | Tester les liens et les vues de chaque enfant |
| Secrétariat | Admissions, documents et dossiers repérés | Vérifier interface et permissions dédiées |
| Comptabilité | Factures, caisse, paiements, reçus, écritures repérés | Vérifier règles, transactions et rapprochements |
| RH | Tables et composants de personnel repérés | Vérifier séparation des données sensibles |
| Services | Bibliothèque, inventaire, maintenance repérés | Tester les workflows réels |
| Super administrateur | Route et console distinctes existantes | Auditer toutes les fonctions et permissions plateforme |
| Portail public | À inventorier dans les routes/pages et états publics | Vérifier exposition et parcours sans session |
| Santé | Table et routes/opérations signalées | Renforcer moindre privilège et journalisation des lectures |
| Transport | Tables et références présentes | Vérifier écrans, itinéraires et parcours complets |
| Internat | Tables dédiées non repérées dans l'inventaire extrait | Concevoir après confirmation du besoin métier |
| Restauration | Tables menus et abonnements détectées | Vérifier stocks, repas, restrictions et encaissements |
| Bibliothèque | Livres et prêts détectés | Vérifier circulation et inventaire |
| Cours vidéo | Cours/leçons/appels détectés | Tester la classe virtuelle complète, pas seulement l'appel |
| Messagerie/réseau | Conversations, messages, appels, publications détectés | Tester modération, mineurs, pièces jointes et notifications |
| Français/créole | Contexte fr/ht existant | Audit de couverture et cohérence complète |

## 13. Registre des risques

| ID | Priorité | Constat / risque | Action requise |
|---|---|---|---|
| AUD-01 | P0 | Isolation multi-tenant pas démontrée pour chaque route et traitement | Tests négatifs systématiques par organisation |
| AUD-02 | P0 | Secrets signalés comme exposés dans les audits historiques | Confirmer révocation/rotation auprès des fournisseurs |
| AUD-03 | P0 | Données de santé, mineurs, RH et finances sensibles | Permissions fines, audit de lecture, rétention |
| AUD-04 | P1 | Tableau de bord identique dans OVERVIEW | Tableaux de bord dédiés par profil |
| AUD-05 | P1 | Rôles métier du personnel non présents dans l'union User.role | Modèle permission/fonction et middleware cohérent |
| AUD-06 | P1 | Migrations historiques et baseline à réconcilier avec les bases déployées | Diff de schéma, backup, restauration, test |
| AUD-07 | P1 | Internat non identifié dans le schéma extrait | Concevoir données et workflow après validation |
| AUD-08 | P1 | Couverture bilingue non démontrée | Inventaire des chaînes, clés manquantes, recette HT/FR |
| AUD-09 | P1 | Parité temps réel entre serveur persistant et serverless | Architecture cible et tests de reconnexion |
| AUD-10 | P1 | Classes virtuelles non validées de bout en bout | Tests de session, présence, modération et réseau faible |
| AUD-11 | P2 | Aucun script lint observé | Décider/configurer un analyseur réel |
| AUD-12 | P2 | Parcours Android non exécutés pendant cette passe | Recette sur appareil et réseau mobile |

## 14. Plan d'audit approfondi avant développement

### Lot A — inventaire de code
- lister toutes les routes et middlewares ;
- relier chaque route à son module, table, permission et composant ;
- lister tous les composants, pages, menus et chemins de navigation ;
- détecter les fonctions non appelées, doublons et placeholders ;
- repérer les données fictives et valeurs de repli.

### Lot B — autorisations et données
- vérifier tenant et ownership pour chaque route ;
- tester les rôles et permissions négatives ;
- examiner fichiers, exports, recherches et notifications ;
- analyser les tables, clés étrangères, contraintes, index et types ;
- comparer schéma de code et schéma réel sans mutation.

### Lot C — parcours utilisateur
- tester chaque espace avec un compte autorisé ;
- tester les scénarios refusés ;
- vérifier formulaires, états vides et erreurs ;
- tester les relations parent/enfant et enseignant/classe ;
- contrôler Android, tablette et ordinateur.

### Lot D — infrastructure et qualité
- vérifier les variables d'environnement sans exposer leurs valeurs ;
- vérifier health checks, logs et erreurs ;
- tester build, typecheck, tests et migrations isolées ;
- vérifier sauvegarde et restauration ;
- tester WebSocket/WebRTC et stockage privé.

## 15. Conditions de sortie de l'audit

L'audit approfondi sera clos lorsque :
1. l'inventaire des routes, tables, composants et permissions sera complet ;
2. chaque risque P0 aura une preuve de correction ou une mesure de blocage ;
3. les tests d'isolation inter-tenant et de confidentialité passeront ;
4. les migrations seront comparées à la base réelle et testées sans perte ;
5. les parcours de chaque espace auront des scénarios positifs et négatifs ;
6. les deux langues seront vérifiées ;
7. le build, le typecheck et les tests seront réellement exécutés ;
8. les tests Android et la restauration seront documentés.

## 16. Règles de changement après audit

- Aucun changement de code métier avant revue et validation du plan.
- Les documents de spécification peuvent évoluer sur une branche dédiée.
- Toute implémentation doit être faite dans une branche isolée, avec commits explicites et tests.
- Ne jamais modifier la branche de production ni déclencher de déploiement de production pendant la phase d'audit.
- Ne pas supprimer ou remplacer une fonctionnalité sans analyse d'impact et validation.
- Aucune migration de production sans sauvegarde vérifiée et procédure de restauration.
- Ne pas déclarer une fonctionnalité terminée sans preuve d'un parcours complet.

## 17. Limites de cet audit

- Audit statique ciblé ; pas une revue ligne par ligne de tout le dépôt.
- Aucun accès à la base distante ni comparaison du schéma de production.
- Aucun test automatisé exécuté le 11 décembre dans cette passe.
- Aucun essai manuel Android effectué pendant cette passe.
- Aucun statut actuel de déploiement vérifié.
- Les audits précédents sont datés et certains constats ont évolué dans le code.

**Conclusion :** le projet possède déjà beaucoup de fondations utiles. La priorité est de consolider l'isolation, les permissions, les migrations et les parcours réels, puis de compléter les espaces et modules sans dupliquer ni perdre les fonctionnalités existantes.
