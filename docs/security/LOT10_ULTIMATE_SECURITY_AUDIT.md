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
| Critique | Des identifiants de services ont été exposés dans un ancien `.env.example` de l'historique Git. | `docs/security/CREDENTIAL_ROTATION_REQUIRED.md` indique explicitement que la rotation fournisseur n'est pas confirmée. | Bloquant externe |
| Élevée | Les secrets exposés nécessitent révocation, rotation coordonnée, contrôle des journaux et mise à jour du coffre de production. | Procédure et services concernés documentés; aucune console fournisseur accessible dans cette session. | Non vérifié / opérateur |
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

## Hors périmètre automatique

Aucun accès direct aux comptes fournisseurs, aucune rotation de secrets, aucun changement de production, aucune réécriture de l'historique Git, aucun force-push et aucun déploiement ne sont effectués sans autorisation explicite et procédure de sauvegarde/validation.

## Journal des travaux

### Démarrage
- Création de la branche dédiée `security/lot-10-ultimate` depuis le SHA `569ca1b`.
- Vérification du workflow CI du SHA de base : réussite complète, y compris TypeScript, tests automatisés, build frontend et conteneur de production. Cette réussite n'est pas une certification de sécurité.
- Revue des documents de sécurité existants : rotation des identifiants historiques toujours non confirmée; limites de l'audit de code explicitement reconnues.
- Métadonnées GitHub de la branche dédiée : protection désactivée. À corriger dans les paramètres du dépôt avec des contrôles obligatoires avant fusion.
