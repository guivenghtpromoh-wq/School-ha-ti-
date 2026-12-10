# Déploiement de School Haïti sur Google Cloud Run

Cette procédure déploie le serveur Express complet (API, sessions et WebSocket), et non une version Vite statique.

## Pré-requis
- Projet Google Cloud sélectionné : `schoolhaiti-75008` (à confirmer dans la console).
- Facturation activée et APIs Cloud Run, Cloud Build et Artifact Registry disponibles.
- Dépôt GitHub connecté à Cloud Build ou déploiement depuis les sources.
- Base PostgreSQL externe joignable depuis Cloud Run.
- Redis/Upstash et stockage S3 provisionnés.

## Conteneur
Le Dockerfile utilise Node.js 22, exécute `npm ci`, vérifie TypeScript, construit Vite et lance Express avec `npm start`. Le serveur écoute sur la variable `PORT` fournie par Cloud Run (8080). Les fichiers .env et les identifiants locaux sont exclus du contexte Docker.

## Variables exigées par le contrôle de production
Configurer les secrets dans Secret Manager, puis les référencer dans Cloud Run. Ne jamais les committer dans Git, le Dockerfile, les arguments de build ou les captures d'écran.

- `NODE_ENV=production`
- `SESSION_SECRET` : aléatoire, au moins 32 caractères.
- `DATABASE_URL` : PostgreSQL de production.
- `PLATFORM_ADMIN_EMAIL`
- `FIREBASE_PROJECT_ID=schoolhaiti-75008`
- `FIREBASE_SERVICE_ACCOUNT_JSON` : JSON de compte de service valide, secret.
- `FIREBASE_AUTH_ONLY=true`
- `APP_URL` : URL HTTPS exacte du service Cloud Run après création.
- `BOOTSTRAP_ENCRYPTION_KEY` : doit correspondre aux données déjà chiffrées. Ne pas la changer sans procédure de rotation.
- `TURN_SERVER_URI`
- `TURN_CREDENTIAL` : clé API fournisseur TURN, secret.
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN` : secret.
- `S3_BUCKET`
- `S3_ENDPOINT`
- `S3_ACCESS_KEY_ID` : secret.
- `S3_SECRET_ACCESS_KEY` : secret.

Cloud Run fournit normalement `PORT`; le Dockerfile définit aussi 8080 par défaut.

## Paramètres initiaux recommandés
- Port du conteneur : 8080.
- Min instances : 0 pour limiter les coûts pendant les essais.
- Délai maximal de requête : jusqu'à 3600 secondes si les WebSockets le nécessitent.
- Authentification Cloud Run : autoriser l'accès public au service HTTP, car les sessions, rôles et permissions sont contrôlés par l'application. Ne pas désactiver l'authentification interne de l'application.
- Secrets : Secret Manager et compte de service Cloud Run à privilèges minimaux.

## Limite importante du temps réel
Le broker de signalisation WebSocket actuel est conservé en mémoire. Pour les premiers essais, limiter le service à une seule instance afin d'éviter que les sockets de deux instances ne soient isolées. Cela limite la capacité et ne garantit pas la haute disponibilité. Avant d'augmenter le nombre d'instances, déplacer la distribution des événements vers un service partagé (par exemple Redis Pub/Sub) et tester la reconnexion.

Cloud Run peut fermer une connexion WebSocket lorsque le délai maximal de requête est atteint (60 minutes). Le client doit pouvoir se reconnecter.

## Vérifications avant mise en production
- `/health/live` : processus vivant.
- `/health/ready` : PostgreSQL accessible.
- Authentification Firebase et création/validation des sessions.
- API des espaces Platform Admin, directeur, enseignant, élève et parent.
- Cookies sécurisés, CSRF et contrôle d'origine.
- Handshake authentifié `/ws/signaling` et reconnexion.
- Téléversement et lecture S3.

Un déploiement réussi ne suffit pas à certifier la plateforme : tous ces tests doivent réussir avant d'y mettre de vraies données scolaires.
