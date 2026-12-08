# SCHOOL HAÏTI — Audit du dépôt

**Date :** 7 décembre 2026  
**Dépôt :** guivenghtpromoh-wq/School-ha-ti-  
**Branche de référence :** main  
**Commit de référence :** 01f528d989d665c3429987006b14a6e7e42cd032

> Audit technique préliminaire fondé sur l’inspection du dépôt, de sa documentation, de fichiers représentatifs, de la configuration CI et des statuts de déploiement observés. Ce document n’est ni une certification de sécurité ni une validation exhaustive de chaque parcours utilisateur. La présence d’une route, d’un composant ou d’une table ne prouve pas que la fonctionnalité est complète et correcte en production.

## 1. Résumé exécutif

SCHOOL HAÏTI possède une base technique et fonctionnelle étendue. Il n’est pas justifié de recommencer le projet depuis zéro sur la seule base de cet audit. La priorité est de préserver les fonctionnalités et les données existantes, puis de vérifier leur intégrité, leur sécurité et leur fonctionnement réel.

La pile observée comprend React 19, TypeScript, Vite, React Router, Tailwind CSS 4, Node.js, Express 4, PostgreSQL, Drizzle ORM, Redis/Upstash, un stockage compatible S3, WebSocket/WebRTC, ainsi que des mécanismes d’authentification et de MFA.

La CI GitHub observée sur le commit de référence a terminé avec succès pour l’installation, la génération de migration de test, le contrôle TypeScript, les tests automatisés et le build frontend. Le statut Vercel était en échec avec le message « upgradeToPro=build-rate-limit ». Cela indique un blocage de limite de construction côté Vercel ; cela ne démontre pas une erreur de compilation de l’application.

**Conclusion :** le dépôt présente une fondation ambitieuse, mais les preuves disponibles ne permettent pas encore de déclarer l’application prête pour la production. Les priorités sont l’équivalence des protections entre serveur principal et handler Vercel, l’isolation stricte des établissements, la protection des données sensibles, la fiabilité des migrations et la validation des parcours réels sur mobile.

## 2. Périmètre et niveaux de preuve

L’inspection a porté sur la structure du dépôt, la documentation, les dépendances, des éléments représentatifs du serveur et du handler serverless, l’interface, le schéma de données, les mécanismes d’authentification, ainsi que les workflows CI et le statut Vercel.

Les niveaux de preuve utilisés :
- **Vérifié dans le code/configuration :** élément observé directement dans les fichiers inspectés.
- **Présence détectée, fonctionnement non démontré :** route, composant ou modèle repéré, mais parcours complet non exécuté.
- **Risque à examiner :** zone nécessitant une vérification complémentaire.
- **Non vérifié :** preuve insuffisante pendant cet audit.

Cet audit ne remplace pas une revue complète de toutes les routes, des tests d’intégration sur une base représentative, des essais sur appareils physiques ni des tests de sécurité autorisés.

## 3. Architecture technique observée

| Couche | Technologies observées | Vérifications restantes |
|---|---|---|
| Interface | React 19, TypeScript, Vite, React Router | Navigation, erreurs, responsive, accessibilité. |
| Style | Tailwind CSS 4 | Cohérence des composants et contraste. |
| API | Node.js, Express 4 | Validation, autorisations, erreurs. |
| Données | PostgreSQL, Drizzle ORM | Contraintes, relations, migrations, transactions. |
| Cache/services | Redis / Upstash | Expiration, isolation des clés, indisponibilité. |
| Fichiers | Stockage compatible S3 | Autorisations, URLs signées, types et tailles. |
| Temps réel | WebSocket / WebRTC | Compatibilité de déploiement et authentification. |
| Tests | Vitest, Supertest, PGlite | Couverture métier et accès interdits. |

## 4. Inventaire fonctionnel repéré

Les domaines ci-dessous sont représentés dans le code, les routes, les composants ou le schéma inspectés. Leur présence ne signifie pas que chaque parcours est achevé.

