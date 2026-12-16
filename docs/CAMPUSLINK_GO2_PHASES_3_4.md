# CampusLink — GO 2 : phases 3 et 4

Ce document décrit le périmètre réellement ajouté ou renforcé sur la branche `feat/campuslink-social-rebuild`. Il ne remplace pas les résultats du workflow CI.

## Phase 3 — Stories

### Fonctionnalités
- Création de stories photo et vidéo depuis le fil CampusLink.
- Visionneuse immersive avec progression, passage à la story suivante/précédente et lecture vidéo.
- Expiration logique après 24 heures.
- Audiences : toute la communauté CampusLink, membres du même établissement ou auteur uniquement.
- Enregistrement d’une vue unique par membre et consultation des vues par l’auteur.
- Réactions : J’aime, J’adore et Bravo ; une réaction active par membre et par story.
- Réponses privées entre l’auteur de la story et le membre qui répond, avec notification à l’auteur et marquage comme lue à l’ouverture des réponses.
- Suppression par l’auteur.
- Stories et médias masqués pour les relations bloquées ou les comptes/établissements inactifs.

### Médias et sécurité
- Photos envoyées en binaire, limitées à 8 Mo, avec validation de la signature JPEG/PNG/WEBP côté serveur.
- Vidéos envoyées par le pipeline vidéo CampusLink existant, puis vérifiées côté serveur avant association à une story.
- Les médias sont servis par une route authentifiée, jamais par une URL de stockage publique enregistrée dans l’interface.
- Chaque requête est limitée aux membres actifs ; les stories d’établissement restent limitées à leur établissement.
- Les vues, réactions et réponses sont rattachées à la story et supprimées en cascade lorsque la story est supprimée.

### Routes ajoutées
- `GET /api/social/stories`
- `POST /api/social/stories/photo`
- `POST /api/social/stories` (association d’une vidéo déjà téléversée)
- `GET /api/social/stories/:id/media`
- `POST /api/social/stories/:id/views`
- `GET /api/social/stories/:id/views`
- `POST /api/social/stories/:id/reactions`
- `DELETE /api/social/stories/:id/reactions/me`
- `POST /api/social/stories/:id/replies`
- `GET /api/social/stories/:id/replies`
- `DELETE /api/social/stories/:id`

### Expiration physique
Une story devient invisible dès que `expires_at` est dépassé. Le nettoyage du média et de la ligne en base est déclenché à la lecture du fil Stories, par lots de 100. Si le stockage refuse une suppression, la story reste en base et le nettoyage sera retenté lors d’une lecture ultérieure.

## Phase 4 — Groupes

Les fonctions déjà présentes dans le dépôt ont été conservées et leur modèle de permissions a été étendu.

- Groupes publics et privés.
- Adhésion directe aux groupes publics ; demandes d’adhésion pour les groupes privés, approbation/refus et annulation.
- Invitations directes à des membres actifs de CampusLink, recherche de candidats, acceptation/refus et notification dans CampusLink.\n- Paramètres du groupe : nom, description et visibilité, modifiables par le créateur ou un responsable.\n- Départ du groupe ; le créateur doit transférer la responsabilité avant de partir.
- Publications de groupe : création, modification, suppression, réactions et commentaires.
- Fichiers partagés : téléversement, téléchargement autorisé, retrait par l’auteur ou un responsable.
- Événements : création, modification, annulation et réponses RSVP.
- Pagination des membres, publications, fichiers et événements.
- Permissions contrôlées côté serveur, y compris pour les routes de fichiers et les actions de modération.\n- Journalisation des changements de rôles, des retraits de membres et des modifications de paramètres.

### Rôles de groupe
- **ADMIN** : responsable ; peut gérer les rôles et les membres.
- **MODERATOR** : peut examiner les demandes, modérer les publications, fichiers et événements, et retirer un membre ordinaire. Il ne peut pas promouvoir/démoter les responsables ni retirer un autre responsable.
- **MEMBER** : participe aux publications, fichiers, événements et échanges autorisés.

L’interface expose les contrôles de modération correspondants. Les contrôles d’attribution des rôles restent réservés aux responsables autorisés.

## Migrations et tests
- `0034_campuslink_stories.sql` : stories et vues.
- `0035_campuslink_story_interactions.sql` : réactions et réponses.
- `0036_campuslink_story_audiences.sql` : audiences CampusLink globales, établissement et privé.
- `tests/integration/campuslink_stories.test.ts` : accès non authentifié, création de données de cycle de vie, unicité des vues/réactions et suppression en cascade.

Aucun déploiement de production n’est déclenché par ces changements. Les migrations doivent être appliquées par le processus normal de déploiement avant d’utiliser ces fonctions en production.
