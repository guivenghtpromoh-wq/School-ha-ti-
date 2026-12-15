> **Statut documentaire — historique du 13 décembre 2026.** Ce blueprint reste une source d'exigences et d'idées, mais il ne constitue plus la référence normative : la palette, les destinations mobiles et certaines règles de relations ont évolué. Consulter [l'audit Phase 1](CAMPUSLINK_PHASE_1_REPOSITORY_AUDIT_2026-12-15.md), [l'architecture cible Phase 2](CAMPUSLINK_PHASE_2_TARGET_ARCHITECTURE_2026-12-15.md) et la [synthèse de recherche](../research/CAMPUSLINK_RESEARCH_SYNTHESIS_2026-12-15.md).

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
- Messages directs et de groupe chiffrés côté client (ECDH P-256 + AES-GCM), enveloppe distincte par destinataire, vérification d'empreinte et sauvegarde locale de la clé; protocole E2EE_V1 non audité indépendamment.
- État hors ligne, envoi en attente et échec.
- Appels audio/vidéo individuels via WebRTC et signalisation authentifiée; la connectivité hors réseaux favorables nécessite un serveur TURN configuré.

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

Les conversations CampusLink sont séparées des conversations administratives. Les messages stockent des enveloppes chiffrées côté client et une clé publique expéditeur; les pièces jointes sont chiffrées avant stockage. Le protocole E2EE_V1 reste à auditer indépendamment avant toute promesse de sécurité formelle.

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

Phase 1 — Communautés : visibilité publique/privée, demandes, publications, membres, fichiers et événements.
Phase 2 — Messagerie : conversations directes/de groupe, E2EE, pièces jointes chiffrées et appels audio/vidéo individuels.
Phase 3 — Publications : fil complet, commentaires, réactions, médias et sauvegardes.
Phase 4 — Profils : profils, abonnements, abonnés et collections.
Phase 5 — Découvrir : recherche globale, hashtags, tendances et recommandations.
Phase 6 — Campus Clips : flux vidéo court, téléversement, traitement et recommandations.
Phase 7 — Événements : calendrier, inscriptions et rappels.
Phase 8 — Notifications : notifications réelles et temps réel.
Phase 9 — Campus Studio : création multimédia, brouillons et bibliothèque.
Phase 10 — Paramètres et sécurité : confidentialité, sessions, blocages et sécurité du compte.
Phase 11 — Finalisation : accessibilité, performances, compatibilité Android/desktop et validation globale.

Chaque phase se termine par une revue statique et une mise à jour de la matrice. Les builds et tests automatisés ne sont exécutés qu'avec autorisation explicite. Aucun contenu fictif n'est utilisé pour rendre les écrans visuellement remplis.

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

### Statut historique
Ce constat décrivait l'état du dépôt avant l'implémentation de la Phase 2. Les conversations de groupe et les enveloppes par destinataire sont désormais présentes dans le code et la migration 0027; voir la section « Phase 2 — Messagerie ». La revue statique ne remplace pas les tests cryptographiques multi-clients ni un audit indépendant du protocole.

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
- Les fichiers partagés, événements internes, demandes d’adhésion et pagination ont été livrés dans la tranche de complétion Phase 1 documentée plus haut.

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
- La découverte des communautés, l'annuaire des membres et le fil sont paginés par curseur (50 éléments par page). Les listes de fichiers et d'événements utilisent aussi des curseurs (50 éléments par page). La file des demandes en attente est limitée à 50 demandes par chargement.
- Les notifications automatiques d'invitation/demande/événement ne sont pas ajoutées, car aucun événementiel fiable dédié n'a été établi dans cette phase.
- Validation limitée à une revue statique du code et des contrats; aucun test automatisé, build, test sur appareil ou déploiement n'a été exécuté.


## 17. Phase 2 — Messagerie : fonctionnalités implémentées et limites