### 4.1 Gestion de l’établissement
- Établissements, années scolaires, périodes et trimestres ;
- classes, matières et affectations ;
- élèves, responsables légaux, enseignants.

### 4.2 Vie scolaire
- emplois du temps, présences et absences ;
- évaluations, notes, historiques et bulletins ;
- cours, leçons, devoirs et remises ;
- quiz et tentatives.

### 4.3 Communication
- publications, commentaires et réactions ;
- groupes, conversations et messages ;
- notifications, appels et communication temps réel.

### 4.4 Administration et finances
- factures, caisses et sessions de caisse ;
- paiements, reçus, comptes et écritures comptables ;
- ressources humaines, contrats, congés et paie.

### 4.5 Services complémentaires
- bibliothèque, transport et cantine ;
- inventaire et maintenance ;
- dossiers médicaux, discipline, incidents et annonces.

### 4.6 Administration de plateforme
Une zone distincte de type /platform-admin/ a été repérée. Elle doit rester séparée des espaces ordinaires des établissements et ne doit être accessible qu’aux personnes disposant d’une permission explicitement accordée.

### 4.7 Recette fonctionnelle obligatoire
Pour chaque module, tester :
1. accès autorisé et refusé ;
2. création, consultation, modification et suppression lorsque prévues ;
3. validation des champs et messages d’erreur ;
4. base vide et états sans données ;
5. données liées et historiques ;
6. cohérence interface/API/base ;
7. affichage Android et écran large ;
8. journalisation des opérations sensibles.

Ne jamais déclarer un module terminé uniquement parce qu’une route ou une table existe.

## 5. Authentification, sessions et autorisations

Des mécanismes ont été repérés : mots de passe bcrypt, sessions en base, expiration et révocation, activation de compte, réinitialisation de mot de passe, MFA/TOTP pour l’administration de plateforme, protection CSRF, limitation de débit, middleware de rôle et réauthentification pour certaines actions sensibles.

Ces éléments sont utiles, mais leur efficacité dépend de leur application uniforme à toutes les routes et à tous les modes de déploiement.

Contrôles à réaliser :
- chaque route privée exige une session valide côté serveur ;
- aucun rôle ou droit transmis par le navigateur n’est considéré comme une preuve ;
- révocation et expiration des sessions après déconnexion, suspension ou changement de mot de passe ;
- limites spécifiques sur connexion, récupération de compte et MFA ;
- messages de récupération qui ne révèlent pas l’existence d’un compte ;
- cookies Secure en HTTPS, HttpOnly, SameSite adapté et durée limitée ;
- protection contre CSRF, fixation de session et réutilisation de jetons ;
- aucun mot de passe, secret, code MFA ou jeton dans les logs.

## 6. Isolation entre établissements et risques IDOR

L’isolation multi-établissements est fondamentale. Un utilisateur d’un établissement ne doit jamais pouvoir consulter ou modifier les données d’un autre établissement en changeant un identifiant dans une URL, un formulaire ou une requête API.

Des vérifications de liens parent-enfant et d’affectations enseignant/classe ont été observées dans certains parcours. Cela ne prouve pas que toutes les routes respectent la même règle.

Vérifications prioritaires :
- déterminer l’établissement actif depuis la session et les droits côté serveur ;
- vérifier l’appartenance de chaque ressource avant lecture ou modification ;
- appliquer les contrôles aux listes, détails, exports, téléchargements, statistiques, recherches et actions en lot ;
- vérifier les relations indirectes : élève, parent, classe, enseignant, facture, paiement, document et message ;
- tester les identifiants appartenant à un autre établissement ;
- vérifier les tâches planifiées, WebSocket, notifications et traitements asynchrones ;
- ajouter des tests négatifs : utilisateur A ne peut pas lire, modifier, supprimer ou exporter les données de B.

**Priorité P0 :** une fuite inter-établissements peut exposer des informations personnelles, scolaires, financières ou médicales.

## 7. Données sensibles et vie privée

