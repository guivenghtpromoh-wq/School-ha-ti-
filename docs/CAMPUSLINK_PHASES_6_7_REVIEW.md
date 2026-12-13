# CampusLink — revue technique des phases 6 et 7

Date : 2026-12-13  
Branche : `feat/campuslink-social-rebuild`  
Base vérifiée : `eb1796f882dfa46af91a5994931c458dcf6ac0a5`

Cette revue est une photographie statique du dépôt. Elle ne constitue pas une clôture des phases 6 et 7 et ne prétend pas que les parcours ont été validés en exécution.

## Phase 6 — Campus Clips

### Fonctionnalités déjà présentes
- Flux vertical dédié aux publications vidéo, avec défilement par accrochage.
- Lecteur HTML vidéo avec contrôles natifs, lecture en ligne et chargement des métadonnées.
- Actions existantes de réaction, commentaires, signalement et téléchargement.
- Téléversement MP4/WebM par proxy API authentifié, avec plafond serveur de 100 Mo.
- Contrôle serveur du membre CampusLink actif, du type MIME, de la signature de fichier, de la taille et du stockage privé.
- Création du post vidéo après confirmation que l'objet existe dans le stockage.
- Livraison du média via URL signée de courte durée après contrôle du post actif, de l'établissement actif et des blocages.
- Éditeur local pouvant assembler jusqu'à cinq séquences, couper les points d'entrée/sortie et exporter un WebM de 90 secondes maximum.
- La recherche et les recommandations de vidéos réutilisent les publications vidéo réelles du système Découvrir.

### Lacunes qui empêchent la clôture
- Aucun transcodage serveur ni profil de sortie normalisé n'est présent dans le parcours vérifié.
- Aucun streaming adaptatif HLS/DASH ni génération de miniatures dédiée n'a été confirmé.
- Le téléversement est un POST monolithique, sans reprise par morceaux ni reprise après interruption.
- L'éditeur dépend de MediaRecorder, Canvas captureStream et Web Audio; sa compatibilité Android réelle n'a pas été vérifiée.
- Le flux Clips réutilise le classement et les résultats de publications; il n'existe pas encore de moteur de recommandation vidéo dédié ni de signaux de visionnage vérifiés.
- Le stockage S3/Filebase et ses règles CORS/production ne sont pas validés dans cette revue.
- Aucun build, test automatisé, test mobile ou test de lecture réel n'a été lancé.

### Décision
Phase 6 reste **en cours**. Le socle de publication/lecture est présent, mais le traitement média, la reprise d'envoi et la validation sur appareils ne peuvent pas être déclarés terminés.

## Phase 7 — Événements

### Fonctionnalités déjà présentes
- Modèle `group_events` et table `group_event_rsvps`.
- Création, modification et annulation d'événements dans une communauté.
- Fuseau horaire, lieu, description, dates de début et de fin.
- Réponses GOING, INTERESTED et NOT_GOING, avec compteurs calculés depuis la base.
- Pagination par curseur des événements d'une communauté.
- Contrôles de membre actif, d'appartenance à la communauté et de rôle pour modifier/annuler un événement.
- Recherche des événements de communautés via Découvrir.

### Lacunes qui empêchent la clôture
- Le périmètre est actuellement lié à une communauté : aucun calendrier global CampusLink permettant de parcourir ensemble les événements autorisés de plusieurs établissements/communautés n'a été confirmé.
- Aucun calendrier mensuel/hebdomadaire global avec filtres et navigation par date n'est livré.
- Les rappels automatiques avant événement ne sont pas implémentés; aucun ordonnanceur ou mécanisme fiable de livraison différée n'a été vérifié.
- Aucun mécanisme de capacité, liste d'attente ou fermeture des inscriptions n'est présent dans le modèle vérifié.
- Les notifications d'événement ne sont pas générées de manière systématique par les opérations métier.
- Le journal Drizzle actuellement lu ne référence que les entrées 0012 à 0017, alors que le schéma contient déjà les tables communautaires. Aucune migration supplémentaire ne doit être créée avant réconciliation complète de l'historique réel et de l'état de base de données.

### Décision
Phase 7 reste **en cours**. Les événements communautaires et RSVP existent, mais le calendrier global et les rappels demandés ne sont pas terminés.

## Garde-fous conservés
- Aucun faux événement, faux compteur ou profil de démonstration ajouté.
- Aucun changement de schéma ni migration effectué dans cette revue.
- Aucun test automatisé, build, démarrage serveur, test Android, merge ou déploiement lancé.
- La branche de production n'a pas été modifiée.