- Conversations directes existantes conservées et conversations de groupe ajoutées, avec 3 à 20 participants, titre, propriétaire, rôles de membre, ajout/retrait de membres, départ et transfert de propriété lors du départ du propriétaire.
- Les conversations CampusLink restent séparées des conversations administratives School Haïti. Les routes exigent un compte scolaire actif, une adhésion active à la conversation et, pour les échanges directs, l'absence de blocage entre les deux membres.
- Messages E2EE côté client : ECDH P-256 et AES-GCM. Chaque message récent est chiffré séparément pour chaque participant, y compris l'expéditeur, puis stocké sous forme d'enveloppes par identifiant de destinataire. Le serveur ne reçoit pas le texte clair ni la clé privée. Le champ de protocole est versionné E2EE_V1.
- Les empreintes des clés publiques sont mémorisées côté client selon une politique TOFU (trust on first use) : la première clé est mémorisée automatiquement, puis tout changement ultérieur déclenche un avertissement et bloque le déchiffrement jusqu'à vérification hors bande. La sauvegarde/récupération locale de la clé privée est chiffrée. Le premier contact reste vulnérable à une substitution de clé si l'empreinte n'est pas vérifiée par un canal indépendant.
- Confidentialité de l'historique de groupe : les messages antérieurs à l'adhésion ne sont pas retournés aux nouveaux membres; les membres retirés ou ayant quitté le groupe perdent l'accès à l'historique et aux pièces jointes.
- Pièces jointes chiffrées dans le navigateur avec AES-GCM avant téléversement. Le serveur stocke uniquement le fichier chiffré, exige une adhésion active au téléchargement et renvoie les octets au membre autorisé. L’interface permet jusqu’à cinq pièces jointes chiffrées par message, avec une limite de 1,5 Mo par fichier; les téléversements incomplets sont retirés si l’envoi du message échoue. Le stockage de production exige le S3/Filebase déjà configuré.
- Historique paginé par curseur (50 messages par page), compteurs de non-lus et événements de nouveau message via le WebSocket authentifié.
- Appels individuels audio/vidéo intégrés via WebRTC; signalisation protégée par l'appartenance active à la conversation et les blocages, historique d'appels en base, reconnexion WebSocket avec temporisation progressive et statut MISSED pour les appels sans réponse. Les identifiants TURN temporaires sont générés à partir de TURN_SERVER_URI et TURN_CREDENTIAL (secret REST TURN compatible coturn). Les appels de groupe ne sont pas implémentés.
- Limites de sécurité : E2EE_V1 utilise des clés ECDH P-256 persistantes et AES-GCM; aucun HKDF explicite, ratchet cryptographique, forward secrecy, audit indépendant ou test multi-appareils n'a été effectué. Les changements de clé et la perte de la clé privée peuvent rendre d'anciens messages illisibles; conserver une sauvegarde chiffrée hors de l'appareil.
- Configuration requise pour les appels traversant les NAT : TURN_SERVER_URI et TURN_CREDENTIAL doivent contenir les paramètres/secret REST du fournisseur TURN. Sans TURN fonctionnel, la connexion peut échouer sur certains réseaux; le serveur STUN public n'est qu'un recours de base.
- La migration 0027_campuslink_messaging_groups_attachments_calls.sql est ajoutée au dépôt et rend ses ajouts de contraintes rejouables après une interruption partielle. Le lanceur `src/db/migrate.ts` parcourt les fichiers SQL versionnés et l'applique au prochain démarrage serveur si sa version n'est pas déjà enregistrée dans `schema_migrations`; elle n'a pas été exécutée pendant cette phase, car aucun démarrage/migration de base n'a été lancé.
- La recherche des participants, la création et l'ajout aux groupes sont limités aux comptes SCHOOL actifs et aux établissements actifs.
- Les enveloppes E2EE acceptées par l'API doivent correspondre exactement aux membres actifs de la conversation; les destinataires externes ou enveloppes supplémentaires sont rejetés.
- Le chargement des conversations évite qu'une réponse réseau tardive remplace le fil d'une autre conversation; le canal WebSocket se reconnecte automatiquement après une perte de connexion.
- Les candidats ICE reçus avant l'acceptation d'un appel entrant sont mis en attente côté navigateur puis ajoutés après la description distante; les candidats reçus par le serveur sont bornés et validés avant retransmission.
- Les compteurs de messages non lus des conversations de groupe ne comptent pas les messages antérieurs à la date d'adhésion du membre.
- Revue statique uniquement : aucun build, typecheck, test automatisé, test sur Android ni déploiement n'a été exécuté.


