# SCHOOL HAÏTI — Audit préliminaire (branche de travail)

Date: 2026-12-07  
Branche: `audit/security-hardening-2026-12-07`  
Dépôt: `guivenghtpromoh-wq/School-ha-ti-`

> Ce document consigne les constats vérifiés pendant la première passe de lecture. Il ne prétend pas remplacer l'audit complet ni certifier la production. Aucun test automatisé n'a été exécuté dans cet environnement.

## 1. Architecture observée

- Frontend: React 19, TypeScript, Vite, React Router, Tailwind CSS.
- Backend: Node.js, Express 4, TypeScript exécuté avec `tsx`.
- Données: PostgreSQL avec Drizzle ORM; PGlite est prévu pour le développement et les tests.
- Services: Redis/Upstash, stockage compatible S3, WebSocket/WebRTC, MFA/TOTP.
- Tests présents: unitaires, intégration, finance, bootstrap, Redis, MFA et sécurité/IDOR.

## 2. Constats prioritaires confirmés

### CRITIQUE — Secrets réels dans `.env.example`

Le fichier suivi par Git contenait des valeurs non factices pour la connexion PostgreSQL, la session, le chiffrement bootstrap, Redis, le stockage objet et TURN, ainsi qu'une adresse d'administration. Le fichier a été remplacé sur cette branche par des valeurs de démonstration et des champs vides.

**Important:** ce changement ne révoque pas les secrets déjà exposés et n'efface pas l'historique Git ni les autres branches/déploiements. Révoquer/renouveler les identifiants concernés immédiatement auprès de chaque fournisseur, vérifier les journaux d'accès et mettre à jour les secrets du déploiement. Ne pas coller les nouvelles valeurs dans GitHub.

### CRITIQUE — Migrations SQL sans création de schéma

Les onze fichiers SQL présents dans `migrations/` examinés contiennent uniquement `SELECT 1;`. Pourtant, `src/db/migrate.ts` les enregistre comme migrations appliquées. `src/db/index.ts` appelle ce mécanisme, mais ne montre pas d'application du schéma Drizzle.

Conséquence probable: une base vide (notamment PGlite fraîche) ne reçoit pas les tables définies dans `src/db/schema.ts`; les requêtes applicatives et les tests qui insèrent des lignes échouent. Les bases déjà déployées peuvent avoir été initialisées autrement: ne pas lancer de migration destructive ni de synchronisation automatique avant comparaison du schéma réel et sauvegarde.

### ÉLEVÉ — Port d'écoute codé en dur

`server.ts` démarre le serveur sur le port 3000 au lieu d'utiliser `process.env.PORT`. Cela peut empêcher le démarrage correct sur des plateformes qui injectent leur port.

### ÉLEVÉ — Échec S3 suivi d'un repli local en production

`src/server/storage.ts` annonce que le stockage S3 est obligatoire en production, mais `uploadFile` intercepte une erreur S3 puis continue vers le stockage local. Le comportement contredit le contrat de production et peut entraîner des fichiers stockés localement sans la politique de stockage attendue. À corriger avec un échec explicite en production; conserver le repli local uniquement en développement/test.

### MOYEN — Commande lint non effective

Dans `package.json`, `lint` exécute seulement `echo 'No lint errors'`; elle ne lance aucun analyseur. Un résultat vert de cette commande ne constitue donc pas une vérification du code.

### MOYEN — Vérification TypeScript absente du build

Le script `build` lance `vite build`, sans étape explicite `tsc --noEmit`. La compilation du bundle ne garantit pas à elle seule l'absence d'erreurs de types dans tout le projet.

### MOYEN — Configuration du port et configuration validée divergentes

`src/server/env.ts` valide et retourne un port, mais le point d'entrée utilise une constante. La configuration centralisée n'est donc pas entièrement appliquée.

## 3. Contrôles positifs repérés (à confirmer par tests)

- Middleware Helmet, limitation générale et limitation plus stricte des routes d'authentification.
- Protection CSRF et cookies de session.
- Sessions enregistrées en base, avec révocation et vérification de l'établissement.
- Contrôles d'accès objet pour élèves, parents, enseignants, classes, évaluations et finances.
- Vérification d'origine WebSocket en production.
- Tests dédiés à l'isolation multi-établissement, IDOR, MFA, bootstrap et idempotence des paiements.

La présence de ces mécanismes dans le code ne prouve pas à elle seule leur efficacité en production.

