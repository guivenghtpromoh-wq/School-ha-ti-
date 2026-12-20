# Notifications push de la messagerie

La messagerie utilise le standard Web Push avec VAPID. Le navigateur crée un abonnement contenant un endpoint et deux clés de chiffrement ; l'API l'associe au compte authentifié et à son établissement. Le serveur envoie ensuite des notifications chiffrées aux services push du navigateur. Le contenu des messages E2EE n'est jamais inclus dans la notification.

## Configuration obligatoire du serveur

Générer une paire VAPID sur une machine de confiance avec Node.js (aucun package externe n'est requis) :

```sh
node --input-type=module -e "import { generateKeyPairSync } from 'node:crypto'; const p = generateKeyPairSync('ec', { namedCurve: 'prime256v1', publicKeyEncoding: { type: 'spki', format: 'der' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } }); console.log('WEB_PUSH_VAPID_PUBLIC_KEY=' + p.publicKey.subarray(-65).toString('base64url')); console.log('WEB_PUSH_VAPID_PRIVATE_KEY=' + JSON.stringify(p.privateKey));"
```

Configurer les variables suivantes comme secrets/environnement **du backend Railway uniquement** :

- `WEB_PUSH_VAPID_PUBLIC_KEY` : clé publique brute base64url produite par la commande.
- `WEB_PUSH_VAPID_PRIVATE_KEY` : clé privée PEM PKCS#8 ; conserver les caractères d'échappement `\n` produits par JSON ou enregistrer le PEM avec ses retours à la ligne.
- `WEB_PUSH_VAPID_SUBJECT` : adresse de contact valide, par exemple `mailto:admin@votre-domaine.ht`.

Ne jamais placer la clé privée dans Cloudflare Pages, dans une variable `VITE_*`, dans le service worker ou dans le dépôt Git. La clé publique est fournie au navigateur par `GET /api/messaging/push/config`.

## Parcours de fonctionnement

1. L'utilisateur autorise les notifications depuis les réglages de la messagerie.
2. Le navigateur enregistre `/messaging-sw.js` et attend que le service worker soit actif.
3. Le navigateur crée un abonnement Push avec la clé publique VAPID.
4. `POST /api/messaging/push/subscriptions` enregistre endpoint et clés pour le compte et l'établissement courants.
5. Les événements de messagerie persistés déclenchent l'envoi push. Les endpoints expirés (HTTP 404/410) sont supprimés.
6. La désactivation supprime l'abonnement du serveur puis le révoque dans le navigateur.

## Vérification avant production

- Confirmer que les trois variables VAPID sont présentes sur Railway et que la paire publique/privée correspond.
- Vérifier que `https://<domaine-public>/messaging-sw.js` est servi depuis le même domaine que l'application avec un type JavaScript approprié et sans redirection vers une page HTML.
- Depuis deux comptes d'un même établissement, tester un message lorsque le destinataire a l'application en arrière-plan puis fermée.
- Vérifier l'isolation entre établissements, le refus d'une réutilisation d'endpoint par un autre compte et la révocation.
- Tester les notifications de groupe et les messages E2EE : seuls le titre et un texte générique sont envoyés, jamais le texte déchiffré.
- Confirmer les livraisons sur les navigateurs/appareils réellement pris en charge. Les permissions du système, les économies d'énergie et les politiques du fournisseur push peuvent retarder une livraison.

La configuration est considérée active uniquement si `GET /api/messaging/push/config` retourne `enabled: true` et si l'appareil a un abonnement enregistré. Une CI réussie ne remplace pas un test réel sur appareil avec les secrets VAPID de production.
