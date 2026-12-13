# CampusLink — produit, architecture et plan de construction

Date: 2026-12-13
Branche: feat/campuslink-social-rebuild
Statut: spécification de construction basée sur l'état actuel du dépôt et les références visuelles fournies.

## 1. Définition du produit

CampusLink est le réseau social officiel intégré à School Haïti. Ce n'est pas un second logiciel de gestion scolaire et ce n'est pas une page communautaire décorative. C'est un produit social à part entière, accessible depuis School Haïti aux membres institutionnels actifs autorisés.

Sa fonction est de permettre aux élèves, étudiants, enseignants, personnels et communautés scolaires de publier, découvrir, échanger, collaborer et participer à la vie des établissements, avec des règles de sécurité et de protection adaptées à un environnement éducatif.

Le produit doit être construit à partir de données réelles uniquement. Aucune donnée de démonstration, faux profil, faux compteur, publication préchargée, conversation fictive, événement inventé ou contenu de remplissage n'est autorisé. Les états vides, chargements, erreurs et restrictions d'accès font partie du design.

## 2. Principes non négociables

- Palette CampusLink: vert #087F5B, vert profond #066B4D, jaune #F5C518, noir #111111, blanc #FFFFFF et neutres compatibles. Aucun bleu dans l'identité CampusLink.
- UI professionnelle, éditoriale et humaine; pas de template social générique, pas de cartes répétées sans raison, pas de gradients décoratifs ou d'ombres lourdes.
- Mobile-first, puis adaptation tablette et desktop. Navigation tactile et clavier accessible.
- Mode clair et sombre conçus séparément, contraste WCAG 2.2 AA visé.
- Chaque action affichée doit être connectée à un comportement réel ou être explicitement désactivée avec une raison compréhensible.
- Les permissions sont appliquées par l'API, jamais seulement par le frontend.
- Les données visibles sont calculées à partir de la base et reflètent les autorisations de l'utilisateur connecté.
- Les membres et contenus de plusieurs établissements peuvent coexister dans le réseau, selon les règles de visibilité définies par l'API; les données administratives d'un établissement ne sont pas exposées.
- Les opérations de déploiement en production et les migrations destructives restent soumises à autorisation explicite.

## 3. Carte complète des espaces et pages

### A. Fil d'actualité
- Pour toi: sélection de publications autorisées, sans inventer un algorithme de recommandation non implémenté.
- Abonnements: publications des comptes suivis.
- Établissements: publications accessibles des communautés institutionnelles.
- Chronologique: ordre temporel explicite.
- Publication: texte, photo, vidéo, album, sondage, événement; chaque type doit être supporté de bout en bout avant d'être proposé.
- Détail publication: médias, auteur, établissement, date, réactions, commentaires, réponses, partage, enregistrement, signalement.
- Commentaires et réponses: pagination, suppression/édition selon auteur et règles de modération.

### B. Découvrir et recherche
- Recherche globale avec filtres Personnes, Publications, Clips, Communautés, Établissements, Événements et hashtags.
- Suggestions uniquement à partir de signaux réels et explicables; aucun faux résultat.
- Profils et communautés recommandés seulement si les données nécessaires existent.
- Historique de recherche et effacement contrôlé par l'utilisateur si cette fonctionnalité est ajoutée.

### C. Campus Clips
- Flux vertical de vidéos courtes, lecture contrôlée, pause, plein écran, son, progression et reprise.
- Onglets Pour toi, Abonnements, Établissements et Tendances uniquement si leurs requêtes et règles de classement existent réellement.
- Actions: aimer, commenter, partager, enregistrer, signaler, suivre l'auteur.
- Création: capture/import, aperçu, légende, couverture, découpage, brouillon, progression d'envoi, reprise d'échec.
- Contrôles serveur du type, taille, droits, stockage, métadonnées et accès au média.
- Ne pas afficher une fonctionnalité de montage comme disponible si le navigateur/appareil ne la supporte pas.

### D. Création et bibliothèque
- Composer texte, photo, vidéo, album, sondage et événement.
- Brouillons persistants avec états sauvegardé/non sauvegardé.
- Prévisualisation avant publication.
- Gestion des publications personnelles: modifier, supprimer, archiver si les contrats serveur existent.
- Bibliothèque des médias et pièces jointes.

