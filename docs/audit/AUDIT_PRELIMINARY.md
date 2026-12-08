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
