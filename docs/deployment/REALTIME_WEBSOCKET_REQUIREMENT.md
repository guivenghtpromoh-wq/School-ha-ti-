# Déploiement du service temps réel WebRTC

## Architecture déployée

Le serveur Node principal (`server.ts`) crée un serveur HTTP persistant et y attache le gestionnaire WebSocket `/ws/signaling`.

En production :

- le frontend est hébergé sur Cloudflare Pages ;
- l'API HTTP et le serveur WebSocket tournent sur Railway, service `School Haiti API` ;
- Cloudflare Pages relaie `/api/*` vers Railway avec `functions/api/[[path]].ts` ;
- Cloudflare Pages relaie `/ws/signaling` vers Railway avec `functions/ws/signaling.ts`.

Le client ouvre une connexion WebSocket de même origine sur `/ws/signaling`. Le relais conserve l'origine du navigateur et le cookie HttpOnly `sh_session`, puis le backend vérifie l'origine autorisée et authentifie la session dans son stockage partagé.

## Variables obligatoires

Cloudflare Pages :
- `BACKEND_ORIGIN` doit contenir l'origine HTTPS du service API Railway, sans chemin ni secret.
- La variable doit être configurée dans Preview et Production.

Railway, service `School Haiti API` :
- `ALLOWED_WS_ORIGINS` doit contenir l'origine exacte du frontend, actuellement `https://school-haiti-git.pages.dev`.
- Le backend doit partager le stockage de sessions et Redis avec l'API.

Les serveurs STUN/TURN de production doivent être configurés via les variables prévues par `env.ts`. Ne jamais exposer les secrets TURN dans le frontend ou dans Git.

## Contrôles obligatoires avant activation

1. Vérifier que la Pages Function reçoit une requête GET avec `Upgrade: websocket`.
2. Vérifier que le relais contacte uniquement l'origine Railway configurée en HTTPS.
3. Vérifier la transmission du cookie HttpOnly `sh_session` et de l'en-tête `Origin`.
4. Vérifier un handshake WebSocket réel réussi (HTTP 101) depuis le domaine Cloudflare Pages.
5. Tester un appel audio et vidéo entre deux comptes du même établissement.
6. Vérifier qu'un compte d'un autre établissement ne peut ni rejoindre l'appel ni relayer de candidats ICE.

Les tests unitaires du relais ne prouvent pas à eux seuls le fonctionnement de bout en bout du handshake WebSocket. La validation réelle doit être effectuée sur le déploiement Preview avant la production.