### E. Communautés
- Découverte et recherche de groupes/clubs.
- Page de communauté: identité, description, établissement d'origine, règles, membres, publications, événements et fichiers.
- Rejoindre/quitter, demandes d'adhésion si groupe privé, rôles administrateur/modérateur/membre.
- Discussions de groupe, épinglage, signalement, gestion des membres.
- Ne pas présenter les fichiers, événements ou discussions comme actifs avant leur implémentation backend.

### F. Messages
- Liste des conversations avec recherche, aperçu du dernier message, non lus et états réels.
- Conversation directe et de groupe, pièces jointes, réponses, réactions, accusés de lecture et blocage.
- Chiffrement de bout en bout seulement si l'échange de clés, la récupération, les pièces jointes et la vérification d'identité sont correctement gérés; expliquer les limites et éviter toute fausse promesse.
- État hors ligne, envoi en attente et échec.
- Appels audio/vidéo uniquement après intégration et validation d'un service média réel.

### G. Profils
- Profil personnel et profil public autorisé.
- Photo, nom, rôle institutionnel autorisé, établissement, biographie.
- Publications, clips, abonnements, abonnés, communautés.
- Modification du profil, visibilité et blocages.
- Ne pas exposer de données personnelles ou scolaires sensibles.

### H. Notifications
- Réactions, commentaires, réponses, abonnements, mentions, invitations, activité de groupe et événements.
- Centre de notifications, filtres, lecture/non-lue, préférences et navigation vers la ressource.
- Chaque notification doit être créée par un événement backend réel.

### I. Événements
- Liste, calendrier, détails, organisateur, lieu/format, date, visibilité et capacité si gérée.
- Création, modification, annulation, inscription et désinscription.
- Événements d'établissement et de communauté avec autorisations distinctes.

### J. Enregistrements et relations
- Publications et clips enregistrés.
- Collections privées.
- Abonnements, abonnés, demandes et suggestions.
- Hashtags et sujets tendance calculés sur données réelles.

### K. Paramètres, confidentialité et sécurité
- Compte, profil, langue, apparence, accessibilité, notifications.
- Confidentialité des publications et du profil.
- Sessions/appareils si l'API l'expose.
- Membres bloqués, signalements envoyés, préférences de contenu.
- Export/suppression selon politiques School Haïti et obligations applicables.

### L. Modération et administration
- File de signalements et historique des décisions.
- Examiner, masquer, restaurer, retirer, avertir, suspendre selon rôles et permissions.
- Outils de protection des élèves et mécanismes d'escalade.
- Journal d'audit pour les actions sensibles.
- Aucun accès administratif ne doit être déduit d'un rôle client modifiable.

## 4. Navigation produit

Mobile: Fil, Découvrir, Créer, Communautés, Messages. Clips est accessible depuis la navigation dédiée/zone vidéo et les profils; Notifications et Profil restent disponibles dans l'en-tête. La navigation doit être cohérente entre toutes les pages et ne pas cacher les fonctionnalités essentielles.

Desktop: barre latérale principale, colonne centrale de contenu, panneau contextuel droit uniquement lorsqu'il apporte une valeur réelle. Les pages de conversation, création et lecture vidéo peuvent utiliser une mise en page dédiée.

## 5. Modèle de données actuellement repéré dans le dépôt

Le schéma Drizzle contient déjà des entités sociales de base: posts, comments, reactions, follows, socialBlocks, socialReports, groups, groupMembers, socialConversations, socialConversationMembers, socialMessages et notifications. La présence d'une table ne prouve pas que toutes les fonctionnalités produit sont implémentées, sécurisées ou complètes.

Les conversations CampusLink sont séparées des conversations administratives. Les messages sociaux stockent ciphertext, IV, clé publique expéditeur et pièce jointe. L'implémentation E2EE doit faire l'objet d'un audit de protocole avant toute promesse de sécurité.

## 6. État observé et lacunes initiales