## 4. Mesures déjà appliquées sur cette branche

- Remplacement des valeurs sensibles de `.env.example` par des exemples non secrets.
- Ajout d'un `.gitignore` pour les fichiers `.env` locaux, dépendances, builds, bases locales, uploads et journaux.
- Aucun changement du schéma métier ni réécriture de l'application.

## 5. Plan de correction proposé

1. Révoquer et renouveler les secrets exposés; vérifier l'historique et les journaux des fournisseurs.
2. Comparer le schéma PostgreSQL de production à `src/db/schema.ts`; produire des migrations SQL réelles, ordonnées et testées sur une copie.
3. Faire échouer immédiatement les uploads S3 en production en cas d'erreur; interdire le repli local de production.
4. Utiliser le port validé par l'environnement.
5. Ajouter un vrai lint et une vérification TypeScript au pipeline.
6. Exécuter les tests sur une base isolée créée depuis zéro, puis les tests d'intégration et de sécurité.
7. Vérifier les routes API, l'autorisation par établissement, les téléchargements de documents, les appels WebSocket et les opérations financières.
8. Vérifier le déploiement, les health checks, les sauvegardes et la restauration.

## 6. Limites de cette passe

- Aucun accès à une base de données de production ni à ses journaux.
- Aucun test `npm test`, build ou lint exécuté ici.
- Les routes et modules n'ont pas encore tous été relus intégralement.
- Les migrations ne doivent pas être réécrites avant inventaire du schéma réel et sauvegarde.
- Le dépôt contient un ensemble conséquent de modules; les constats ci-dessus sont une première passe, pas une validation exhaustive.

## 7. Critères de clôture

L'audit ne sera considéré comme terminé qu'après: migrations réelles validées sur base vide et copie de production; build et typecheck réussis; tests unitaires/intégration/sécurité exécutés; contrôle des permissions multi-tenant; contrôle des téléchargements privés; rotation des secrets; et vérification d'un déploiement sans régression.


## 8. Deuxième passe — constats et corrections complémentaires

### CRITIQUE — Module de types partagé absent

Plusieurs fichiers serveur et tests importaient `src/types/index.ts`, mais ce fichier n'existait pas dans l'arborescence Git. Il a été ajouté avec les types `User`, `Role`, `AuthScope` et `PlatformPermission` utilisés par l'authentification et l'autorisation. Une compilation réelle reste nécessaire pour vérifier l'ensemble des usages.

### ÉLEVÉ — Vérification TLS PostgreSQL désactivée

La connexion PostgreSQL en production utilisait `rejectUnauthorized: false`, ce qui désactivait la validation du certificat serveur. Le client exige maintenant la validation du certificat (`rejectUnauthorized: true`). Vérifier que le fournisseur de base de données présente une chaîne de certificats valide et ajouter une CA explicite si nécessaire; ne pas réactiver la désactivation de validation.

### ÉLEVÉ — Vérification de session améliorée

La vérification HMAC comparait les signatures avec une comparaison de chaînes ordinaire et n'imposait pas une correspondance stricte entre le jeton signé et la ligne de session stockée. La vérification utilise maintenant `timingSafeEqual`, rejette les jetons ayant un nombre de segments inattendu, valide les champs essentiels et lie l'utilisateur, le périmètre et l'établissement du jeton à la ligne de session en base.

### MOYEN — Adresse IP d'audit

La création de session lisait directement `X-Forwarded-For`, qui peut être falsifié si la chaîne de proxy n'est pas correctement configurée. Elle utilise maintenant `req.ip`, résolu par Express et la configuration `trust proxy`. Cette configuration doit correspondre exactement au nombre de proxies de confiance de l'hébergement.

### MOYEN — Cookie mal encodé et handshake WebSocket

Le décodage d'un cookie malformé pouvait interrompre le traitement du handshake. Le parseur conserve maintenant la valeur brute si le décodage échoue.

### DONNÉE DE TEST — Fichier uploadé commité

Un petit PDF de test se trouvait dans `data/uploads/` malgré l'exclusion du dossier dans `.gitignore`. Ce fichier suivi par Git a été supprimé de la branche d'audit. Cela ne supprime pas les copies présentes dans l'historique Git antérieur.


### ÉLEVÉ — Jeton de bootstrap admin dans les journaux