Le projet couvre des données d’élèves, responsables légaux, personnels, finances et dossiers médicaux. Elles exigent une protection renforcée.

À valider :
- collecte limitée aux informations nécessaires ;
- accès selon le rôle, l’établissement et la relation avec l’élève ;
- documents privés servis par URLs signées à durée courte ou mécanisme serveur équivalent ;
- absence de fichiers privés dans un espace public ;
- politique de conservation et suppression conforme aux obligations applicables ;
- traçabilité des consultations et modifications sensibles ;
- sécurisation des exports, téléchargements, communications et sauvegardes ;
- absence de données personnelles inutiles dans les logs et notifications.

Les obligations juridiques et durées de conservation doivent être confirmées avec une personne compétente, et non inventées dans le code.

## 8. Serveur principal et Vercel

Le serveur Express principal et le handler serverless api/index.ts doivent être traités comme deux environnements distincts jusqu’à preuve de leur équivalence.

Points observés dans le handler Vercel :
1. Helmet désactive explicitement Content Security Policy, alors que le serveur principal applique une CSP.
2. Le rate limiting global de /api est configuré à 1 000 requêtes par 15 minutes ; les limites spécifiques d’authentification du serveur principal ne sont pas explicitement reproduites dans ce handler.
3. L’appel explicite à validateEnvironment() n’a pas été repéré dans le handler.
4. Le serveur principal utilise WebSocket pour la communication et la signalisation des appels ; le handler Vercel inspecté ne monte pas de serveur WebSocket persistant.

Actions :
- centraliser les règles de sécurité et les appliquer à chaque point d’entrée ;
- définir une CSP compatible avec les besoins réels, sans désactiver la protection sans justification ;
- ajouter des limites dédiées à la connexion, récupération, MFA et opérations sensibles ;
- valider les variables d’environnement dans chaque environnement ;
- choisir une architecture temps réel compatible avec le déploiement ;
- documenter les fonctionnalités indisponibles dans un environnement ;
- ajouter des tests de parité entre serveur principal et handler serverless.

## 9. Secrets et variables d’environnement

La documentation d’audit préliminaire signale que des secrets ont déjà été exposés. Modifier un fichier exemple ou retirer une valeur du code ne révoque pas un secret déjà divulgué.

Actions obligatoires :
1. Identifier les secrets potentiellement exposés dans l’historique Git, les logs et les paramètres de déploiement.
2. Révoquer et renouveler les clés concernées auprès des fournisseurs.
3. Vérifier les permissions et la portée des nouveaux secrets.
4. Retirer les secrets des fichiers suivis et utiliser des variables d’environnement ou un gestionnaire de secrets.
5. Garder dans les fichiers exemples uniquement des valeurs fictives clairement inutilisables.
6. Ajouter une détection automatisée des secrets.
7. Vérifier que les erreurs et logs ne révèlent aucune valeur sensible.

Ne jamais inscrire de vraie clé, mot de passe ou jeton dans ce document.

## 10. Base de données et migrations

La documentation préliminaire signale que les anciennes migrations SQL 0001 à 0011 étaient essentiellement vides et que la migration 0012_initial_schema.sql a été créée pour une base vierge. Un garde-fou empêche l’application de cette migration initiale sur une base existante sans vérification.

Règles obligatoires :
- ne jamais appliquer une migration destructive directement en production ;
- ne jamais réinitialiser une base contenant des données réelles pour faire passer les tests ;
- réaliser et vérifier une sauvegarde avant toute migration ;
- tester sur une copie représentative et sur une base vierge ;
- vérifier contraintes, index, clés étrangères et valeurs nulles ;
- prévoir une restauration testée ;
- documenter les migrations manuelles et écarts de schéma ;
- préserver les données historiques lors des évolutions.

Avant toute intervention, établir l’état réel de la base. Ne jamais supposer qu’elle est vide.

## 11. Interface et expérience mobile

