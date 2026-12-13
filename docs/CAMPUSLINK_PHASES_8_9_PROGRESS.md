# CampusLink — revue des phases 8 et 9

Date : 2026-12-13
Branche : `feat/campuslink-social-rebuild`

## Phase 8 — Notifications

### Ajouts effectués dans cette tranche
- Ajout de `PATCH /social/notifications/read-all`.
- Pagination serveur par curseur stable (date + identifiant), limite bornée et validation des curseurs.
- Chargement progressif de l'historique dans l'interface, sans doublons.
- Actualisation périodique lorsque l'application est visible, avec reprise lors du retour au premier plan.
- Ouverture des destinations de notification uniquement vers des chemins internes à l'application.
- La route exige une session authentifiée et un membre CampusLink actif.
- La mise à jour est limitée aux notifications du compte courant encore non lues.
- L'API retourne le nombre réel de notifications modifiées.
- Le centre de notifications propose maintenant « Tout marquer comme lu » et met à jour l'état local uniquement après succès serveur.
- Les notifications métier existantes pour les événements (création, modification, annulation et RSVP) sont conservées.

### Restant avant clôture
- Flux temps réel poussé (WebSocket/SSE); l'actualisation actuelle est périodique et ne constitue pas du temps réel instantané.
- Préférences par catégorie et canal.
- Compteur non lu global cohérent dans l'en-tête et la navigation.
- Vérification de la navigation vers chaque ressource liée.
- Rappels d'événements planifiés (liés à la phase 7).

## Phase 9 — Campus Studio

### Ajouts effectués dans cette tranche
- Le texte du compositeur est restauré depuis le stockage local et depuis une API serveur authentifiée.
- Sauvegarde automatique différée côté serveur, avec une copie locale de secours.
- Une table dédiée conserve un brouillon privé par membre, rattaché à son établissement; les lectures, écritures et suppressions sont limitées au membre connecté.
- Migration SQL ajoutée pour créer cette table sans données de démonstration.
- La clé de stockage local reste isolée par identifiant de membre; aucun brouillon local n'est partagé entre comptes sur le même appareil.
- Si le stockage local est indisponible ou saturé, l'interface affiche une erreur au lieu de prétendre que le brouillon a été sauvegardé.
- Le compositeur existant continue de gérer les formats déjà supportés par le backend; l'éditeur vidéo existant reste accessible.

### Restant avant clôture
- Bibliothèque média persistante côté serveur, avec suppression et métadonnées.
- Liste de plusieurs brouillons, renommage, reprise et suppression depuis une bibliothèque Studio.
- Brouillons photo/vidéo avec conservation sécurisée des fichiers sources et synchronisation multi-appareils.
- Indicateur visible de l'état de synchronisation et gestion des conflits entre appareils.
- Gestion complète des brouillons (liste, reprise, renommage, suppression).
- Prévisualisation unifiée avant publication.
- Contrôle d'accès et quotas de stockage pour la bibliothèque.

## Validation
- Modifications poussées sur la branche de travail.
- Revue statique des blocs modifiés uniquement; aucune validation d'exécution n'a été effectuée.
- Fichiers concernés : `src/server/routes.ts`, `src/db/schema.ts`, `src/components/social/CampusLinkApp.tsx`, `migrations/0030_campuslink_studio_drafts.sql`.
- Aucun test automatisé, typecheck, build, test Android, migration, merge ou déploiement n'a été lancé.
- Les phases 8 et 9 ne sont pas déclarées terminées : les éléments listés dans « Restant avant clôture » doivent être implémentés et validés avant clôture.


## Mise à jour — compteur global de notifications
- Ajout de `GET /social/notifications/unread-count`, protégé par authentification et appartenance active à CampusLink.
- Le comptage est limité au membre et à son établissement, sans exposer les notifications d'un autre compte ou tenant.
- La liste paginée des notifications est également explicitement filtrée par établissement.
- Le compteur est affiché dans l'en-tête et dans la navigation latérale, actualisé au chargement et lors des rafraîchissements périodiques/retours au premier plan.
- Les actions de lecture individuelle et globale mettent à jour le compteur local après succès de l'API.
- Cette amélioration ne fournit pas encore un flux push temps réel; la synchronisation reste périodique.


## Mise à jour — tranche de travail suivante (2026-12-13)

### Phase 8 — corrections de cloisonnement
- La lecture individuelle d'une notification vérifie maintenant le compte ET l'établissement propriétaire.
- « Tout marquer comme lu » est maintenant limité au compte ET à l'établissement courant.
- Le flux périodique reste la seule synchronisation confirmée; aucun WebSocket/SSE ni push n'est déclaré.

