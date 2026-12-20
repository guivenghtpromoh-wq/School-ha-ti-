# Notifications push de la messagerie

La messagerie utilise le standard Web Push avec VAPID. Le navigateur crée un abonnement contenant un endpoint et deux clés de chiffrement ; l'API l'associe au compte authentifié et à son établissement. Le serveur envoie ensuite des notifications chiffrées aux services push du navigateur. Le contenu des messages E2EE n'est jamais inclus dans la notification.

## Configuration obligatoire du serveur

Générer une paire VAPID depuis la racine du dépôt avec Node.js 24 :

```sh
node scripts/generate-web-push-vapid-keys.mjs
```

Le script produit les trois valeurs attendues. Configurer les variables suivantes comme secrets/environnement **du backend Railway uniquement** :

- `WEB_PUSH_VAPID_PUBLIC_KEY` : clé publique P-256 brute encodée en base64url.
- `WEB_PUSH_VAPID_PRIVATE_KEY` : clé privée PEM PKCS#8 ; conserver les séquences `\\n` affichées par le script ou enregistrer le PEM avec ses retours à la ligne.
- `WEB_PUSH_VAPID_SUBJECT` : remplacer le placeholder par une adresse de contact réelle, par exemple `mailto:admin@votre-domaine.ht`.

Ne jamais placer la clé privée dans Cloudflare Pages, dans une variable `VITE_*`, dans le service worker ou dans le dépôt Git. La clé publique est fournie au navigateur par `GET /api/messaging/push/config`.

## Parcours de fonctionnement

1. L'utilisateur autorise les notifications depuis les réglages de la messagerie.
2. Le navigateur enregistre `/messaging-sw.js` et attend que le service worker soit actif.
3. Le navigateur crée un abonnement Push avec la clé publique VAPID.
4. `POST /api/messaging/push/subscriptions` enregistre endpoint et clés pour le compte et l'établissement courants.
5. Les événements de messagerie persistés déclenchent l'envoi push. Le contenu E2EE n'est jamais inclus.
6. Les appels individuels et de groupe déclenchent également des notifications push entrantes. Leur aperçu est générique et ne révèle ni le nom de l'appelant ni le contenu de la conversation.
7. Les endpoints expirés (HTTP 404/410) sont supprimés automatiquement.
8. La désactivation supprime l'abonnement du serveur puis le révoque dans le navigateur.

## Vérification avant production

- Confirmer que les trois variables VAPID sont présentes sur le backend Railway de production et que la paire publique/privée correspond.
- Vérifier que `https://<domaine-public>/messaging-sw.js` est servi depuis le domaine public Cloudflare avec un type JavaScript approprié et sans redirection vers une page HTML.
- Depuis deux comptes d'un même établissement, tester un message et un appel individuel lorsque le destinataire a l'application en arrière-plan puis fermée.
- Tester les appels de groupe avec plusieurs membres et appareils.
- Vérifier l'isolation entre établissements, le refus d'une réutilisation d'endpoint par un autre compte et la révocation.
- Vérifier sur le trafic push que seuls des titres et textes génériques sont envoyés, jamais le texte déchiffré ni le nom de l'appelant.
- Confirmer les livraisons sur les navigateurs/appareils réellement pris en charge. Les permissions du système, les économies d'énergie et les politiques du fournisseur push peuvent retarder une livraison.

La configuration est considérée active uniquement si `GET /api/messaging/push/config` retourne `enabled: true` et si l'appareil a un abonnement enregistré. Une CI réussie ne remplace pas un test réel sur appareil avec les secrets VAPID de production.