Le tableau de bord inspecté contient une valeur de repli codée en dur : 96 % pour le taux de présence lorsque la donnée API est absente. Cette valeur doit être supprimée. Une statistique scolaire ne peut pas être inventée pour remplir l’interface.

Règles :
- afficher une valeur calculée depuis une source fiable ;
- distinguer chargement, absence de données, erreur serveur et valeur égale à zéro ;
- ne pas remplacer silencieusement une erreur API par une statistique plausible ;
- ne pas créer de faux élèves, enseignants, notes, paiements, factures, messages ou établissements ;
- prévoir des états vides professionnels et explicites ;
- examiner les autres valeurs de repli telles que || 0, qui peuvent masquer une erreur ;
- vérifier formulaires, tableaux, menus, modales et navigation sur Android ;
- contrôler les zones tactiles, contrastes, focus clavier et libellés accessibles ;
- éviter les débordements horizontaux sur petit écran.

## 12. Qualité du code, tests et CI

Sur le commit de référence, le workflow GitHub Actions « verify » a terminé avec succès pour :
- installation des dépendances ;
- génération d’une migration pour une base de test vierge ;
- contrôle des types TypeScript ;
- tests automatisés ;
- build frontend.

La documentation qualité du dépôt mentionne 144 tests réussis sur 144. Ce chiffre est une information documentaire ; il ne prouve pas que tous les parcours métier ou contrôles d’autorisation sont testés.

Améliorations :
- la commande lint de package.json est signalée comme une commande fictive qui se limite à afficher un message ; la remplacer par un vrai linter configuré ou la retirer ;
- maintenir le contrôle TypeScript dans la CI ;
- ajouter des tests d’autorisation négatifs et d’isolation entre établissements ;
- tester paiements, reçus et écritures comptables ;
- tester les migrations depuis les versions réellement utilisées ;
- tester erreurs API, limites de débit et entrées invalides ;
- ajouter des tests de parcours utilisateur par rôle ;
- contrôler les dépendances vulnérables.

## 13. Statut de déploiement observé

Le statut Vercel associé au commit de référence était en échec avec le message « upgradeToPro=build-rate-limit ».

Interprétation : cela indique une limite de construction ou de plan côté Vercel. Cela ne prouve pas que le build de l’application est défectueux. Après résolution, relancer un déploiement et vérifier les logs de build, variables d’environnement, migrations et routes de production.

Ne pas annoncer que l’application est opérationnelle tant qu’une URL de production n’a pas été testée avec les parcours critiques.

## 14. Registre des priorités

| Priorité | Risque ou contrôle | Action attendue |
|---|---|---|
| P0 | Secrets potentiellement exposés | Révoquer/renouveler et contrôler l’historique. |
| P0 | Isolation inter-établissements non démontrée partout | Audit route par route et tests IDOR négatifs. |
| P0 | Données financières, médicales et scolaires sensibles | Vérifier autorisations, téléchargements, exports et logs. |
| P0 | Différences de sécurité Express/Vercel | Harmoniser CSP, rate limiting et validation d’environnement. |
| P1 | WebSocket absent du handler serverless | Choisir et documenter une architecture temps réel compatible. |
| P1 | Migrations historiques et migration initiale | Tester sur bases vierges et existantes sans perte de données. |
| P1 | Statistique de présence 96 % codée en dur | Remplacer par calcul réel et états explicites. |
| P1 | Valeurs de repli qui masquent des erreurs | Examiner compteurs et indicateurs du tableau de bord. |
| P1 | Commande lint fictive | Installer un vrai lint ou retirer la fausse commande. |
| P1 | Parcours métier non validés de bout en bout | Créer une matrice de recette par rôle et module. |
| P2 | Vérification mobile et accessibilité incomplète | Tests Android, responsive, contraste et clavier. |
| P2 | Exploitation et observabilité | Logs structurés, alertes, sauvegardes et restauration. |
| P3 | Documentation opérationnelle | Guides d’installation, déploiement et support. |