### Phase 2 — Pièces jointes multiples

- Le compositeur de messages permet de sélectionner jusqu’à cinq fichiers par message.
- Chaque fichier est chiffré séparément dans le navigateur avant téléversement; limite de 1,5 Mo par fichier.
- Les métadonnées et clés de déchiffrement restent incluses dans le contenu du message chiffré de bout en bout.
- Si la publication du message échoue après un ou plusieurs téléversements, l’interface tente de retirer les fichiers temporaires déjà envoyés.
- La revue est statique; aucun test automatisé, build ou essai sur appareil n’a été lancé.

### Clôture de l’implémentation Phase 2

- Périmètre livré dans le code : conversations directes et de groupe, gestion des membres, chiffrement E2EE_V1, sauvegarde/récupération locale de clé, historique et pagination, pièces jointes chiffrées multiples, appels audio/vidéo individuels et signalisation temps réel.
- Correctifs de fiabilité/sécurité ajoutés pendant la revue finale : mise en attente des candidats ICE reçus avant acceptation d’un appel, validation et limitation des champs ICE côté serveur, exclusion de l’activité antérieure à l’adhésion dans les aperçus et compteurs non lus des groupes, vérification explicite des comptes et établissements actifs, migration 0027 rejouable pour ses contraintes.
- Cette clôture concerne l’implémentation du code sur la branche de travail. Elle ne signifie pas que la migration a été exécutée sur une base, que TURN/S3 sont configurés, ni que les appels ont été validés sur Android.
- Les appels de groupe restent hors périmètre. E2EE_V1 reste une première version sans HKDF explicite, ratchet ni forward secrecy; ne pas la présenter comme un protocole audité ou équivalent à Signal. Une évolution cryptographique doit être versionnée et préserver le déchiffrement des anciens messages.
- Aucun test automatisé, typecheck, build, test sur appareil, merge ou déploiement n’a été exécuté pendant cette phase.


## 18. Phase 3 — Publications : implémentation sur la branche de travail

- Fil général et fil Abonnements : pagination par curseur stable sur date + identifiant, 25 publications par page, ordre chronologique décroissant, membres et établissements actifs obligatoires, exclusion des communautés et filtrage réciproque des membres bloqués. Les résultats incluent les compteurs réels de réactions/commentaires et les données de sondage.
- Publications textuelles : création et modification du texte par l'auteur, suppression logique par l'auteur avec retrait du média privé associé lorsque la publication en possède un.
- Publications photo : téléversement JPG/JPEG, PNG et WebP, validation extension/MIME/signature binaire côté serveur, taille maximale 10 Mo, légende maximale 1 000 caractères pour rester dans les limites des en-têtes HTTP du flux brut. Les fichiers utilisent le stockage privé configuré; l'accès image vérifie à nouveau l'adhésion active, le statut du post, l'établissement et les blocages avant de générer un téléchargement signé ou servir le fichier local de développement.
- Publications vidéo : flux de téléversement et de lecture existant conservé, avec contrôle serveur du format et de la taille (100 Mo), vérification de l'objet stocké avant publication et livraison privée via URL signée.
- Sondages : une question de 5 à 240 caractères, de 2 à 6 choix distincts, date de clôture facultative, un vote par membre et par sondage; un membre peut modifier son choix tant que le sondage reste ouvert. Les totaux et résultats sont calculés depuis les votes enregistrés en base.
- Réactions : J’aime, J’adore et Bravo; un membre ne peut avoir qu'une réaction par publication. La migration nettoie d'éventuels doublons historiques avant de créer l'index unique. Le membre peut changer de type ou retirer sa réaction.
- Commentaires : lecture paginée par curseur (50 par page), filtrage des auteurs bloqués, création et mise à jour immédiate du compteur côté interface.
- Modération utilisateur : signalement d'une publication, modification du texte et suppression par son auteur; les opérations sont contrôlées côté serveur et les publications supprimées sont masquées du fil.
- Migration ajoutée : `0028_campuslink_publication_polls.sql` crée les tables de sondages/votes et impose l'unicité des réactions après nettoyage. Le lanceur `src/db/migrate.ts` appliquera la migration au prochain démarrage serveur si elle n'est pas déjà enregistrée; elle n'a pas été exécutée pendant cette phase.
- Limites de périmètre explicites : une publication photo accepte une photo, pas encore un album multi-images; les commentaires ne disposent pas encore de réponses imbriquées ni de modification/suppression par leur auteur. Les réactions et compteurs affichés sont ceux réellement enregistrés, sans contenu de démonstration.
- Revue statique du code et des contrats uniquement. Aucun test automatisé, typecheck, build, test Android, démarrage serveur, exécution de migration, merge ou déploiement n'a été effectué.