- L'entrée /campuslink/* monte actuellement CampusLinkApp.tsx, un composant volumineux qui porte plusieurs pages et états.
- Le backend social est principalement regroupé dans src/server/routes.ts.
- Le fil et les interactions de base existent; la complétude du filtrage Pour toi/Abonnements/Établissements doit être vérifiée.
- Les groupes existent avec création, adhésion et liste; la page communautaire complète, ses publications, ses fichiers, ses événements et ses rôles avancés restent à construire/vérifier.
- Le répertoire des membres, les abonnements, les notifications et les conversations sociales ont des routes dédiées; vérifier pagination, compteurs, permissions, blocages et états.
- Les posts ne couvrent actuellement que TEXT, PHOTO et VIDEO dans le schéma observé. Les albums, sondages et événements nécessitent un modèle et des routes avant d'être proposés.
- Aucun système de story, de hashtag/tendance, d'enregistrement/collection, de partage structuré ou de brouillons persistants n'a été confirmé dans le schéma examiné.
- Le système vidéo a des parcours de publication et de lecture, mais le pipeline de traitement, la reprise d'upload, les miniatures et le streaming adaptatif ne sont pas établis par les fichiers inspectés.
- L'interface actuelle est concentrée dans un composant de grande taille; il faut la découper en pages et composants spécialisés sans casser les contrats API existants.
- Les tests et validations sur Android n'ont pas été exécutés dans cette étape.

## 7. Architecture frontend cible

src/components/social/
- CampusLinkApp.tsx: shell, session, navigation et providers locaux uniquement.
- layout/: MobileNavigation, DesktopSidebar, TopBar, RightRail.
- feed/: FeedPage, FeedTabs, PostComposer, PostCard, PostDetail, CommentThread.
- discover/: DiscoverPage, SearchBar, SearchFilters, SearchResults.
- clips/: ClipsPage, ClipPlayer, ClipActions, ClipComposer, ClipEditor, UploadStatus.
- communities/: CommunitiesPage, CommunityPage, CommunityMembers, CommunityFeed, CommunitySettings.
- messages/: MessagesPage, ConversationList, ConversationView, MessageComposer, AttachmentPreview.
- profile/: ProfilePage, ProfileHeader, ProfileTabs, ProfileEditor.
- notifications/: NotificationsPage, NotificationItem.
- events/: EventsPage, EventDetail, EventComposer, EventCalendar.
- saved/: SavedPage, CollectionsPage.
- settings/: SocialSettingsPage, PrivacySettings, BlockedMembers.
- moderation/: ModerationQueue, ReportDetail, ModerationActions.
- shared/: EmptyState, LoadingState, ErrorState, Avatar, MediaViewer, ConfirmDialog.

Les composants doivent consommer des hooks/services typés et réutilisables; pas de logique réseau dupliquée dans les vues.

## 8. Architecture backend cible

- Séparer progressivement les routes CampusLink de src/server/routes.ts dans des modules par domaine.
- Centraliser l'autorisation de membre actif et les règles de visibilité.
- Paginer les flux et résultats; ne pas charger de grands ensembles en mémoire.
- Ajouter des index et contraintes uniques pour réactions, adhésions, sauvegardes et relations.
- Valider strictement les entrées avec Zod.
- Contrôler les types de médias par signature réelle et limites serveur.
- Protéger contre spam, abus, enumeration, IDOR et accès inter-établissements non autorisés.
- Émettre les notifications depuis les opérations métier et non depuis le client.
- Journaliser les actions de modération et changements de confidentialité.

## 9. Plan de livraison

Phase 0 — Audit fonctionnel détaillé et matrice page/API/données/permissions.
Phase 1 — Shell responsive, navigation, système visuel vert/jaune/noir/blanc, états vides/chargement/erreur.
Phase 2 — Fil complet, détail publication, commentaires, réactions, sauvegardes et partage.
Phase 3 — Découvrir, recherche, profils et graphe social.
Phase 4 — Communautés et événements.
Phase 5 — Messagerie robuste, présence et pièces jointes; audit E2EE séparé.
Phase 6 — Clips et Studio vidéo: upload fiable, lecture, miniatures et modération média.
Phase 7 — Notifications, paramètres, confidentialité et modération.
Phase 8 — Accessibilité, sécurité, performances, Android et validation de bout en bout.