### Phase 9 — bibliothèque de brouillons enregistrés
- Ajout d'une table séparée `campuslink_studio_saved_drafts`; le brouillon automatique du compositeur existant est conservé pour compatibilité.
- API privée de liste, création, modification du titre/contenu/type et suppression; toutes les opérations vérifient l'appartenance CampusLink et filtrent par propriétaire + établissement.
- Limite applicative de 30 brouillons par membre; contenu limité à 100 000 caractères et titre à 80 caractères.
- Interface Studio ajoutée pour enregistrer, reprendre et supprimer des brouillons.
- Les fichiers sources photo/vidéo ne sont pas encore archivés dans cette bibliothèque. À la reprise, ils doivent être sélectionnés de nouveau; aucun stockage média persistant n'est revendiqué.
- Migration `0031_campuslink_studio_saved_drafts.sql` créée mais NON exécutée.

### Phases 10 et 11 — état réel
- Un écran « Sécurité » est ajouté à CampusLink pour changer le mot de passe via l'API School Haïti existante. Le serveur vérifie le mot de passe actuel et révoque les sessions précédentes.
- Cela ne constitue pas une page complète de paramètres : gestion des appareils/sessions, préférences de notification, réglages de confidentialité centralisés et MFA pour les comptes scolaires restent à examiner/implémenter selon les capacités réelles de l'authentification.
- Aucune validation d'accessibilité, de performance ou de compatibilité multi-appareils n'a été exécutée. La phase 11 reste ouverte.

### État de validation
- Modifications poussées sur `feat/campuslink-social-rebuild`.
- Revue statique des changements et lecture des fichiers GitHub uniquement.
- Aucun test automatisé, typecheck, build, test Android, migration SQL, merge ou déploiement n'a été lancé.
- Les phases 8, 9, 10 et 11 ne sont pas déclarées terminées.


## Mise à jour — gestion des sessions (2026-12-13)

### Phase 10 — sécurité des sessions
- Ajout de `GET /auth/sessions` : liste les sessions actives de l'utilisateur authentifié, limitées à son compte et à son périmètre (établissement pour SCHOOL, identité plateforme pour PLATFORM).
- Les jetons et leurs empreintes ne sont jamais renvoyés au client; seul un indicateur `isCurrent` est calculé côté serveur.
- Ajout de `DELETE /auth/sessions/:id` : révocation d'une autre session du même utilisateur; la session courante ne peut pas être supprimée par cette route.
- Ajout dans l'écran Sécurité d'une liste des sessions, de l'identification de l'appareil courant et d'une action de révocation des autres sessions.
- L'audit enregistre la révocation d'une session.
- La gestion des préférences de confidentialité, des notifications par catégorie, des appareils de confiance et du MFA utilisateur reste à traiter; aucune couverture complète de ces sujets n'est revendiquée.

### Validation de cette tranche
- Lecture de la branche et des fonctions d'authentification serveur; vérification statique de la présence des nouvelles routes et de l'interface.
- Aucun test automatisé, typecheck, build, test appareil, migration SQL, merge ou déploiement n'a été lancé.


## Mise à jour — préférences et bibliothèque Studio (2026-12-13)

### Phase 8 — préférences de notification
- Ajout de la table `campuslink_notification_preferences`, isolée par membre et établissement.
- Ajout de `GET /social/notifications/preferences` et `PATCH /social/notifications/preferences`.
- Les préférences permettent de masquer les notifications de nouveaux abonnés, d'événements et de réponses aux événements.
- Les catégories désactivées sont exclues de la liste et du compteur non lu; les notifications en base ne sont pas supprimées.
- Les routes valident le membre actif, le périmètre institutionnel et la liste fermée des types autorisés.
- L'interface permet de modifier ces catégories depuis le centre de notifications.

### Phase 9 — bibliothèque Studio
- Ajout du renommage d'un brouillon depuis la bibliothèque, via la route PATCH existante.
- La liste conserve les actions de reprise et de suppression; le serveur garde le propriétaire et l'établissement comme contraintes de chaque opération.

### Limites non clôturées
- Pas de livraison push/WebSocket/SSE ni de préférences par canal.
- Les médias photo/vidéo sources ne sont toujours pas archivés dans la bibliothèque de brouillons; l'utilisateur doit les sélectionner de nouveau à la reprise.
- Pas de synchronisation multi-appareils avec résolution de conflits ni de prévisualisation média unifiée.
- La migration `0032_campuslink_notification_preferences.sql` est ajoutée au dépôt, mais n'a pas été exécutée.
- Aucun test automatisé, typecheck, build, test Android, merge ou déploiement n'a été lancé.
