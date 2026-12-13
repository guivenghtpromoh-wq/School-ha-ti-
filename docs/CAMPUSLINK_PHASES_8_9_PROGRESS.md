# CampusLink — revue des phases 8 et 9

Date : 2026-12-13
Branche : `feat/campuslink-social-rebuild`

## Phase 8 — Notifications

### Ajouts effectués dans cette tranche
- Ajout de `PATCH /social/notifications/read-all`.
- La route exige une session authentifiée et un membre CampusLink actif.
- La mise à jour est limitée aux notifications du compte courant encore non lues.
- L'API retourne le nombre réel de notifications modifiées.
- Le centre de notifications propose maintenant « Tout marquer comme lu » et met à jour l'état local uniquement après succès serveur.
- Les notifications métier existantes pour les événements (création, modification, annulation et RSVP) sont conservées.

### Restant avant clôture
- Pagination serveur du centre de notifications.
- Flux temps réel ou actualisation en arrière-plan avec stratégie de reconnexion.
- Préférences par catégorie et canal.
- Compteur non lu global cohérent dans l'en-tête et la navigation.
- Vérification de la navigation vers chaque ressource liée.
- Rappels d'événements planifiés (liés à la phase 7).

## Phase 9 — Campus Studio

### Ajouts effectués dans cette tranche
- Le texte du compositeur est restauré depuis le stockage local de l'appareil et sauvegardé automatiquement pendant la saisie.
- La clé de stockage est isolée par identifiant de membre; aucun brouillon n'est partagé entre comptes sur le même appareil.
- Si le stockage local est indisponible ou saturé, l'interface affiche une erreur au lieu de prétendre que le brouillon a été sauvegardé.
- Le compositeur existant continue de gérer les formats déjà supportés par le backend; l'éditeur vidéo existant reste accessible.

### Restant avant clôture
- Bibliothèque média persistante côté serveur, avec suppression et métadonnées.
- Brouillons serveur multi-appareils et états de synchronisation.
- Brouillons photo/vidéo avec conservation sécurisée des fichiers sources.
- Gestion complète des brouillons (liste, reprise, renommage, suppression).
- Prévisualisation unifiée avant publication.
- Contrôle d'accès et quotas de stockage pour la bibliothèque.

## Validation
- Modifications poussées sur la branche de travail.
- Revue statique des points modifiés uniquement.
- Aucun test automatisé, typecheck, build, test Android, migration, merge ou déploiement n'a été lancé.
- Les phases 8 et 9 ne sont pas déclarées terminées : les éléments listés dans « Restant avant clôture » doivent être implémentés et validés avant clôture.