Chaque phase doit se terminer par revue de code, typecheck/build, tests ciblés autorisés et mise à jour de la matrice. Aucun contenu fictif n'est utilisé pour rendre les écrans visuellement remplis.

## 10. Critères d'acceptation globaux

- Aucun écran principal ne repose sur des données codées en dur.
- Chaque bouton a un résultat observable et une gestion d'erreur.
- Les listes ont chargement, pagination, état vide et reprise après erreur.
- Les permissions sont testées côté serveur pour accès direct, modification et suppression.
- Les contenus d'un membre bloqué ne réapparaissent dans aucun flux, recherche, commentaire, message ou recommandation concerné.
- Les médias privés ne sont accessibles que par une route qui revérifie l'accès.
- Les interfaces sont utilisables à 360 px de largeur et sur desktop.
- Les thèmes clair/sombre respectent les contrastes.
- Aucun déploiement production n'est réalisé sans validation explicite.


## 11. Première tranche fonctionnelle commencée — fil Abonnements

- L'API GET /social/posts accepte maintenant le paramètre feed=recent ou feed=following.
- feed=recent conserve le fil chronologique global des publications actives autorisées.
- feed=following récupère les identifiants suivis par le membre connecté et limite les publications à ces auteurs; si le membre ne suit personne, la réponse est une liste vide réelle.
- Le frontend CampusLink relie les onglets Récents et Abonnements à ces requêtes serveur. Les onglets ne sont plus de simples changements visuels.
- La vérification des blocages réciproques et des membres/établissements actifs demeure appliquée au chargement.
- Limite connue: la route utilise encore un maximum fixe de 100 éléments et ne possède pas encore de pagination par curseur. La recommandation algorithmique n'est pas implémentée et n'est pas présentée comme telle.
- Cette tranche n'a pas encore été validée par build ou test fonctionnel.


## 12. Deuxième tranche fonctionnelle commencée — fiches de communautés

- Nouvelle route authentifiée GET /social/groups/:id/details.
- Accès réservé aux membres actifs de CampusLink.
- La route retourne les informations réelles du groupe, son établissement actif, son créateur actif, le statut d'adhésion du demandeur et les membres actifs avec leur rôle dans le groupe.
- Limite d'affichage actuelle: 100 membres par fiche; pagination à ajouter si nécessaire.
- L'interface Communautés permet maintenant d'ouvrir une fiche détaillée depuis une communauté, de voir sa description, son nombre de membres et la liste des membres réels; aucun profil ni compteur fictif n'est ajouté.
- Les fonctions de création et d'adhésion existantes sont conservées.
- Pas encore de fil de publications propre à chaque communauté, de fichiers partagés, de calendrier de groupe ni de gestion complète des rôles; ces éléments restent dans le plan produit.
- Cette tranche n'a pas encore été validée par build ou test fonctionnel.


## 13. Troisième tranche — publications propres aux communautés (backend)

- Le modèle `posts` possède maintenant un `group_id` nullable, indexé avec la date de création. Les anciennes publications restent inchangées et continuent d'appartenir au fil général.
- La migration `0018_campuslink_group_posts` ajoute la colonne nullable et sa clé étrangère; elle ne convertit ni ne supprime aucune publication existante.
- Nouvelle route `GET /social/groups/:id/posts`: seuls les membres actifs de CampusLink ayant rejoint la communauté peuvent lire son fil. Les publications des auteurs bloqués sont filtrées et les compteurs/réactions proviennent de la base.
- Nouvelle route `POST /social/groups/:id/posts`: création de publications textuelles de 1 à 5 000 caractères, réservée aux membres actifs de la communauté. Les médias ne sont pas encore activés dans ce parcours.
- Les publications liées à une communauté sont exclues du fil général.
- Les routes de réactions et commentaires vérifient maintenant l'adhésion à la communauté avant de permettre la lecture ou l'interaction sur une publication de groupe.
- Limites restantes: l'interface CampusLink n'est pas encore raccordée à ces deux routes; pagination, médias, édition/suppression, modération et tests restent à réaliser.


## 14. Quatrième tranche — fil de publications dans les communautés (interface)