### Clôture de l’implémentation Phase 3

- Le périmètre de la Phase 3 est implémenté sur la branche : fil chronologique et Abonnements paginés, publications texte/photo/vidéo/sondage, affichage et vote des sondages, réactions J’aime/J’adore/Bravo, commentaires paginés, signalements, modification et retrait par l'auteur.
- Le flux de publications est optimisé par des requêtes groupées pour les réactions, commentaires et résultats de sondage; des index dédiés soutiennent la pagination du fil et des commentaires.
- Les contrôles serveur vérifient l'adhésion active, l'état actif de l'établissement, l'état de la publication, l'appartenance au groupe si applicable et les blocages réciproques selon l'opération.
- La migration 0028 est versionnée et idempotente pour ses créations d'objets/index; elle nettoie les réactions dupliquées avant d'imposer l'unicité. Elle reste à appliquer par le prochain démarrage serveur si elle n'est pas déjà enregistrée.
- La clôture porte sur l'implémentation statique du périmètre demandé, pas sur une validation d'exécution. Aucun test automatisé, typecheck, build, test Android, démarrage serveur, exécution de migration, merge ou déploiement n'a été effectué.


## Phases 4 et 5 — Profils et Découvrir

### Livré sur la branche de travail
- Profil personnel : consultation, compteurs de publications/abonnés/abonnements et modification de la biographie (300 caractères), réservée au propriétaire.
- Graphe social : abonnements existants conservés; endpoints de consultation des abonnés et abonnements; filtrage des comptes inactifs et des relations avec les membres bloqués.
- Collections : création, renommage, visibilité privée/publique, suppression, consultation, ajout et retrait de publications publiques; les publications de communautés/groupes sont exclues.
- Découvrir : recherche de publications publiques, extraction de hashtags présents dans les contenus, tendances calculées sur les 200 publications publiques récentes et sélection de publications les plus suivies à partir des réactions réellement enregistrées.
- Interface : édition de la biographie, consultation des listes abonnés/abonnements, gestion et consultation des collections, enregistrement d'une publication dans la collection sélectionnée et recherche de contenu/hashtags.
- Migration `0029_campuslink_profiles_collections.sql` ajoutée. Le lanceur de migrations applique les fichiers SQL en ordre lexical au démarrage serveur; aucune migration n'a été exécutée manuellement dans cette phase.

