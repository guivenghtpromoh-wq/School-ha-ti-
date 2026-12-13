# CampusLink — bilan des phases 8 à 11

Date : 2026-12-13  
Branche : `feat/campuslink-social-rebuild`

Ce document décrit les modifications effectivement présentes dans la branche et distingue les éléments réalisés des éléments encore bloquants. Une revue statique ne vaut pas validation d'exécution.

## Phase 8 — Notifications

### Présent dans le dépôt
- Centre de notifications paginé par curseur, actions de lecture individuelle et globale.
- Compteur non lu filtré par utilisateur et établissement.
- Actualisation périodique et lors du retour de l'application au premier plan.
- Notifications métier d'événements et de réponses RSVP.
- Préférences de catégorie pour les abonnements, les événements et les réponses aux événements.
- Les catégories désactivées sont exclues du flux et du compteur; les lignes historiques restent conservées.
- Accès aux préférences limité au membre CampusLink actif et à son établissement.

### Encore nécessaire
- Notifications push ou flux temps réel WebSocket/SSE.
- Préférences par canal (push, e-mail, dans l'application) uniquement après configuration réelle des fournisseurs.
- Vérification manuelle des destinations et des comportements de navigation.

**État : implémentation renforcée, phase non clôturée.**

## Phase 9 — Campus Studio

### Présent dans le dépôt
- Brouillon principal synchronisé avec l'API et copie locale de secours.
- Bibliothèque de brouillons persistants avec liste, création, reprise, renommage et suppression.
- Limite serveur de 30 brouillons et de 100 000 caractères par brouillon.
- Contrôle serveur du propriétaire et de l'établissement à chaque opération.
- La reprise restaure le texte et le type de média, sans prétendre restaurer les fichiers sources.

### Encore nécessaire
- Conservation des fichiers photo/vidéo sources dans la bibliothèque et suppression sécurisée associée.
- Prévisualisation unifiée du média avant publication.
- Indicateur de synchronisation explicite et résolution des modifications concurrentes entre appareils.
- Quotas et politique de conservation des médias.

**État : bibliothèque de texte fonctionnelle dans le code, phase non clôturée.**

## Phase 10 — Paramètres et sécurité

### Présent dans le dépôt
- Changement de mot de passe avec vérification de l'ancien mot de passe.
- Révocation des autres sessions après changement de mot de passe.
- Liste des sessions actives sans exposition des empreintes de jeton.
- Révocation individuelle d'une autre session avec protection de la session courante.
- Journalisation d'audit des révocations.

### Encore nécessaire
- MFA utilisateur pour les rôles scolaires : ne pas l'afficher comme disponible tant qu'un parcours de configuration et de récupération compatible avec ces comptes n'est pas implémenté.
- Appareils de confiance et options de récupération de compte adaptées aux comptes scolaires.
- Préférences de confidentialité supplémentaires, définies avec les règles métier exactes avant d'ajouter des contrôles d'interface.

**État : sécurité des mots de passe et sessions présente; phase non clôturée.**

## Phase 11 — Finalisation

### Corrections statiques réalisées
- Styles globaux de focus clavier visibles déjà présents et conservés.
- Respect de `prefers-reduced-motion` pour limiter animations et transitions lorsque l'utilisateur le demande.
- Prise en charge des couleurs système en mode contraste forcé.
- Plan de validation enrichi pour les préférences, le cloisonnement des brouillons et la gestion des sessions.

### Validation encore nécessaire
- Exécuter le contrôle TypeScript, les tests unitaires/intégration et le build.
- Tester les migrations sur une base isolée puis sur une copie représentative.
- Parcourir les écrans sur Android et ordinateur, notamment les tailles étroites, les formulaires, les dialogues et les médias.
- Contrôler les performances réelles, les erreurs réseau, les états vides/chargement/échec et l'accessibilité clavier/lecteur d'écran.
- Corriger les défauts découverts, puis refaire les contrôles.

**État : améliorations statiques présentes; validation de phase non réalisée.**

## Opérations non effectuées
- Aucun test automatisé ni contrôle TypeScript exécuté.
- Aucun build ou test de démarrage serveur exécuté.
- Aucune migration SQL exécutée; la migration 0032 doit être appliquée dans le processus de migration contrôlé avant utilisation de la nouvelle préférence.
- Aucun test sur appareil Android.
- Aucun merge, déploiement ou changement de branche de production.

## Conclusion
Les phases 8 à 10 ont reçu des améliorations fonctionnelles réelles, et une première tranche d'accessibilité de la phase 11 est dans le code. Il serait inexact de déclarer les phases 8 à 11 entièrement terminées : le temps réel des notifications, la persistance des médias Studio, certaines protections de compte et toute la validation d'exécution restent ouverts.
