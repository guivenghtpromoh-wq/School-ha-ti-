# Notifications push de la messagerie

La messagerie utilise Web Push standard avec VAPID et un service worker dédié. Le contenu des messages n'est jamais inclus dans la notification : seul un libellé générique est transmis, car les messages sont chiffrés de bout en bout.

## Générer les clés

Depuis un environnement Node.js 24, exécuter :

```bash
node scripts/generate-web-push-vapid-keys.mjs
```

Copier les trois valeurs affichées dans les secrets privés du service API Railway :

- `WEB_PUSH_VAPID_PUBLIC_KEY`
- `WEB_PUSH_VAPID_PRIVATE_KEY`
- `WEB_PUSH_VAPID_SUBJECT` : remplacer le placeholder par une adresse de contact réelle au format `mailto:`.

Ne jamais enregistrer la clé privée dans GitHub, dans les variables publiques `VITE_*`, ni dans le frontend.

## Fonctionnement

1. L'utilisateur autorise les notifications dans son navigateur.
2. Le navigateur crée un abonnement Push lié à l'appareil et au service worker `/messaging-sw.js`.
3. L'API authentifiée enregistre l'endpoint et les clés de chiffrement dans `messaging_push_subscriptions`, avec l'identifiant de l'établissement et du compte.
4. À l'arrivée d'un message, d'une invitation ou d'un changement de groupe, l'API envoie une notification générique chiffrée au format Web Push. Le démarrage d'un appel **de groupe** déclenche également une alerte générique aux membres concernés.
5. Les appels individuels utilisent actuellement la signalisation temps réel ; leur notification push entrante n'est pas encore implémentée.
6. Les endpoints expirés (HTTP 404/410) sont supprimés automatiquement.
7. La désactivation retire l'abonnement de cet appareil du serveur puis du navigateur. Une déconnexion révoque les abonnements de tous les appareils du compte par précaution.

Les routes d'abonnement exigent une session School Haïti valide. Un endpoint déjà associé à un autre compte ou établissement ne peut pas être repris.

## Mise en service et limites

- Configurer les trois secrets VAPID sur Railway avant d'activer la fonctionnalité en production.
- Le frontend doit être servi en HTTPS (hors localhost de développement).
- Les navigateurs doivent prendre en charge Service Worker, Notifications et Push API.
- La disponibilité dépend aussi des politiques du navigateur, du système et de l'appareil.
- Les notifications push ne sont pas une garantie de livraison instantanée ; les notifications persistées en base restent la source de vérité.
- Les clés VAPID ne sont pas des clés E2EE et ne donnent pas accès au contenu des messages.
