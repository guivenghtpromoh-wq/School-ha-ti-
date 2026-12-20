# Dépendances — fonctions réelles et fonctions non disponibles

Règle appliquée : une fonction sans service réel n’est **jamais** simulée. Elle est visible (pour l’intention de design) avec l’étiquette « Service requis » / « Sèvis obligatwa », désactivée ou expliquée par un message.

## Fonctions réelles branchées (API School Haïti de la plateforme complète)

Le nouveau design (`src/features/messages`) remplace uniquement l’interface de l’ancien `MessagingCenter`. Toute la logique de messagerie de la plateforme complète est conservée et branchée :

| Fonction | Service réel utilisé |
|---|---|
| Messages chiffrés de bout en bout (1:1 et groupes) | Clés E2EE School Haïti, enveloppes chiffrées, `ciphertext/iv/senderPublicKey` |
| Vérification des clés (empreintes, changement de clé, acceptation) | Carte de confiance dans la conversation, envoi et appels bloqués tant que les clés ne sont pas vérifiées |
| Non-lus et confirmations de lecture | `unreadCount` serveur, `POST /conversations/:id/read`, nombre de lecteurs |
| Épingler, archiver, supprimer pour moi | Préférences de conversation serveur |
| Groupes : création, ajout, invitations, rôles, transfert de propriété, retrait, départ | Routes groupes existantes (admin = rôle ADMIN ou créateur ; transfert réservé au créateur) |
| Pièces jointes, photos, vidéos, vocaux | Fichiers chiffrés sur l’appareil avant envoi (`uploadEncryptedAttachment`), déchiffrés à l’ouverture |
| Appels 1:1 | `CallProvider` + signalisation School Haïti |
| Appels de groupe | Signalisation `MSG_CALL_*` + `GroupCallOverlay` |
| Notifications push | `/messaging/push/config`, `/messaging/push/subscriptions`, service worker `/messaging-sw.js` (désactivées si le serveur n’a pas de clés VAPID) |
| Temps réel | WebSocket School Haïti ; relais `NEW_MESSAGE` contrôlé par `authorizeMessageRelay` |

## Dépendances restantes

| ID | Fonction | État actuel | Ce qu’il faut côté serveur |
|---|---|---|---|
| P-1 | Synchronisation des préférences d’affichage entre appareils | API `GET/PUT /api/me/preferences` ajoutée ; le hook charge depuis le serveur et conserve un cache local hors ligne | Valider les tests multi-appareils, la reprise réseau et la cohérence des préférences de conversation |
| D-CALLS | Historique des appels serveur | `GET /api/calls` expose les appels directs et de groupe persistés ; `POST/PATCH /api/calls` enregistrent le cycle de vie des appels directs ; l’écran permet de rappeler un correspondant ou un groupe | Valider appels réels entrant/sortant, fin d’appel, appels de groupe, multi-appareils et cas réseau |
| D-COMM | Communautés multiples | Communauté implicite = l’établissement + annonces | Modèle « communauté » rattaché à `organizationId` |
| D-CLASS | Canaux de classe | Liste réelle des classes ; canal non créé | Création automatique d’un groupe par classe |
| D-STATUS | Statuts éphémères | Visionneuse des annonces réelles ; « Mon statut » désactivé | Service de statuts avec expiration et vues |
| D-MSG | Réactions, modification, suppression pour tous, épinglage de messages | Marqués indisponibles | Édition, suppression logique, réactions, épingles |
| D-MOD | Bloquer / signaler | Marqués dépendances | API de modération |
| D-SESS | Autres appareils / sessions | API existante `GET/DELETE /api/auth/sessions`; écran désormais relié à la liste et à la révocation | Vérifier les parcours multi-appareils et l'invalidation effective des sessions révoquées |
| D-PRES | Présence (« en ligne », « vu à ») | Non affichée | Événements de présence |
| D-FLIP | Changement de caméra | Bascule caméra ajoutée au `CallProvider` via `getUserMedia` et `RTCRtpSender.replaceTrack` ; commande activée dans l’overlay | Vérifier les caméras avant/arrière sur Android et iOS, les permissions et les appareils à caméra unique |
| D-ADD | Ajouter un participant à un appel 1:1 en cours | Indisponible (passer par un appel de groupe) | Transformation d’un appel 1:1 en appel de groupe |
| D-PRIV | Réglages de confidentialité (vu à, photo, groupes) | Visibilité limitée à l’établissement, affichée telle quelle | Champs de confidentialité par utilisateur |
| D-STAR | Messages importants | Marqué dépendance | Stockage des messages favoris |

## Mise en œuvre en cours

- **P-1** : migration `0069_messaging_user_preferences.sql`, table JSONB liée à l’utilisateur et à l’établissement, routes `GET/PUT /api/me/preferences`, validation Zod stricte et filtrage des identifiants de conversation selon les appartenances actives. Le frontend utilise le serveur comme source de synchronisation et conserve un cache local pour le démarrage hors ligne.
- **D-FLIP** : changement de caméra côté WebRTC implémenté ; aucune API métier supplémentaire n’est nécessaire pour cette action locale.
- **D-CALLS** : l’historique serveur rassemble désormais les appels directs et les appels de groupe ; les rappels de groupe utilisent la conversation existante.
- **D-SESS** : routes `GET/DELETE /api/auth/sessions` déjà présentes dans le backend ; l’écran Appareils est maintenant relié à ces routes.
- **Sécurité** : `PATCH /api/conversations/:id/preferences` refuse désormais les membres retirés (`removedAt IS NULL`).

## Observations

1. **Connexion (#114)** : le formulaire envoie `identifier` et accepte « Email ou matricule ».
2. **Relais temps réel (#115)** : porté sur cette branche. `NEW_MESSAGE` n’est relayé que si l’expéditeur et le destinataire sont membres actifs **et non retirés** (`removedAt`) de la conversation, du même établissement, et si le message appartient à l’expéditeur ; seuls des identifiants sont transmis.
3. **Ancien `MessagingCenter.tsx`** : conservé dans le code mais plus monté par `MessagingApp`.
