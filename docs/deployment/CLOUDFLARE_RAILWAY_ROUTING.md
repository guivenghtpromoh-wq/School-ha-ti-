# Routage de production — SCHOOL HAÏT

Le frontend public reste hébergé sur Cloudflare Pages.

Le backend API et WebSocket est hébergé sur le service Railway `School Haiti API`.

La variable d'environnement de production Cloudflare Pages `BACKEND_ORIGIN` doit pointer vers l'origine HTTPS du service API Railway. Les requêtes `/api/*` sont relayées par la Pages Function `functions/api/[[path]].ts` vers cette origine.

Ne jamais placer de secrets d'authentification, clés S3, jetons Redis ou secrets TURN dans le dépôt Git. Ils restent configurés dans les variables sécurisées des services concernés.

URL frontend : https://school-haiti-git.pages.dev

Origine API : https://school-haiti-api-production.up.railway.app
