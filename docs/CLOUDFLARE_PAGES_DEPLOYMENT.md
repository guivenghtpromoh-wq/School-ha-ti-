# Déploiement Cloudflare Pages

Projet Pages : `school-haiti-git`

- Dépôt : `guivenghtpromoh-wq/School-ha-ti-`
- Branche de production : `feat/school-haiti-complete-platform`
- Commande de build : `npm run build`
- Répertoire de sortie : `dist`
- Application : Vite + React pour le frontend.
- Le serveur Node/Express et le WebSocket `/ws/signaling` doivent rester hébergés sur un service Node persistant ; un déploiement Pages statique ne remplace pas ce backend.

Avant la mise en production, vérifier la configuration de l'URL API côté frontend, les variables publiques Pages nécessaires et les secrets du backend. Ne jamais publier de secret Firebase, Redis, TURN ou de base de données dans les variables `VITE_*`.
