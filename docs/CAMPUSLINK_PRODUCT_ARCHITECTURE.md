> **Statut documentaire — historique.** Cette version contient des règles de navigation, de palette et de visibilité qui ne sont plus la référence. Pour les décisions courantes, utiliser [l'architecture cible Phase 2](CAMPUSLINK_PHASE_2_TARGET_ARCHITECTURE_2026-12-15.md), [l'audit Phase 1](CAMPUSLINK_PHASE_1_REPOSITORY_AUDIT_2026-12-15.md) et le [registre de recherche](../research/CAMPUSLINK_RESEARCH_REGISTER_2026-12-15.md). La messagerie des élèves est limitée au même établissement et exige une demande de contact acceptée avant toute nouvelle conversation directe.

# CampusLink — Architecture produit et exigences de qualité

## Positionnement
CampusLink est le réseau social institutionnel de School Haïti. Il n'est pas public et n'accepte pas de comptes autonomes : l'accès dépend d'un compte scolaire actif, rattaché à un établissement dont le statut est actif. Les membres d'établissements différents peuvent interagir dans les limites de visibilité et de sécurité définies ici.

## Principes non négociables
- Identité vérifiée par School Haïti ; aucun compte invité ou utilisateur fictif.
- Autorisation contrôlée côté serveur pour chaque ressource et chaque action.
- Le client ne décide jamais seul du rôle, de l'établissement, de l'auteur ou de la visibilité.
- Les relations sociales et les contenus sont persistés dans PostgreSQL.
- Les données privées ne sont jamais exposées dans les résultats de recherche.
- Un blocage masque réciproquement les profils, publications, commentaires et accès à la messagerie entre les deux membres ; le déblocage ne rétablit pas automatiquement les abonnements supprimés.
- Les fonctionnalités non implémentées ne doivent pas être présentées comme opérationnelles.

## Navigation cible
Bureau : Fil, Découvrir, Vidéos, Groupes, Messages, Notifications, Enregistrés, Profil.
Mobile : cinq destinations fixes en bas — Fil, Découvrir, Créer, Communautés et Messages. Notifications et Profil restent accessibles depuis l’en-tête. Bureau : navigation latérale avec Fil, Découvrir, Vidéos, Communautés, Messages, Notifications et Profil.

## Modules fonctionnels
1. Identité et profils : avatar, nom, rôle, établissement, biographie, abonnés et abonnements.
2. Graphe social : suivre/ne plus suivre, blocage, listes d'abonnés et d'abonnements, règles anti-abus.
3. Fil : chronologie stable, filtrage par abonnements et établissements actifs, pagination par curseur.
4. Publications : texte, image et vidéo après validation du média ; modification et suppression par l'auteur.
5. Interactions : réactions uniques, commentaires, mentions, enregistrements et signalements.
6. Découverte : recherche des membres actifs et groupes, sans révéler de données personnelles sensibles.
7. Groupes : propriétaire, administrateurs, modérateurs et membres ; règles, adhésion et modération.
8. Messagerie : conversations directes et de groupe, demandes, accusés de lecture et pièces jointes contrôlées.
9. Notifications : génération serveur après transaction réussie, déduplication, pagination et statut lu/non lu.
10. Confiance et sécurité : signalements, blocage, file de modération, décisions motivées, appels et journal d'audit.
11. Administration sociale : rôles de modération, politiques de conservation et métriques agrégées.

## Règles de visibilité
- Seuls les comptes actifs de membres scolaires peuvent accéder à l'application.
- Un établissement suspendu retire immédiatement l'accès à ses membres.
- Les recherches ne retournent que des membres actifs d'établissements actifs.
- Email, téléphone, adresse, identifiants scolaires et informations académiques sont exclus des profils sociaux.
- Le blocage doit être appliqué dans profils, fil, commentaires, recherche, groupes, messages et notifications avant ouverture générale.
- Les contenus signalés ou supprimés ne sont jamais réintroduits par cache.

## Modèle de données cible
SocialFollow(followerId, followingId, createdAt), unique par paire.
SocialBlock(blockerId, blockedId, createdAt), unique par paire.
SocialPost(authorId, organizationId, body, media, audience, status, timestamps).
SocialComment(postId, authorId, body, status, timestamps).
SocialReaction(postId, userId, type), unique par paire.
SocialBookmark(postId, userId), unique par paire.
SocialReport(reporterId, targetType, targetId, reason, status, resolution).
SocialGroup, SocialGroupMember(role, status), SocialGroupPost.
SocialNotification(userId, actorId, type, target, readAt).
SocialModerationAction(moderatorId, target, action, reason, timestamp).

## UX et design
- Hiérarchie éditoriale stable, typographie lisible, largeur de lecture contrôlée.
- Palette propre à CampusLink : violet profond pour l'identité, surfaces neutres, accent rose/orange réservé aux états significatifs.
- Pas de gradients décoratifs systématiques, d'ombres lourdes ou de cartes imbriquées sans raison.
- Actions principales explicites ; confirmation des actions destructrices.
- Chaque bouton doit déclencher une action persistante ou être retiré.
- Formulaires avec limites, erreurs de validation et état d'envoi.
- Navigation mobile à quatre éléments, respect des zones sûres et claviers virtuels.

## Sécurité et exploitation
- Vérification de l'adhésion active à chaque route sociale.
- Contrôle d'accès par objet ; un identifiant client ne donne jamais accès à une ressource.
- Limitation de débit sur recherche, suivi, publication, commentaires, signalements et téléversements.
- Téléversements via stockage privé, contrôle du type réel, taille, nom généré, analyse antivirus et ré-encodage.
- Pas de récupération d'URL arbitraire côté serveur sans protection SSRF.
- Journalisation des décisions de modération sans contenu privé dans les logs.
- Sauvegardes, supervision, restauration et rollback documentés.

## Ordre de réalisation
P0 — Graphe social, profils, fil chronologique, réactions idempotentes, pagination, permissions, blocage, signalement, modération et tests d'accès croisés.
P1 — Groupes avec rôles, notifications cohérentes, recherche, enregistrements, édition/suppression, demandes de messages.
P2 — Téléversement sécurisé, traitement d'images/vidéos, WebSocket, présence et notifications push.
P3 — Classement explicable du fil, recommandations contrôlées, statistiques agrégées et outils d'administration.

## Définition de terminé
Une fonctionnalité est terminée seulement si son parcours complet fonctionne, ses permissions sont testées côté serveur, ses états d'erreur et de chargement existent, ses données persistent, ses migrations sont appliquées en environnement de test et la documentation correspond au comportement réel.
