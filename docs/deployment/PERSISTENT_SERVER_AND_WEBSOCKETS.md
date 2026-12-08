# Déploiement du serveur persistant SCHOOL HAÏTI

## Pourquoi un serveur persistant

Le serveur principal `server.ts` démarre Express et attache le serveur WebSocket `/ws/signaling` au même serveur HTTP. Le handler `api/index.ts` est une fonction HTTP serverless : il ne constitue pas un hôte WebSocket persistant. Les appels audio/vidéo et la signalisation temps réel doivent donc être servis par un processus Node.js long-running, pas uniquement par des fonctions serverless.

## Conteneur

Le dépôt fournit un `Dockerfile` multi-stage :
- Node.js 22 ;
- vérification TypeScript et compilation Vite pendant le build ;
- dépendances de production dans l’image finale ;
- démarrage par `npm start` ;
- port HTTP configurable par `PORT` (3000 par défaut).

Construire et lancer :

```sh
docker build -t school-haiti .
docker run --rm -p 3000:3000 --env-file .env school-haiti
```

Ne jamais ajouter le fichier `.env` à Git ni l'intégrer à l'image.

## Services requis

Configurer les variables de production à partir des noms et validations de `src/server/env.ts` :
- PostgreSQL et URL de connexion ;
- `SESSION_SECRET` fort (au moins 32 caractères, non par défaut) ;
- `APP_URL` HTTPS public ;
- identifiants du stockage S3 privé ;
- Redis/Upstash pour présence et signalisation distribuée ;
- `ALLOWED_WS_ORIGINS` avec les origines HTTPS exactes, séparées par des virgules ;
- les autres variables obligatoires déclarées dans le validateur d'environnement.

Ne pas copier de valeurs secrètes dans ce document. Utiliser le gestionnaire de secrets de l'hébergeur.

## Configuration réseau

- Exposer le port `PORT` du conteneur en HTTP(S).
- Activer les connexions WebSocket et le proxy HTTP/1.1 Upgrade.
- Configurer le domaine public dans `APP_URL` et `ALLOWED_WS_ORIGINS`.
- Prévoir des délais d'inactivité supérieurs à la durée des appels et désactiver toute mise en veille du service pendant les connexions.
- Garder une seule instance tant que le partage Redis et les tests multi-instance n'ont pas été validés sur l'environnement cible.
- Vérifier `GET /health/live`, `GET /health/ready`, puis une connexion authentifiée à `wss://<domaine>/ws/signaling`.

## Limites de validation

La création du conteneur ne déploie pas automatiquement l'application. Il faut connecter le registre d'images, les secrets, le domaine, PostgreSQL et Redis chez un hébergeur qui prend en charge les WebSockets persistants. Après déploiement, effectuer un test réel entre deux comptes du même établissement et vérifier le refus entre établissements différents.
