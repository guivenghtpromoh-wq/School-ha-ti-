# Déploiement du service temps réel WebRTC

## État constaté dans le dépôt

Le serveur Node principal (server.ts) crée un serveur HTTP persistant et y attache le gestionnaire WebSocket /ws/signaling.

Le déploiement Vercel configuré par vercel.json dirige actuellement :
- /api/* vers la fonction HTTP api/index.ts ;
- les autres chemins vers index.html.

api/index.ts expose un handler HTTP Express et ne crée pas de serveur WebSocket ni de gestionnaire Upgrade. Le client CallModal ouvre pourtant une connexion sur /ws/signaling à la même origine que l'application.

Par conséquent, le protocole WebRTC corrigé dans le code ne suffit pas à rendre les appels opérationnels sur un déploiement qui ne démarre que api/index.ts.

## Exigence avant production

Le service qui exécute server.ts doit tourner dans un environnement Node persistant prenant en charge les connexions WebSocket et les mises à niveau HTTP (Upgrade).

Deux topologies sont possibles :

1. Application complète sur un hôte persistant : servir le frontend, l'API et /ws/signaling depuis la même origine.
2. Frontend/API séparés : conserver le frontend sur Vercel, mais router /ws/signaling vers un service temps réel persistant. Le routage doit préserver l'authentification par cookie de session ; un simple changement d'URL WebSocket vers un autre domaine ne suffit pas si le cookie sh_session n'est pas transmis à cet hôte.

## Configuration et contrôles obligatoires

- Ajouter l'origine exacte du frontend à ALLOWED_WS_ORIGINS.
- Utiliser HTTPS/WSS en production.
- Faire partager au service temps réel le même stockage de sessions et le même Redis que l'API.
- Configurer les serveurs STUN/TURN de production via les variables prévues par env.ts.
- Vérifier que le cookie HttpOnly sh_session est transmis au serveur WebSocket sur la même origine ou via une configuration de domaine/cookie explicitement sécurisée.
- Tester un appel audio et vidéo entre deux comptes du même établissement, puis vérifier qu'un compte d'un autre établissement ne peut ni rejoindre l'appel ni relayer des candidats ICE.

## Limite actuelle

Aucun hôte temps réel, domaine de service, reverse proxy ni domaine de cookie de production n'est défini dans le dépôt. Ils ne doivent pas être inventés dans le code. Le déploiement réel reste à configurer et à vérifier dans l'environnement d'hébergement choisi.