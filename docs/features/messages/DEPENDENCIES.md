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
| P-1 | Synchronisation des préférences d’affichage entre appareils | API `GET/PUT /api/me/preferences` ajoutée ; le hook charge depuis le serveur et conserve un cache local hors ligne ; test avec une seconde session du même compte | Valider la reprise réseau et la cohérence des préférences de conversation sur appareils réels |
| D-CALLS | Historique des appels serveur | `GET /api/calls` expose les appels directs et de groupe persistés ; `POST/PATCH /api/calls` enregistrent le cycle de vie des appels directs ; l’écran permet de rappeler un correspondant ou un groupe | Valider appels réels entrant/sortant, fin d’appel, appels de groupe, multi-appareils et cas réseau |
| D-COMM | Communautés multiples | Migration 0075 ; API tenant-scopée CRUD, association/désassociation de groupes et audit ; interface mobile FR/HT pour créer, modifier, supprimer les communautés et gérer les groupes associés ; tests d’isolation inter-établissements | Vérifier les parcours multi-appareils et ajouter les invitations ciblées si le besoin métier est confirmé |
| D-CLASS | Canaux de classe | API `GET /messaging/class-channels` provisionne une conversation par classe, avec membres issus des inscriptions élèves, affectations enseignants et liens tuteurs ; interface ouvre le canal | Compléter les tests des classes avec gros effectifs et les règles de rotation annuelle |
| D-STATUS | Statuts éphémères | Texte/photo/vidéo E2EE : enveloppe distincte par destinataire, audience `everyone/contacts/nobody`, blocages exclus, média chiffré avant stockage privé, enveloppes média vérifiées contre les destinataires, expiration 24 h, worker serveur de suppression toutes les 60 s, vues idempotentes, notifications temps réel création/suppression/vue/média, actualisation automatique du fil et des vues, interface de publication/lecture ; tests d’isolation et d’expiration | Certifier upload/download sur le stockage de production et Android/iOS |
| D-MSG | Réactions, modification, suppression pour tous, épinglage de messages | Réactions (0070), épingles (0071), suppression pour tous et édition chiffrée (0074) : APIs persistantes et actions branchées ; épingles et favoris vérifiés depuis une seconde session du même compte | Vérifier la propagation temps réel et les parcours d’édition/suppression sur appareils réels |
| D-MOD | Bloquer / signaler | API tenant-scopée, file de signalements réservée à la Direction, filtres OPEN/REVIEWING/RESOLVED/DISMISSED/ALL, historique des décisions et recours unique par l’auteur du signalement, journalisés et isolés par établissement | Tests multi-appareils et audit de sécurité global |
| D-SESS | Autres appareils / sessions | API existante `GET/DELETE /api/auth/sessions`; écran désormais relié à la liste et à la révocation | Vérifier les parcours multi-appareils et l'invalidation effective des sessions révoquées |
| D-PRES | Présence (« en ligne », « vu à ») | Heartbeat Redis existant, timestamp de dernière activité conservé 90 jours, API de présence limitée aux interlocuteurs d’une conversation directe et affichage dans l’en-tête de conversation avec respect du réglage « personne » | Valider heartbeat multi-onglets/appareils, nettoyage et cohérence du dernier vu en environnement réel |
| D-FLIP | Changement de caméra | Bascule caméra ajoutée au `CallProvider` via `getUserMedia` et `RTCRtpSender.replaceTrack` ; commande activée dans l’overlay | Vérifier les caméras avant/arrière sur Android et iOS, les permissions et les appareils à caméra unique |
| D-ADD | Ajouter un participant à un appel 1:1 en cours | Action activée : recherche d’un contact avec clé E2EE, création d’un groupe sécurisé incluant les deux participants actuels et le nouveau membre, fin de l’appel P2P puis lancement de l’appel de groupe mesh existant ; le serveur persiste et diffuse l’invitation push/temps réel ; test d’intégration de la création du groupe | Vérifier la transition, la réception des invitations et la reconnexion audio/vidéo sur Android/iOS réels ; ce parcours convertit l’appel et implique une brève reconnexion |
| D-PRIV | Réglages de confidentialité (vu à, photo, groupes, statuts) | Réglages persistés ; présence, photos de profil dans les profils, recherches, listes de conversations, réponses de création de groupes/directs et blocages ; invitations aux groupes et audience des statuts respectent everyone/contacts/nobody ; réponses privées en `Cache-Control: private, no-store` ; tests de visibilité ajoutés | Auditer les autres surfaces de profil et les intégrations publiques de photos |
| D-STAR | Messages importants / favoris synchronisés | Stockage serveur par utilisateur + API GET/PUT/DELETE (migration 0072) ; notifications temps réel ajoutées et l’écran Messages importants recharge la liste lors des événements reçus ; tests multi-session | API et signaux Redis synchronisent les favoris entre sessions d'un même compte ; tests d'une seconde session ; valider les abonnements multi-appareils réels et les aperçus après déchiffrement |

## Mise en œuvre en cours