### Limites non masquées
- Les recommandations sont un classement d'engagement récent, pas un moteur personnalisé fondé sur les intérêts de chaque membre.
- La découverte des hashtags et des publications est limitée à un échantillon récent de 200 publications pour les tendances et 40 pour la recherche; elle n'est pas encore paginée.
- Les listes abonnés/abonnements affichent la première page; le chargement des pages suivantes n'est pas encore exposé dans l'interface.
- Les profils n'ont pas encore de téléversement d'avatar/couverture, ni de champs de présentation supplémentaires modifiables depuis CampusLink.
- La gestion de visibilité des collections est disponible; l'interface permet de les ouvrir et de les supprimer, mais pas encore de renommer une collection après création.
- Aucun test automatisé, build, typecheck, migration, test Android ou déploiement n'a été lancé. Le code reste à valider avant activation.


### Mise à niveau complémentaire — phases 4 et 5

- Phase 5 : la recherche de publications accepte maintenant un curseur composé de la date et de l'identifiant, avec une limite configurable bornée côté serveur (20 par défaut, 40 maximum). L'ordre est stable sur date + identifiant; les auteurs bloqués et les comptes/établissements inactifs restent exclus.
- Phase 5 : l'interface peut charger les pages suivantes sans remplacer les résultats déjà affichés. Les hashtags et la sélection d'engagement restent calculés sur la première page/requête, et ne sont pas artificiellement répétés à chaque page.
- Phase 4 : le renommage d'une collection est désormais accessible depuis l'interface et utilise la route PATCH déjà protégée par la propriété de la collection. La suppression d'une collection ouverte referme aussi son panneau de contenu.
- Limites restantes : les profils publics des autres membres ne disposent pas encore d'une vue complète dédiée dans l'interface; l'édition de la photo de profil/couverture n'est pas implémentée. La pagination des listes abonnés/abonnements est disponible dans l'API mais le bouton de chargement des pages suivantes reste à exposer dans l'interface.
- Revue statique uniquement. Aucun test automatisé, typecheck, build, migration, test Android, merge ou déploiement n'a été lancé.


### Clôture d'implémentation — phases 4 et 5

Cette section remplace les limites historiques des sections précédentes, qui décrivaient un état intermédiaire.

#### Phase 4 — Profils : périmètre implémenté
- Profils personnels et profils publics des membres actifs School Haïti : identité, rôle, établissement, biographie, avatar et compteurs réels.
- Modification de la biographie et téléversement d'avatar depuis CampusLink. L'avatar est limité à 1,5 Mo, aux formats JPEG/PNG/WebP, et vérifié côté serveur avant stockage privé.
- Publications personnelles chargées depuis une requête dédiée, avec pagination et interactions du fil conservées.
- Abonnements et désabonnements réels, notifications de nouvel abonné, compteurs synchronisés et listes abonnés/abonnements consultables avec pagination par curseur.
- Collections personnelles : création, renommage, changement de visibilité privé/public, suppression, ouverture, ajout et retrait de publications.
- Profils publics : consultation des publications personnelles publiques et des collections publiques; les collections privées restent accessibles uniquement à leur propriétaire.
- Les endpoints vérifient l'appartenance CampusLink active, le statut de l'établissement, les permissions du propriétaire et les blocages réciproques.

#### Phase 5 — Découvrir : périmètre implémenté
- Recherche globale avec filtres Tout, Personnes, Publications, Clips/Vidéos, Communautés, Établissements, Événements et Hashtags.
- Recherche des publications par contenu; recherche des personnes par nom/établissement; recherche des communautés par nom/description; recherche des établissements par nom; recherche des événements actifs à venir par titre, description, lieu ou communauté.
- Hashtags extraits des publications réelles récentes, sans données préremplies.
- Tendances calculées sur les 200 dernières publications actives visibles; recommandations fondées sur les réactions réellement enregistrées parmi les 80 publications actives récentes.
- Pagination stable des publications par date + identifiant, limite par défaut 20 et maximum 40; les filtres de recherche sont conservés pendant le chargement des pages suivantes.
- Les comptes inactifs, établissements inactifs, auteurs bloqués, groupes privés non accessibles et événements de groupes non accessibles sont exclus des résultats.