- La fiche d'une communauté affiche maintenant son propre fil lorsque le membre connecté en est membre.
- Le chargement utilise GET /social/groups/:id/posts et la création utilise POST /social/groups/:id/posts.
- Les publications affichées sont celles renvoyées par l'API; aucun profil, compteur ou contenu de démonstration n'est injecté.
- Les non-membres ne voient pas le formulaire ni le fil; le serveur reste l'autorité pour l'accès.
- Cette première interface accepte les publications textuelles uniquement. Les médias, commentaires/réactions dédiés dans le fil de groupe, pagination, modification/suppression et modération de contenu restent à intégrer.
- Aucun test automatisé ni test sur appareil n'a été lancé pour cette tranche.


## 15. Cinquième tranche — gestion des membres des communautés

- Les responsables d'une communauté peuvent promouvoir un membre au rôle ADMIN ou le rétrograder au rôle MEMBER.
- Les responsables peuvent retirer un membre, mais ne peuvent pas se retirer eux-mêmes via cette action.
- Le créateur principal ne peut pas être retiré et conserve son rôle de responsable.
- Les routes serveur vérifient l'identité CampusLink active, l'adhésion de l'acteur et son rôle dans la communauté avant chaque changement.
- L'interface met à jour l'annuaire et le compteur après un retrait réussi.
- Aucun rôle global School Haïti ni privilège de plateforme n'est modifié par ces actions.
- Aucun test automatisé ni test sur appareil n'a été lancé.


## 16. Architecture de sécurité — discussions de groupe E2EE

### Constat vérifié dans le code existant
- `social_conversations.direct_key` est unique et la création actuelle calcule cette clé à partir de deux identifiants.
- Les routes de messagerie existantes sélectionnent un seul pair et refusent explicitement l'envoi si le nombre de participants actifs est différent de deux.
- Le chiffrement navigateur actuel dérive une clé AES-GCM à partir d'une paire ECDH P-256 (clé privée de l'expéditeur + clé publique d'un pair).
- Un message stocke actuellement un seul `ciphertext`, un seul `iv` et la clé publique de son expéditeur.

### Conséquence
Le modèle actuel est une messagerie privée à deux personnes. Ajouter plusieurs membres à une conversation sans adapter le protocole rendrait le déchiffrement impossible pour les autres participants ou pousserait à stocker du texte non chiffré. Aucun de ces contournements n'est acceptable.