- **P-1** : migration `0069_messaging_user_preferences.sql`, table JSONB liée à l’utilisateur et à l’établissement, routes `GET/PUT /api/me/preferences`, validation Zod stricte et filtrage des identifiants de conversation selon les appartenances actives. Le frontend utilise le serveur comme source de synchronisation et conserve un cache local pour le démarrage hors ligne.
- **D-FLIP** : changement de caméra côté WebRTC implémenté ; aucune API métier supplémentaire n’est nécessaire pour cette action locale.
- **D-CALLS** : l’historique serveur rassemble désormais les appels directs et les appels de groupe ; les rappels de groupe utilisent la conversation existante.
- **D-SESS** : routes `GET/DELETE /api/auth/sessions` déjà présentes dans le backend ; l’écran Appareils est maintenant relié à ces routes.
- **D-STATUS** : migrations `0077_messaging_e2ee_statuses.sql` et `0078_messaging_status_media.sql`, enveloppes E2EE distinctes par destinataire, audience calculée selon `status` privacy et les contacts directs actifs, exclusions bilatérales des blocages, médias photo/vidéo chiffrés côté client, contrôle serveur de correspondance des enveloppes média, vues uniques et consultation de la liste des vues. Les statuts expirent à 24 h ; `processExpiredMessagingStatuses` est lancé au démarrage puis toutes les 60 secondes et le GET des statuts effectue aussi un nettoyage opportuniste. Le backend ne reçoit jamais le texte ni les médias en clair.
- **Réactions D-MSG (première tranche)** : migration `0070_messaging_message_reactions.sql`, table indexée par message/utilisateur, routes GET/PUT/DELETE tenant-scopées, validation d’une liste fermée de réactions, et barre de réactions reliée à l’API. Le texte chiffré E2EE n’est ni lu ni modifié. Test d’intégration couvrant membre autorisé, validation, suppression et refus inter-tenant.
- **Épinglage D-MSG** : migration `0071_messaging_message_pins.sql`, routes tenant-scopées pour lister/épingler/désépingler et action du menu de message reliée ; test de lecture depuis une seconde session du même compte. Le contenu E2EE reste inchangé.
- **Suppression pour tous D-MSG** : migration `0074_messaging_message_tombstones.sql`, suppression logique réservée à l’expéditeur et aux membres actifs du même établissement, tombstone visible dans la conversation, pièces jointes retirées de l’accès et placées dans l’outbox de suppression, réactions/épingles nettoyées, signal temps réel `MESSAGE_DELETED` envoyé aux membres actifs.
- **Édition D-MSG** : même migration, le client chiffre un nouvel enveloppe E2EE avant `PATCH /messages/:id`; le serveur ne reçoit et ne remplace que `ciphertext`, `iv` et `senderPublicKey`, vérifie l’expéditeur/membre/tenant, date `editedAt` et diffuse `MESSAGE_EDITED` sans déchiffrer le contenu.
- **Favoris D-STAR** : migration `0072_messaging_starred_messages.sql`, favoris persistants par utilisateur, API synchronisable entre appareils et action « Ajouter aux favoris » dans le menu du message. L’écran Messages importants est relié à la liste serveur ; les notifications Redis déclenchent le rafraîchissement ; le test vérifie la lecture depuis une seconde session. Les aperçus ne montrent le texte que si la conversation est déjà déchiffrée sur cet appareil.
- **Sécurité** : `PATCH /api/conversations/:id/preferences` refuse désormais les membres retirés (`removedAt IS NULL`).

## Observations

1. **Connexion (#114)** : le formulaire envoie `identifier` et accepte « Email ou matricule ».
2. **Relais temps réel (#115)** : porté sur cette branche. `NEW_MESSAGE` n’est relayé que si l’expéditeur et le destinataire sont membres actifs **et non retirés** (`removedAt`) de la conversation, du même établissement, et si le message appartient à l’expéditeur ; seuls des identifiants sont transmis.
3. **Ancien `MessagingCenter.tsx`** : conservé dans le code mais plus monté par `MessagingApp`.


## Périmètre encore bloquant avant clôture

- **D-STATUS** : migrations `0077`/`0078` ; texte, photos et vidéos chiffrés côté client avec enveloppes par destinataire, audience contrôlée par confidentialité et blocages, upload/download privé, vues idempotentes, expiration 24 h et suppression serveur périodique. Les notifications temps réel actualisent les statuts, les médias prêts et les compteurs de vues. Reste à certifier le stockage de production et les appareils Android/iOS ; le serveur ne déchiffre aucun contenu.
- **D-MOD** : la Direction dispose maintenant des filtres par état, de la vue historique (100 derniers signalements maximum) et des actions de prise en charge, résolution et rejet. L’auteur peut consulter ses signalements et déposer un recours unique après une décision de clôture ; le recours est visible par la Direction et journalisé.
- **D-ADD** : le bouton actif convertit désormais l'appel individuel en un nouveau groupe E2EE contenant l'appelant, le correspondant et le contact choisi. L'ancien appel P2P se termine, puis le service d'appel de groupe mesh démarre et notifie les deux autres membres. Il y a une courte reconnexion ; aucune fausse négociation multi-pairs n'est prétendue. Le parcours doit encore être certifié sur appareils réels.
- **D-COMM** : la Direction peut désormais créer, modifier et supprimer les communautés, associer ou retirer des groupes existants sans supprimer leurs conversations, avec journalisation des changements et isolation stricte par établissement. L’interface utilise des panneaux intégrés au lieu des invites navigateur.
- **D-CLASS** : le provisionnement automatique est en place ; valider les changements d'inscription, de classe et d'affectation pour synchroniser le roster dans les canaux déjà créés.
- **Tests globaux** : la suite complète a dépassé la limite d'exécution locale pendant `platform_bootstrap.test.ts` avec avertissements `ERR_ERL_DOUBLE_COUNT`; les tests ciblés de messagerie passent.