Les priorités P0 doivent être traitées avant une ouverture générale à des établissements réels.

## 15. Plan de correction recommandé

### Phase 1 — Sécuriser les fondations
- Révoquer les secrets exposés et vérifier leur remplacement.
- Examiner routes privées, rôles et isolation multi-établissements.
- Auditer fichiers, exports, dossiers médicaux et données financières.
- Harmoniser les protections Express/Vercel.

**Critère de sortie :** tests négatifs démontrant qu’un utilisateur ne peut accéder aux ressources d’un autre établissement ou d’un autre rôle.

### Phase 2 — Fiabiliser les données
- Auditer le schéma réel et les migrations.
- Vérifier sauvegardes et restauration.
- Tester les migrations sur des copies de données.
- Vérifier transactions et cohérence financière.
- Documenter les règles de conservation.

**Critère de sortie :** migrations reproductibles, restauration testée et aucune perte de données lors des mises à niveau testées.

### Phase 3 — Finaliser les modules métier
- Créer une matrice de tests par module et par rôle.
- Tester les parcours complets, pas seulement les endpoints.
- Corriger états vides, erreurs et chargements.
- Retirer statistiques et contenus fictifs.
- Vérifier notifications et communications temps réel.

**Critère de sortie :** chaque module déclaré disponible possède une recette documentée et des tests associés.

### Phase 4 — Qualité, mobile et production
- Configurer un vrai lint.
- Étendre la CI aux tests de sécurité et d’intégration.
- Tester sur téléphones Android et écrans larges.
- Vérifier performances, accessibilité et stabilité.
- Résoudre le blocage Vercel et réaliser une recette de production.

**Critère de sortie :** déploiement reproductible, CI verte, parcours critiques validés et procédure de support documentée.

## 16. Règles non négociables pour les futures modifications

1. Travailler sur le dépôt existant ; ne pas créer un projet de remplacement.
2. Comprendre le code et ses dépendances avant de modifier un module.
3. Préserver les fonctionnalités valides, données, routes et composants.
4. Ne supprimer aucun module ou fichier sans justification précise et validation explicite.
5. Ne jamais présenter de fausses données comme réelles.
6. Ne pas inventer des tarifs, règles financières, règles scolaires ou obligations légales.
7. Ne jamais faire confiance au rôle, à l’établissement ou aux permissions envoyés par le frontend.
8. Appliquer les autorisations côté serveur.
9. Ne jamais exposer de secret dans le code, les logs ou les commits.
10. Ne jamais exécuter une migration destructive sur une base réelle sans sauvegarde vérifiée et plan approuvé.
11. Ne pas remplacer un service réel par un faux service silencieux en cas d’erreur.
12. Maintenir TypeScript, tests et build.
13. Documenter chaque changement et expliquer son impact.
14. Ajouter ou adapter les tests correspondant à chaque correction.
15. Vérifier les changements sur Android et écran large.
16. Ne pas déclarer une fonctionnalité terminée sans preuve du parcours complet.

## 17. Prochaine étape technique

Produire une matrice exhaustive des routes API avec, pour chacune :
- méthode et chemin ;
- authentification exigée ;
- rôles autorisés ;
- établissement et propriétaire de la ressource ;
- validation des entrées ;
- contrôles d’accès aux objets liés ;
- données sensibles manipulées ;
- limitation de débit ;
- journalisation ;
- tests positifs et négatifs.

Cette matrice permettra de transformer les risques P0 en tâches précises, vérifiables et attribuables.

---

**État de cet audit :** préliminaire, basé sur les éléments inspectés au 7 décembre 2026. Les points non testés doivent rester « à vérifier ». Aucune conclusion de conformité, de sécurité totale ou de disponibilité en production n’est formulée.


## Audit détaillé des autorisations API

La matrice exhaustive des routes, les constats par handler et les scénarios de tests inter-établissements sont documentés dans [`API_AUTHORIZATION_MATRIX.md`](./API_AUTHORIZATION_MATRIX.md).

