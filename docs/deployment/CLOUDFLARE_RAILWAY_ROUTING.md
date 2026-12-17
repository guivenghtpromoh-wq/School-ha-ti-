# Routage de production — SCHOOL HAÏT

Le frontend public reste hébergé sur Cloudflare Pages.

Le backend API et WebSocket est hébergé sur le service Railway `School Haiti API`.

- Frontend : `https://school-haiti-git.pages.dev`
- Origine API et WebSocket : `https://school-haiti-api-production.up.railway.app`
- API HTTP : `/api/*` est relayé par `functions/api/[[path]].ts`.
- Signalisation WebSocket : `/ws/signaling` est relayée par `functions/ws/signaling.ts`.

## Configuration obligatoire

Cloudflare Pages doit posséder la variable sécurisée `BACKEND_ORIGIN`, définie sur l'origine HTTPS Railway ci-dessus, dans les environnements Preview et Production.

Le service Railway doit posséder `ALLOWED_WS_ORIGINS=https://school-haiti-git.pages.dev`. Cette variable est contrôlée par `verifyWebSocketOrigin` avant l'authentification de la session.

Le relais WebSocket :

- accepte uniquement les requêtes GET avec `Upgrade: websocket` ;
- n'accepte qu'une origine backend HTTPS sans identifiants intégrés ;
- transmet le chemin fixe `/ws/signaling` et la query string ;
- transmet l'en-tête navigateur `Origin` et le cookie HttpOnly `sh_session` sans les exposer au JavaScript client ;
- ne transmet pas les en-têtes de négociation générés par le navigateur : le runtime Cloudflare crée les paramètres de handshake sortants ;
- retourne directement la réponse d'upgrade Cloudflare, sans reconstruire la réponse 101 ;
- n'enregistre pas les connexions dans un cache HTTP.

Ne jamais placer de secrets d'authentification, clés S3, jetons Redis ou secrets TURN dans le dépôt Git. Ils restent configurés dans les variables sécurisées des services concernés.

## Validation avant production

Les tests unitaires vérifient les refus de configuration manquante ou non HTTPS, le contrôle de la méthode, ainsi que la transmission de l'origine, du cookie de session et de la query string.

Ces tests ne remplacent pas un handshake WebSocket réel sur l'URL Cloudflare Pages. Avant de considérer les appels opérationnels, vérifier un upgrade HTTP 101, puis un appel audio/vidéo entre deux comptes autorisés du même établissement. Vérifier également qu'un compte d'un autre établissement ne peut pas rejoindre l'appel ni relayer de candidats ICE.