#### Validation et limites techniques explicites
- Revue statique du code et des routes effectuée après les modifications. Aucun test automatisé, typecheck, build, test Android, démarrage serveur, exécution de migration, merge ou déploiement n'a été lancé.
- La recherche utilise les index et requêtes SQL existants (notamment ILIKE); aucun moteur externe de recherche plein texte n'a été ajouté.
- Les tendances sont un indicateur de fréquence sur un échantillon récent et les recommandations un classement d'engagement explicable, pas un moteur de recommandation personnalisé.
- Aucun champ de bannière/couverture n'existe dans le schéma utilisateur actuel; la photo de profil/avatar est prise en charge, mais aucune couverture n'est inventée.
- Les résultats secondaires (personnes, communautés, établissements et événements) sont bornés à 12 éléments par recherche; la pagination détaillée est disponible pour le flux de publications et les listes de relations.


### Avancement complémentaire — phases 6 et 7

Cette section décrit les ajouts de la tranche actuelle. Elle ne clôt pas les phases 6 et 7.

#### Phase 6 — Campus Clips
- Un endpoint authentifié `POST /social/videos/upload-ticket` délivre une URL S3 présignée courte durée, liée à l'établissement actif, au type MP4/WebM et à une taille déclarée maximale de 100 Mo.
- Le navigateur tente désormais un envoi direct vers le stockage privé avec progression réelle du transfert. Si l'accès direct échoue (notamment en cas de CORS non configuré), il revient au téléversement proxy same-origin existant.
- La publication reste séparée de l'upload : le serveur vérifie l'objet S3, son établissement, sa taille, son type et sa signature de contenu avant de créer le post vidéo.
- Le client refuse les vidéos de plus de 90 secondes après lecture des métadonnées. Cette limite est une validation d'interface; elle n'est pas encore garantie par une analyse média côté serveur.
- Sur mobile, Campus Clips et le calendrier disposent maintenant de raccourcis dédiés dans l'en-tête, sans modifier les cinq destinations principales de la barre inférieure.
- Limites non résolues : pas de transcodage serveur, de miniatures générées, de HLS/DASH, de téléversement multipart reprenable ni de classement basé sur des événements de visionnage. Le bon fonctionnement du PUT présigné dépend du CORS réel du bucket; le proxy reste le chemin de secours. Aucune validation Android n'a été exécutée.

#### Phase 7 — Événements
- Nouvelle route `GET /social/events` qui rassemble les événements actifs des communautés publiques et des communautés dont le membre CampusLink est membre. Les événements de communautés privées ne sont pas exposés aux non-membres.
- Les résultats sont limités aux établissements actifs, créateurs actifs et auteurs non bloqués. La route renvoie les compteurs RSVP depuis la base, l'état de réponse personnel, le groupe d'origine et l'éligibilité à l'inscription.
- Nouveau calendrier mensuel dans CampusLink : navigation entre les mois, sélection d'une date, agenda du jour, pagination des résultats et création d'événements dans une communauté dont l'utilisateur est membre.
- Les inscriptions utilisent les routes RSVP existantes et restent soumises aux contrôles d'appartenance à la communauté.
- Limites non résolues : rappels automatiques avant événement, notifications métier à la création/modification/annulation, capacité maximale, liste d'attente et événements indépendants d'une communauté ne sont pas encore implémentés.

#### Vérification
- Revue statique des modifications et cohérence des routes effectuées. Aucun test automatisé, typecheck, build, test de stockage S3, test Android, migration, merge ou déploiement n'a été lancé.


#### Notifications d'événement — ajout complémentaire
- Les créations, modifications et annulations d'événements communautaires créent des notifications pour les membres actifs du groupe, à l'exception de l'auteur et des relations bloquées.
- Une nouvelle réponse RSVP (ou un changement de réponse) notifie le créateur de l'événement; les répétitions du même statut ne génèrent pas une nouvelle notification.
- Les liens de notification ouvrent directement la section Événements CampusLink.
- Les rappels programmés avant le début de l'événement restent à construire; les notifications livrées ici sont déclenchées par des actions métier immédiates.
