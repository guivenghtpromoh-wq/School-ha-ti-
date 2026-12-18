# Phase 7 — CampusLink : audit initial et plan de correction

Branche : `feat/school-haiti-phase7-campuslink`  
Base : phase 6, commit `60edf8e3179dd33254e6a38e48288ebb1600ef3e`  
État : audit statique initial ; aucun correctif fonctionnel de phase 7 n'est encore déclaré livré.

## Périmètre obligatoire

- Isolation stricte des signalements, décisions et recours par établissement.
- Vérification et mesure des médias côté serveur ; pipeline de traitement fiable.
- Récupération, rotation et changement de clés E2EE sans accès serveur aux clés privées ni perte silencieuse de l'historique.
- Modération explicite, conflits d'intérêts, traçabilité et recours.
- Notifications configurables, avec push facultatif, confidentialité par défaut et protections des mineurs.

## État constaté dans le code de départ

### Déjà présent
- CampusLink réutilise la session School Haïti et ses identités existantes.
- Les signalements sont vérifiés par rapport à la visibilité réelle de la cible.
- Les recours et les files de modération ont des contrôles de périmètre tenant ; les tests existants vérifient notamment le refus d'un recours d'un autre établissement.
- Le serveur vérifie la signature binaire, mesure la durée depuis le conteneur, puis contrôle les métadonnées avec ffprobe et normalise les vidéos avec FFmpeg. Les miniatures sont générées côté serveur.
- Les notifications internes sont séparées par catégories et disposent de préférences utilisateur.
- Le chiffrement E2EE ECDH P-256/AES-GCM est déjà en place. Des fonctions locales de sauvegarde chiffrée et de restauration existent dans le client.

### Écarts et risques à traiter
- Un pipeline de traitement vidéo est déjà présent : FFmpeg/ffprobe dans l'image runtime, validation de durée, normalisation MP4, miniature, statut PROCESSING/READY et reprise après verrou expiré. Il s'exécute actuellement dans le flux de publication ; il faut encore vérifier sa résilience aux redémarrages, ses limites CPU/mémoire, les médias orphelins et le comportement sous concurrence. Ce n'est pas encore une file de travail distribuée durable.
- Les fonctions locales de sauvegarde/restauration E2EE existent déjà ; les changements de cette phase ajoutent un trousseau versionné, la sélection de la clé historique correspondant à chaque message et un écran de récupération/rotation. Ces nouveaux parcours doivent être validés par tests automatisés et essais multi-appareils avant toute acceptation. L'identité serveur ne conserve qu'une clé publique courante par compte ; il n'existe pas de registre de clés par appareil ni d'historique de clés publiques. L'initialisation automatique peut générer une nouvelle paire quand la clé privée locale manque, ce qui peut rendre l'ancien historique illisible.
- Les notifications push Web Push/VAPID sont déjà implémentées, avec opt-in, abonnements par appareil, désabonnement et suppression des endpoints expirés. Les payloads sont génériques. Il reste à vérifier les scénarios de révocation, les préférences, la gestion des clés VAPID, la livraison réelle Android et la politique de rétention des appareils.
- Les tests existants couvrent plusieurs scénarios multi-écoles, mais doivent être étendus aux nouveaux flux de médias, appareils E2EE, abonnements push, révocation et récupération.
- Les contrôles tenant, les notifications post-transaction et les accès modération aux médias doivent être revalidés ensemble, sans exposer les messages E2EE.

## Ordre de réalisation

1. Établir les contrats de données et les migrations rétrocompatibles avant tout changement de flux.
2. Renforcer les invariants tenant et les tests négatifs de recours/modération/médias.
3. Concevoir un modèle E2EE par appareil avec récupération explicite, rotation traçable et révocation ; ne jamais transmettre de clé privée ou de texte clair au serveur.
4. Ajouter un pipeline média serveur avec validation, mesure, transcodage, miniatures, statuts durables, reprises et nettoyage des fichiers orphelins.
5. Ajouter les notifications push facultatives, révocables et respectueuses des préférences ; aucun contenu privé de message dans le payload push, masquage sur écran verrouillé et restrictions mineurs.
6. Ajouter tests de non-régression positifs/négatifs, puis vérifier la CI complète et relire le diff.

## Critères de sortie

- Tests multi-comptes et multi-écoles : aucune donnée privée, média, décision ou recours hors périmètre.
- Mesures de durée et métadonnées calculées côté serveur ; média invalide rejeté ; traitement reprenable sans double publication ; accès média toujours autorisé par le serveur.
- Récupération E2EE démontrée sur un nouvel appareil avec phrase de récupération, mauvaise phrase refusée, rotation et révocation documentées, aucune clé privée stockée côté serveur.
- Push opt-in/opt-out, révocation d'appareil, préférences appliquées, payload minimal, absence de contenu privé, tests mineurs.
- CI verte, migrations vérifiées sur base vide et existante, revue finale du diff.
- Aucun merge, PR ou déploiement manuel sans autorisation explicite.

## Limites de validation

L'audit de départ est statique. Les tests CI ne remplacent pas les essais réels sur Android, notamment caméra, import vidéo, reprise réseau faible, notifications navigateur et récupération E2EE après changement d'appareil.

## Configuration opérationnelle des notifications push

Le code utilise Web Push standard avec VAPID, sans fournisseur payant obligatoire.

1. Générer une paire de clés avec `npm run security:generate-campuslink-vapid`.
2. Dans Railway (backend), configurer `CAMPUSLINK_VAPID_PUBLIC_KEY`, `CAMPUSLINK_VAPID_PRIVATE_KEY` et `CAMPUSLINK_VAPID_SUBJECT`.
3. Dans Cloudflare Pages (frontend/build), configurer `VITE_CAMPUSLINK_VAPID_PUBLIC_KEY` avec exactement la même clé publique.
4. Redéployer les services après configuration. Ne jamais placer la clé privée dans Cloudflare Pages, dans le frontend ou dans le dépôt.
5. L'abonnement reste désactivé par défaut ; l'utilisateur doit l'activer depuis les paramètres CampusLink. Les payloads push restent génériques et ne contiennent jamais le texte des messages privés.

Les tests CI valident le code et les migrations ; l'envoi réel dépendra de la configuration VAPID et devra être vérifié sur Android avec un navigateur autorisant les notifications.
