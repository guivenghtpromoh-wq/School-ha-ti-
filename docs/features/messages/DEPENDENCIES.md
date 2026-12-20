# Dépendances — fonctions non disponibles côté serveur

Règle appliquée : une fonction sans service réel n’est **jamais** simulée. Elle est visible (pour l’intention de design) avec l’étiquette « Service requis » / « Sèvis obligatwa », désactivée ou expliquée par un message.

| ID | Fonction | État actuel | Ce qu’il faut côté serveur |
|---|---|---|---|
| P-1 | Synchronisation des préférences entre appareils | Préférences enregistrées **par compte** dans `localStorage` (`shm:prefs:v1:<userId>`) : thème, taille du texte, épingles, favoris, archives, listes, sourdine, notifications | Route `GET/PUT /api/me/preferences` (JSON par utilisateur) |
| D-READ | Confirmations de lecture (double coche bleue), compteur non lus serveur | Non-lus calculés localement (dernier message vu sur l’appareil) ; coche simple = envoyé | Route `POST /api/conversations/:id/read` mettant `isRead` à jour + événement temps réel |
| D-CALLS | Historique des appels serveur | Historique des appels **passés sur cet appareil** (`shm:calls:v1:<userId>`) | Route `GET /api/calls` (la table d’appels existe mais n’est pas exposée) |
| D-GROUPS | Création / gestion de groupes, rôles, invitations, départ, suppression | Groupes existants affichés (membres, rôles School Haïti) ; actions marquées dépendances | Routes CRUD groupes + membres + rôles, contrôlées par établissement |
| D-COMM | Communautés multiples | Communauté implicite = l’établissement + annonces (`/api/social/posts`) | Modèle « communauté » rattaché à `organizationId` |
| D-CLASS | Canaux de classe | Liste réelle des classes (`/api/classes`) ; canal non créé | Création automatique d’un groupe par classe |
| D-STATUS | Statuts éphémères (photo / vidéo / texte, 24 h, vues) | « Mon statut » désactivé ; la visionneuse plein écran lit les **annonces réelles** de l’établissement | Service de statuts avec expiration et liste des vues |
| D-MSG | Réactions, modification, suppression pour tous, épinglage de messages | Actions visibles dans le menu, marquées indisponibles | Champs/route d’édition, suppression logique, réactions, épingles |
| D-MEDIA | Photos, vidéos, vocaux, envoi de fichiers par tous les rôles | Pièces jointes = documents School Haïti existants (`/api/documents/<id>/download`, contrôle d’accès serveur) | Upload de médias chiffrés pour tous les rôles + enregistrement vocal |
| D-MOD | Bloquer / signaler | Visibles, marqués dépendances | API de modération |
| D-SESS | Liste des autres appareils / sessions | Cet appareil uniquement | Route de lecture/révocation de `sessions` pour l’utilisateur |
| D-PUSH | Notifications push | Permission navigateur réelle + préférences ; pas d’envoi push | Service Web Push / FCM / APNs |
| D-PRES | Présence (« en ligne », « vu à ») | Non affichée | Événements de présence via la signalisation |
| D-FLIP | Changement de caméra | Bouton désactivé | `RTCRtpSender.replaceTrack` dans `CallProvider` |
| D-GCALL | Appels de groupe / ajout de participant | Bouton désactivé | SFU ou maillage multi-pairs |
| D-PRIV | Réglages de confidentialité (vu à, photo, groupes) | Valeur réelle affichée : visibilité limitée à l’établissement | Champs de confidentialité par utilisateur |
| D-STAR | Messages importants | Marqué dépendance | Stockage des messages favoris |

## Observations hors périmètre (non modifiées)

1. **Formulaire de connexion** : `AuthScreen.tsx` envoie `email`, alors que `/api/auth/login` attend `identifier` (`loginSchema`). La connexion par le formulaire échoue (ZodError) ; la connexion via l’API avec `identifier` fonctionne. À corriger séparément (mission : ne pas toucher à l’authentification).
2. **Relais temps réel** : l’événement `NEW_MESSAGE` est relayé sans vérifier que le destinataire appartient au même établissement que l’émetteur. Le contenu reste chiffré et l’interface ne fait que recharger la conversation via l’API (qui contrôle l’accès), mais un contrôle serveur est recommandé.
3. **Ancien `MessagingCenter.tsx`** (conservé, plus importé) : envoyait un champ `content` en clair au lieu de `ciphertext/iv`, omettait `senderPublicKey`, lisait des champs `peerName`/`peerPublicKey` inexistants. La refonte n’envoie jamais de texte en clair.