## 18. Mise à jour des constats après les correctifs du 8 décembre 2026

Cette section complète l'audit initial du 7 décembre. Elle ne transforme pas l'audit en certification de sécurité ou en validation de production.

### 18.1 Correctifs intégrés dans `main`

Les PR suivantes ont été fusionnées après contrôle CI :
- **PR #6 — journalisation des consultations sensibles :** consultations RH, médicales, disciplinaires et administratives journalisées sans enregistrer le contenu confidentiel dans les détails d'audit.
- **PR #7 — isolation des messages :** vérification de l'établissement, de l'identité de l'expéditeur, de la conversation et de l'appartenance avant insertion d'un message.
- **PR #15 — signalisation WebRTC :** identifiant de session partagé, offre/réponse SDP, validation des candidats ICE et vérification du participant attendu.
- **PR #17 — documents scolaires :** listes et réponses d'upload renvoient des URL de téléchargement protégées ; l'accès vérifie l'établissement et les droits avant de servir le fichier.
- **PR #19 — relations multi-tenant :** vérification de l'établissement des élèves, classes et matières reliés aux liens parent-enfant et affectations enseignant.
- **PR #21 — nettoyage des données de test :** suppression groupée protégée par réauthentification, en plus de la confirmation existante.
- **PR #23 — pièces jointes de messagerie :** vérification du document, du tenant et des droits de lecture ; normalisation vers l'URL de téléchargement protégée et masquage des anciennes URL brutes dans l'historique.

### 18.2 Constats de déploiement actualisés

L'inspection actuelle de `api/index.ts` et de `server.ts` montre que le handler Vercel :
- appelle `validateEnvironment()` en production ;
- applique une CSP en production ;
- applique les limites générales et les limites dédiées aux routes d'authentification ;
- reprend les principaux en-têtes de sécurité du serveur persistant.

Les anciennes observations de la section 8 relatives à l'absence de validation d'environnement, de CSP et de limite spécifique d'authentification dans le handler Vercel ne décrivent donc plus l'état actuel du code.

**Le point WebSocket reste distinct :** le handler Vercel HTTP ne démarre pas le serveur persistant de signalisation. Le besoin d'un hôte Node persistant ou d'un routage WebSocket dédié est documenté dans `docs/deployment/REALTIME_WEBSOCKET_REQUIREMENT.md`. Les appels ne doivent pas être considérés comme validés en production tant que cette architecture n'est pas déployée et testée.

### 18.3 Limite de déploiement observée

Le bot Vercel a signalé un blocage de quota de déploiements gratuits (« api-deployments-free-per-day », plus de 100 déploiements sur la période). Ce message ne constitue pas une erreur de compilation du projet. Le déploiement réel et les parcours en environnement hébergé restent à vérifier une fois le quota rétabli ou la limite de l'offre adaptée.

### 18.4 Travaux encore ouverts

- Vérifier le parcours réel des pièces jointes dans l'interface et contrôler les anciens messages historiques ; la validation serveur est fusionnée via la PR #23.
- Déployer et tester le service WebSocket/WebRTC persistant.
- Examiner les permissions fines sur les dossiers médicaux, disciplinaires, RH et salariaux ; le rôle DIRECTION seul reste trop large pour une séparation stricte des responsabilités.
- Vérifier l'historique Git et les environnements de déploiement pour les secrets potentiellement exposés, puis révoquer les secrets concernés auprès des fournisseurs.
- Valider sauvegardes, restauration et migrations sur des copies représentatives, sans toucher aux données réelles non sauvegardées.
- Réaliser la recette fonctionnelle de bout en bout sur Android et sur écran large.

### 18.5 Statut de validation

La CI GitHub des PR fusionnées #15, #17, #19 et #21 a réussi les étapes de contrôle TypeScript, tests automatisés et build frontend. Cette réussite ne prouve pas l'absence de défauts, ne remplace pas les tests sur appareils physiques et ne confirme pas la disponibilité de la configuration de production.