Le démarrage générait automatiquement un jeton d'initialisation du super-administrateur et imprimait le lien brut dans les logs, qui peuvent être conservés par l'hébergeur. En production, le serveur n'écrit plus de lien ou jeton brut; l'opérateur doit générer le lien depuis l'environnement sécurisé avec `scripts/generate_bootstrap_link.ts`. Le lien automatique reste disponible en développement uniquement.

### MOYEN — Téléversement S3 pré-signé

Le téléversement direct pré-signé n'imposait auparavant ni correspondance MIME/extension ni limite de taille, et son URL de repli locale pointait vers un handler inexistant. Le code exige maintenant une extension/MIME autorisée, signe la longueur du contenu (maximum 15 Mo) et refuse le chemin pré-signé local; en développement, l'upload standard qui vérifie les signatures binaires doit être utilisé.

### MOYEN — Lecture du cookie CSRF dans le navigateur

Le client API pouvait échouer si la valeur du cookie CSRF contenait un encodage invalide. Il conserve maintenant la valeur brute en cas d'échec du décodage.

## 9. Dix modules opérationnels ajoutés à l'interface Direction

Les schémas de données de plusieurs de ces domaines existaient déjà, mais ils n'étaient pas accessibles depuis le tableau de bord. Une nouvelle section « Services scolaires » et des routes API isolées par établissement ont été ajoutées pour :

1. Admissions et suivi des candidatures.
2. Bibliothèque: catalogue, prêts et retours.
3. Transport: véhicules, itinéraires et affectations d'élèves.
4. Cantine: menus et abonnements.
5. Inventaire: articles et mouvements de stock.
6. Maintenance: tickets et suivi des interventions.
7. Ressources humaines: employés, contrats, congés et paie.
8. Dossiers de santé des élèves, réservés à la Direction.
9. Discipline et incidents scolaires, réservés à la Direction.
10. Notifications et annonces institutionnelles.

Les opérations d'écriture sont journalisées. Les références aux élèves, comptes, classes et véhicules sont contrôlées dans l'établissement courant. Les fonctions de santé et de discipline ne sont pas exposées aux comptes parents ou enseignants. Aucun service d'intelligence artificielle n'a été ajouté.

## 10. Nettoyage des données de démonstration

Un registre explicite `demo_data_registry` et un écran Direction permettent de marquer des enregistrements comme données de test, de les prévisualiser et de les supprimer après confirmation. La suppression est limitée à une liste blanche de tables non financières et s'exécute dans une transaction. Les comptes, élèves, notes, présences, paiements et journaux d'audit ne sont jamais ciblés.

**Limite volontaire de sécurité:** l'application ne tente pas de deviner qu'un enregistrement réel est faux à partir de son nom ou de son adresse. Seuls les enregistrements explicitement marqués par la Direction sont supprimables. Le fichier PDF de test commité a été retiré de cette branche.

## 11. Vérification et points encore bloquants

- Un workflow GitHub Actions a été ajouté pour lancer le typecheck, les tests et le build sur les pull requests. Aucun run GitHub Actions n'est encore visible pour cette branche; aucun résultat vert n'est revendiqué. Le statut Vercel de prévisualisation est encore en attente.
- Les migrations historiques `0001` à `0011` sont des placeholders (`SELECT 1`). Une baseline `0012_initial_schema.sql` générée depuis le schéma Drizzle crée les tables pour une base vide. Le démarrage refuse volontairement de l'appliquer si une base contient déjà des tables métier sans cette baseline enregistrée. La base de production doit être comparée et sauvegardée avant toute adoption.
- Le dépôt ne contient pas de copie du schéma de production ni d'accès à la base de production. Les nouvelles routes doivent être validées sur une base de test construite depuis zéro.
- Le stockage S3 par URL pré-signée, la configuration CSP, les autorisations de chaque route existante et l'ensemble des flux de finance/documentation nécessitent encore des tests d'intégration dédiés.
- Le CI, les tests, le build, les migrations et les parcours navigateur doivent être exécutés avant toute fusion ou mise en production.


### CRITIQUE — Contournement de l'autorisation du bootstrap plateforme

La route de bootstrap acceptait des adresses email codées en dur, en plus de `PLATFORM_ADMIN_EMAIL`, et normalisait une variante de domaine. Cela permettait de contourner la configuration de déploiement. La route exige maintenant une égalité exacte avec l'adresse configurée; les exceptions codées en dur et la correction automatique du domaine ont été supprimées.
