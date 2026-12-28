# Messagerie — audit d’intégration fonctionnelle

Date de l’audit : 2026-12-27  
Branche de travail : `feat/messaging-functional-integration`  
Branche de base : `feat/school-haiti-complete-platform`  
Périmètre : messagerie School Haïti uniquement.

## 1. Règles de périmètre

- Conserver l’interface actuelle et ses parcours.
- Ne pas refaire les couleurs, la navigation, les écrans ou la mise en page.
- Ajouter uniquement les commandes strictement nécessaires à une fonction absente, notamment la modification de la photo de profil.
- Ne pas modifier les autres espaces School Haïti.
- Conserver l’authentification School Haïti, les permissions serveur, l’isolation par établissement et le chiffrement E2EE.
- Aucun déploiement, aucune fusion et aucune modification de production dans ce chantier.

## 2. Architecture constatée

- Entrée : `src/messaging/MessagingApp.tsx`, qui monte `src/features/messages/MessagesApp.tsx`.
- Données et actions : `src/features/messages/hooks/useMessagesData.tsx`.
- Fil de discussion : `src/features/messages/hooks/useConversation.ts`.
- Client API : `src/api/client.ts`, qui envoie les requêtes vers `/api` avec les cookies de session et le jeton CSRF.
- Backend : `src/server/routes.ts`.
- Temps réel : socket de signalisation partagé via `CallProvider`, avec événements de messagerie relayés par Redis.
- Présence : heartbeat Redis dans `src/server/signaling.ts`.

Le code n’indique donc pas une messagerie entièrement sans backend : les routes et les appels frontend existent déjà. Il faut maintenant vérifier leur fonctionnement bout en bout et les écarts entre le code, la configuration des services et l’expérience réelle.

## 3. Constatations vérifiées dans le code

### 3.1 Envoi et réception des messages

- Le client chiffre le contenu avant l’envoi et transmet `ciphertext`, `iv` et `senderPublicKey`.
- `POST /api/conversations/:id/messages` persiste le message après vérification du compte, de l’établissement, de l’appartenance à la conversation et de la clé publique.
- Le backend prépare les notifications des autres membres et le relais temps réel `NEW_MESSAGE`.
- Le client destinataire écoute `NEW_MESSAGE`, recharge l’aperçu, puis le fil recharge les messages depuis l’API.
- Un mécanisme de polling de secours est présent : 15 secondes lorsque le canal temps réel est fermé, 60 secondes lorsqu’il est ouvert.
- La lecture et les confirmations de lecture utilisent `POST /api/conversations/:id/read`.

**À reproduire en test réel :** deux comptes distincts du même établissement, deux sessions, envoi dans les deux sens, fermeture/réouverture du fil, reconnexion réseau et vérification que le destinataire déchiffre le contenu. Le code seul ne prouve pas que la configuration WebSocket/Redis du service actuellement utilisé est correcte.

### 3.2 Statuts

- Le frontend appelle `GET /api/messaging/statuses` et `GET /api/messaging/statuses/audience`.
- Les statuts textuels sont chiffrés côté client avant `POST /api/messaging/statuses`.
- Les photos et vidéos sont chiffrées avant leur téléversement vers `POST /api/messaging/statuses/:id/media`.
- Le backend vérifie l’audience autorisée, les enveloppes par destinataire et l’établissement.
- Les statuts expirent après 24 heures et un traitement serveur supprime les éléments expirés.
- Les événements temps réel de création, suppression, média prêt et consultation sont traités côté client.

**À valider :** publication et lecture entre deux comptes, affichage du texte, média, audience, vues, suppression, expiration, et stockage privé réellement configuré. La disponibilité de la configuration de stockage en production n’est pas certifiée par cet audit statique.

### 3.3 Profil et photo

- L’écran « Vous » de la messagerie affiche le nom, le rôle, l’établissement et la photo actuelle, mais ne propose aucun bouton pour modifier la photo. Il affiche le texte indiquant que le profil est géré par l’établissement.
- Le backend contient deux enregistrements de route `GET /api/auth/profile` et deux enregistrements `PUT /api/auth/profile` dans `src/server/routes.ts`.
- Le premier gestionnaire `PUT` est enregistré avant le second. Il ne traite pas `avatarData`. Le second gestionnaire, qui contient le téléversement de l’avatar, est donc masqué par la première route Express.
- Le test `tests/integration/profile_self_service.test.ts` vérifie les champs personnels et leur synchronisation avec les dossiers élève/personnel, mais ne vérifie pas le téléversement ni la restitution d’une photo.

<badge color="danger">Anomalie confirmée</badge> Le parcours actuel de modification de la photo n’est pas raccordé à l’écran et la route backend prévue pour l’avatar est masquée par une route dupliquée. La correction devra unifier les gestionnaires et ajouter un contrôle discret sur l’avatar existant, sans refonte de l’écran.

## 4. Plan de travail — cinq phases dans un seul PR