### Conception requise avant activation
1. Distinguer les conversations directes et les conversations de groupe, avec un identifiant de communauté facultatif et des règles de rattachement immuables.
2. Conserver le chiffrement de bout en bout côté client; le serveur ne doit jamais recevoir le texte clair ni une clé privée.
3. Pour chaque message de groupe, produire côté client une enveloppe chiffrée distincte pour chaque destinataire actif à l'aide de la clé publique vérifiée de ce destinataire. L'expéditeur conserve également une enveloppe lisible par sa propre clé afin de retrouver son historique.
4. Stocker les enveloppes par message et destinataire, avec contraintes d'unicité, identifiant de version du protocole et métadonnées minimales.
5. Vérifier côté serveur l'appartenance active à la communauté à la création, à la lecture et à l'envoi; refuser l'accès aux anciens messages après retrait d'un membre selon une politique de confidentialité explicite.
6. Gérer l'ajout et le retrait de membres, la rotation des clés/époques et les changements de clés publiques sans réécrire les messages historiques.
7. Ajouter des tests cryptographiques multi-clients (chiffrement, déchiffrement, membre retiré, clé changée, message d'un expéditeur, conversation à plusieurs membres) avant d'activer la fonctionnalité.

### Statut
Cette architecture est documentée, mais aucune discussion de groupe n'est activée. La messagerie directe E2EE existante reste inchangée. Les conversations de groupe ne doivent pas être annoncées comme disponibles avant implémentation et validation du protocole et de ses migrations.

## 12. Phase 1 — Communautés : état livré et limites

- La fiche d'une communauté expose ses informations, son établissement d'origine, son créateur, ses membres actifs et leurs rôles.
- Les membres peuvent rejoindre ou quitter; les responsables peuvent attribuer/retirer le rôle ADMIN et retirer un membre. Le créateur principal reste protégé.
- Les membres peuvent publier dans le flux de leur communauté. Les publications de groupe restent exclues du fil global.
- Les réactions et commentaires des publications de groupe utilisent les routes sociales existantes, avec vérification d'adhésion côté serveur; l'interface de la fiche permet maintenant d'aimer et commenter.
- Correction d'intégrité multi-établissement : une publication de groupe est enregistrée sous l'établissement propriétaire du groupe, et non sous celui du membre qui publie.
- Les communautés privées, demandes d'adhésion, fichiers partagés et événements avec RSVP sont maintenant implémentés; le fil, l'annuaire des membres et la découverte des communautés sont paginés. Les règles configurables et l'épinglage ne sont pas implémentés.
- Aucun test automatisé ou test sur appareil n'a été exécuté dans cette phase.


## 16. Gestion des publications dans les communautés

- L’auteur d’une publication de communauté peut modifier ou retirer sa publication.
- Un responsable de la communauté peut également modérer ces publications.
- Les modifications et suppressions sont vérifiées par l’API : membre actif, établissement actif, appartenance à la communauté et rôle autorisé.
- La suppression passe par le statut REMOVED plutôt que par un effacement physique, afin de préserver l’intégrité des références sociales existantes.
- L’interface propose les actions uniquement à l’auteur et aux responsables; elle retire de la liste la publication après confirmation.
- Les fichiers partagés, événements internes, demandes d’adhésion et pagination restent à livrer avant de déclarer la Phase 1 terminée.

## Pagination du fil des communautés — tranche livrée

- La route GET /social/groups/:id/posts accepte désormais un curseur opaque composé de la date et de l’identifiant de la dernière publication de la page précédente.
- Les pages retournent au maximum 50 publications et un nextCursor uniquement lorsqu’une page supplémentaire existe.
- Le curseur est validé côté serveur; le tri est déterministe par date décroissante puis identifiant décroissant afin d’éviter les doublons ou omissions lorsque plusieurs publications partagent le même horodatage.
- Les règles d’accès membre actif, établissement actif et blocage réciproque restent appliquées. Le curseur avance sur les lignes lues en base avant filtrage des membres bloqués, pour ne pas répéter indéfiniment une page contenant des auteurs masqués.
- L’interface charge la première page puis propose « Afficher les publications précédentes »; les pages suivantes sont ajoutées sans remplacer le contenu déjà affiché.
- Cette tranche remplace la limite fixe de 100 publications du fil communautaire. L'annuaire des membres et la découverte des communautés disposent également d'une pagination par curseur, avec des pages de 50 éléments.
- Aucun test automatisé n’a été lancé.


## Phase 1 — Communautés : fonctionnalités communautaires complétées (implémentation)
- Visibilité PUBLIC/PRIVATE : les listes publiques ne révèlent pas les communautés privées; un non-membre d'une communauté privée ne reçoit qu'un aperçu minimal. Le fil, les membres, les fichiers et les événements restent réservés aux membres actifs.
- Demandes d'adhésion privées : demande, annulation, liste des demandes en attente et décision APPROVED/REJECTED par un responsable. L'approbation ajoute le membre dans une transaction.
- Fichiers partagés : upload authentifié (PDF, images et formats de documents pris en charge par le validateur commun), limite serveur de 15 Mo, métadonnées en base, téléchargement signé/autorisé côté serveur et retrait limité à l'auteur ou aux responsables. Le stockage dépend des variables S3/Filebase déjà exigées en production; aucun succès n'est simulé.
- Événements : création, modification et annulation avec dates, fuseau horaire, lieu, description et RSVP GOING/INTERESTED/NOT_GOING. Les listes et compteurs proviennent de la base.
- La découverte des communautés, l'annuaire des membres et le fil sont paginés par curseur (50 éléments par page). Les fichiers, événements et demandes en attente sont limités à 100, 100 et 50 éléments respectivement; leur pagination reste à ajouter pour les très grandes communautés.
- Les notifications automatiques d'invitation/demande/événement ne sont pas ajoutées, car aucun événementiel fiable dédié n'a été établi dans cette phase.
- Validation limitée à une revue statique du code et des contrats; aucun test automatisé, build, test sur appareil ou déploiement n'a été exécuté.
