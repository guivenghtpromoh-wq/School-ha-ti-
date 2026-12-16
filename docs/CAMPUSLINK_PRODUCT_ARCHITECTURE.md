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
Bureau : Accueil, Découvrir, Clips, Événements, Créer, Groupes, Messages, Notifications, Mon profil et Sécurité dans la navigation latérale.
Mobile : cinq destinations fixes en bas — Accueil, Groupes, Créer, Messages et Profil. Découvrir, Clips, Événements et Notifications restent accessibles depuis l’en-tête ou les parcours internes; Sécurité et préférences de thème sont accessibles depuis Profil.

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

## Intégration technique existante

CampusLink réutilise l'architecture School Haïti :
- `/campuslink/*` monte `CampusLinkApp` uniquement pour un compte connecté non-plateforme avec un établissement.
- `AuthContext` expose l'identité et l'établissement issus de la session School Haïti; Firebase Authentication ne crée pas une identité sociale séparée.
- PostgreSQL/Drizzle conserve les données sociales; les migrations CampusLink existantes sont répertoriées dans `docs/CAMPUSLINK_FOUNDATIONS_AUDIT.md`.
- Les routes `/social/*` sont protégées par la session backend et leurs handlers appliquent les contrôles de membre actif, d'appartenance, de visibilité et de blocage.
- Le client typed `campuslink-api.ts` réutilise les routes du fil, des groupes, des événements et de la découverte; il ne prend aucune décision d'autorisation.
- La façade typée expose également l'annuaire des membres; le fil vidéo utilise un filtre `mediaType=VIDEO` appliqué côté serveur et une pagination dédiée.
- Le stockage média reste privé et servi via les contrôles backend et les liens temporaires du fournisseur configuré.

La cartographie des routes, tables, migrations, identités et risques non vérifiés est tenue dans `docs/CAMPUSLINK_FOUNDATIONS_AUDIT.md`. L'existence d'un handler, d'une table ou d'une migration ne prouve pas à elle seule que le parcours est validé ou que la migration est appliquée à une base.

## Composants de présentation et identité visuelle

- Le shell est réparti entre `CampusLinkHeader`, `CampusLinkDesktopNavigation`, `CampusLinkMobileNavigation` et `CampusLinkScreenHeading`.
- Le compositeur du fil est isolé dans `CampusLinkComposer`; les filtres de communauté sont dans `CampusLinkGroupFilters`.
- Les libellés et messages de contexte proviennent de `campuslink-role-context.ts`, sans modifier les droits backend.
- `campuslink-design-system.css` contient les tokens clair/sombre et les adaptations responsives; les titres utilisent Poppins et le corps Inter.
- Quatre planches SVG de référence sont conservées dans `docs/campuslink-reference/`; elles sont des références de conception, pas des captures de l'application.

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
- Palette propre à CampusLink : vert profond, jaune lumineux, noir, blanc et surfaces neutres. Le vert porte l'identité, le jaune est réservé aux accents utiles et aux états importants.
- Pas de gradients décoratifs systématiques, d'ombres lourdes ou de cartes imbriquées sans raison.
- Actions principales explicites ; confirmation des actions destructrices.
- Chaque bouton doit déclencher une action persistante ou être retiré.
- Formulaires avec limites, erreurs de validation et état d'envoi.
- Navigation mobile à cinq destinations fixes — Accueil, Groupes, Créer, Messages et Profil — avec respect des zones sûres et claviers virtuels.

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