1. **Audit et configuration** — cartographier les routes, événements, variables et services nécessaires ; ajouter les tests de contrat qui manquent.
2. **Messages persistants** — corriger et tester l’envoi, la réception, l’historique, les pièces jointes et les erreurs de synchronisation.
3. **Temps réel** — fiabiliser la connexion WebSocket/Redis, le polling de secours, les accusés de lecture, les non-lus et la présence.
4. **Profils et statuts** — réparer le parcours photo, vérifier la synchronisation du profil et certifier les statuts texte/photo/vidéo.
5. **Validation finale** — tests multi-comptes et multi-rôles, isolation entre établissements, tests mobiles, typecheck, tests backend/frontend et build.

Chaque phase devra être vérifiée avant d’être déclarée terminée. Les cinq phases resteront dans la même branche et le même PR.

## 5. Phase 3 — temps réel : implémentation et validation

- La présence Redis est désormais conçue comme un bail par connexion WebSocket/appareil, avec expiration et renouvellement à chaque réponse `pong`. La fermeture d’un appareil retire uniquement son propre bail ; les autres appareils et instances continuent de maintenir l’utilisateur en ligne.
- Le serveur renouvelle le bail toutes les 30 secondes via le heartbeat WebSocket ; le bail Redis expire après 60 secondes en l’absence de renouvellement.
- Le client resynchronise conversations, invitations et notifications à la reconnexion et au retour au premier plan. Le polling existant reste le mécanisme de secours.
- En cas d’échec de l’API de lecture, le compteur non lu est restauré au lieu de rester masqué.
- Le Pub/Sub WebSocket exige une connexion Redis native `REDIS_URL` (`redis://` ou `rediss://`). Upstash REST seul ne fournit pas de souscription Redis persistante ; `validateEnvironment()` refuse le démarrage en production si cette connexion manque.

### Validation Phase 3

- Tests unitaires de signalisation : présence heartbeat, renouvellement de bail uniquement pour une socket active, déconnexion d’un appareil sans déconnecter les autres, et notifications de messages.
- Tests d’autorisation du relais : destinataire actif et membre de la conversation, rejet des comptes d’un autre établissement, des membres retirés, des comptes inactifs et des identifiants usurpés.
- CI School Haïti : réussite sur le commit `69efab5d026b43fe15fda9f210d4849fb8f0ed20`.
- Analyse de sécurité historique : réussite sur le même commit.

## 6. Phase 4 — profils et statuts : implémentation et validation

- Les gestionnaires dupliqués `GET /auth/profile` et `PUT /auth/profile` ont été supprimés au profit d’un seul parcours de lecture et de mise à jour.
- Le gestionnaire unique accepte `avatarData`, valide les images PNG/JPEG/WEBP et limite la photo à 1,5 Mo avant de l’envoyer au stockage privé de l’établissement.
- L’écran Profil conserve sa disposition ; un contrôle discret « Modifier la photo » est placé sous l’avatar. Après l’enregistrement, `refreshUser()` actualise l’avatar depuis la session School Haïti.
- Tests de profil : rôles scolaires, mise à jour et relecture de la photo, rejet d’un format non autorisé.
- Tests de statuts : enveloppes E2EE par destinataire, audience et confidentialité, consultation, expiration, suppression, téléversement et téléchargement de médias chiffrés PHOTO et VIDEO, rejet des enveloppes incompatibles et isolation inter-établissements.
- CI School Haïti et analyse de sécurité historique : réussite sur le commit `a035a7d2fd44ec0c75a282a13faaa90a04c03d6e`.

## 7. Phase 5 — validation finale automatisée

Validation effectuée sur le commit `b15626fa78eff4a2a21ce56565fe2cde616218c9` :

- CI School Haïti : réussite.
- Analyse historique des secrets : réussite.
- TypeScript : réussite.
- Suite complète des tests automatisés : réussite.
- Build frontend : réussite.
- Build du conteneur persistant de production : réussite.
- Validation de la chaîne de migrations PostgreSQL 16 : réussite.
- Audit des dépendances, licences et vulnérabilités : réussite.
- Tests d’intégration : comptes de plusieurs établissements, membre extérieur à une conversation, accès refusé hors établissement, préférences individuelles, reçus de lecture, profils et médias de statuts.
- Tests multi-rôles : profils et parcours utilisateur Direction/Professeur/élève selon les fixtures existantes.
- Tests responsive : breakpoints compacts, tablette et desktop couverts par les tests UI.

La validation automatisée de la Phase 5 est terminée. Elle confirme le comportement du code et des tests dans l’environnement CI ; elle ne remplace pas une recette sur les services réels et sur appareils Android physiques.

## 8. Vérifications externes non certifiées

- Livraison réelle entre deux comptes connectés sur les services déployés.
- Connexion WebSocket via le proxy Cloudflare vers Railway et reprise après coupure.
- Configuration Redis et persistance des événements inter-instances sur l’environnement réellement déployé.
- Téléversement et téléchargement des pièces jointes sur le stockage privé de production.
- Parcours réel de la messagerie et des statuts sur Android, avec deux comptes et deux appareils.

Ces vérifications nécessitent un environnement de recette autorisé, les services réellement configurés et deux comptes de test dédiés. Aucun déploiement ni aucune donnée fictive n’ont été créés pour ce PR.
