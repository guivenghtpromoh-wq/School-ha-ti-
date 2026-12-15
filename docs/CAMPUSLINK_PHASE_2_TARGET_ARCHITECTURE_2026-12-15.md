# CampusLink — Phase 2 : architecture fonctionnelle et technique cible

Date : 15 décembre 2026  
Branche de travail : `feat/campuslink-phases-1-2-dec-2026`  
Base fonctionnelle : audit Phase 1 et cahier des charges CampusLink.

## 1. Positionnement

CampusLink est le réseau social scolaire intégré à School Haïti. Il réutilise les comptes, sessions, établissements, classes, rôles et politiques de sécurité existants. Il ne crée ni deuxième authentification, ni annuaire parallèle, ni base d'identités autonome.

Les contenus sociaux et les contenus administratifs sont deux domaines différents. Une publication CampusLink ne donne jamais accès à un bulletin, une note, une absence, un dossier de santé ou une information financière.

## 2. Principes d'architecture

1. Le serveur est l'autorité pour l'identité, le rôle, l'organisation, les droits et l'audience.
2. Le client ne peut pas choisir son organisation, son rôle, l'auteur d'une action ou le périmètre de lecture.
3. Toute route vérifie la session, l'activité du compte, l'activité de l'établissement et l'autorisation sur l'objet demandé.
4. Les identifiants d'objets ne sont jamais des autorisations.
5. Les abonnements, les demandes d'amitié, les adhésions aux groupes et les appartenances aux classes sont des relations distinctes.
6. Les données académiques restent dans les services scolaires de School Haïti.
7. Les fichiers sont privés par défaut ; les URL temporaires sont délivrées après contrôle serveur.
8. Les fonctionnalités qui nécessitent une infrastructure non configurée sont désactivées et clairement signalées.
9. Aucun faux utilisateur, publication, événement, message, compteur ou résultat de recherche.
10. Les migrations sont additives, réversibles quand possible, testées sur base isolée et ne sont jamais appliquées en production sans autorisation.

## 3. Architecture logique

```mermaid
flowchart TB
  A[School Haiti Identity and Session] --> B[CampusLink Web and Mobile UI]
  B --> C[CampusLink API]
  C --> D[Authorization and Tenant Policy]
  D --> E[Social Domain]
  D --> F[Messaging Domain]
  D --> G[Community and Events Domain]
  D --> H[Learning Collaboration Domain]
  E --> I[(PostgreSQL / Drizzle)]
  F --> I
  G --> I
  H --> I
  E --> J[Private Object Storage]
  F --> J
  G --> J
  H --> J
  C --> K[Notifications and Realtime Gateway]
  K --> B
  D --> L[Audit Events]
```

### Responsabilités

- **Frontend React** : navigation, formulaires, aperçu, états, accessibilité, appels API ; aucune décision de permission.
- **API Express** : validation, autorisation, règles métier, transactions, pagination et journalisation.
- **PostgreSQL/Drizzle** : persistance relationnelle, contraintes uniques, clés étrangères et index.
- **Stockage objet privé** : images, vidéos et pièces jointes ; accès temporaire après vérification.
- **Temps réel** : messages, présence, appels et notifications uniquement via les services effectivement configurés.
- **School Haïti** : identité, établissement, classe, rôles et données scolaires de référence.

## 4. Navigation et inventaire des espaces

### Mobile — cinq destinations fixes

1. **Accueil** : fil, sélecteur de flux, publication et actualisation.
2. **Explorer** : recherche, filtres, membres autorisés, communautés, événements, hashtags et vidéos.
3. **Créer** : action centrale ouvrant le Studio et ses formats.
4. **Messages** : demandes de contact, conversations acceptées, groupes, pièces jointes et appels disponibles.
5. **Profil** : profil, publications, portfolio, relations visibles, enregistrements privés et paramètres.

Les Stories sont présentées dans l'accueil ou le profil ; Clips et événements sont accessibles depuis Explorer et leurs liens contextuels. Communautés ne devient pas une sixième destination mobile fixe.

### Web — navigation latérale

Accueil, Explorer, Communautés, Événements, Messages, Notifications, Enregistrements, Profil, Studio, Paramètres.

### Inventaire des pages et sous-vues

| Domaine | Pages / vues |
|---|---|
| Accueil | fil chronologique, abonnements, contenus de l'établissement, détails publication, commentaires, stories |
| Explorer | recherche globale, résultats par type, personnes, établissements, communautés, événements, hashtags, Clips |
| Créer / Studio | compositeur, photo, album, vidéo, sondage, annonce, événement, document, brouillons, bibliothèque |
| Messages | demandes reçues/envoyées, liste de conversations, conversation, groupe, membres, pièces jointes, paramètres de sécurité |
| Communautés | annuaire, page communauté, membres, demandes, règles, salons, ressources, annonces, événements |
| Événements | calendrier, recherche, détail, participants, inscription/annulation, gestion organisateur |
| Profil | profil public contrôlé, modifier mon profil, portfolio, publications, vidéos, abonnés/abonnements, paramètres de visibilité |
| Notifications | toutes, non lues, filtres, détail/action liée, préférences |
| Enregistrements | collections privées, éléments enregistrés, gestion des collections |
| Collaboration | projets, membres, tâches, jalons, documents, discussions, historique des contributions |
| Paramètres | apparence, langue, confidentialité, audience, blocage, signalements, notifications, médias, données |

## 5. Domaines métier et relations

### Identité et membre CampusLink

La source d'identité est `users` et la session School Haïti. L'accès CampusLink exige :
- session valide de portée SCHOOL ;
- compte actif ;
- organisation active ;
- appartenance autorisée au produit ;
- politique de rôle applicable à la fonctionnalité.

### Graphe social

- `follows` : relation unidirectionnelle d'abonnement.
- `socialBlocks` : blocage unidirectionnel, appliqué de manière réciproque dans les requêtes d'accès.
- `socialFriendRequests` (nouvelle entité cible) : demande initiée, destinataire, statut, dates et organisation de référence.
- `socialFriendships` (option matérialisée ou relation déduite) : relation mutuelle acceptée ; sa représentation doit empêcher les doublons.
- Les demandes ne sont pas des abonnements et les abonnements ne créent pas une autorisation de messagerie.

### Publications et interactions

Entités existantes à conserver : posts, comments, reactions, collections et signalements. Évolution cible : audience explicite, statut de modération, métadonnées média, édition/suppression, mentions et hashtags avec index adaptés. La visibilité doit être calculée côté serveur pour chaque lecteur.

### Messagerie

Entités existantes à conserver : socialConversations, socialConversationMembers, socialMessages, socialMessageAttachments et socialCalls.

Nouvelle règle de création d'une conversation directe :
1. Les deux comptes sont actifs et appartiennent au même établissement pour les comptes élèves.
2. Aucun blocage n'existe entre les deux comptes.
3. Le destinataire a accepté la demande de contact.
4. Les clés E2EE nécessaires sont configurées et vérifiées.
5. Le serveur crée/récupère la conversation idempotente et ajoute les deux membres.
6. Chaque lecture, historique, pièce jointe, appel et envoi vérifie l'appartenance active à la conversation et l'état du blocage.

Pour les élèves, l'annuaire de messagerie ne recherche que les utilisateurs actifs du même `organizationId`. La requête doit être filtrée dans SQL par l'organisation du membre connecté, pas par un filtre frontend. Les groupes de messagerie doivent également être limités à l'établissement de l'initiateur, sauf évolution de politique expressément autorisée et documentée.

### Communautés et événements

Conserver groups, groupMembers, groupJoinRequests, groupFiles, groupEvents et groupEventRsvps. Chaque opération vérifie l'appartenance, le statut du groupe, le rôle (owner/admin/moderator/member), l'organisation et la visibilité. Les demandes privées ne deviennent des adhésions qu'après acceptation.

### Collaboration éducative

Nouvelles entités cibles : projects, projectMembers, projectTasks, projectMilestones, projectResources, projectDiscussions et projectActivity. Elles doivent référencer l'organisation et, lorsqu'applicable, la classe ou le cours. Les documents académiques officiels ne sont pas copiés dans le graphe social ; les liens vers des ressources doivent respecter les autorisations scolaires.

### Stories et médias

Nouvelles entités cibles : stories, storyViews, storyReactions, mediaAssets, mediaProcessingJobs. Les stories expirent après 24 h par défaut, avec archive privée si l'auteur l'active. La livraison média doit vérifier audience, statut, organisation, blocage et expiration.

### Notifications

La notification est générée après réussite de l'action métier, de préférence dans la même transaction ou via un outbox fiable. Elle contient une référence à l'objet autorisé, jamais un contenu privé copié en clair inutilement.

## 6. Matrice de permissions cible

| Action | Élève | Parent | Professeur | Direction / personnel habilité |
|---|---|---|---|---|
| Voir fil public autorisé | Oui | Selon politique établissement | Oui | Oui |
| Créer publication sociale | Oui, selon règles | Selon politique | Oui | Oui |
| Voir bulletin et dossier d'un autre élève | **Non** | Non, sauf enfant lié et autorisation officielle | Non, sauf permissions métier explicites | Seulement selon autorisations scolaires |
| Chercher membres pour une demande de contact | Même établissement uniquement | Selon politique | Même établissement par défaut | Selon politique habilitée |
| Envoyer un DM à un élève | Après acceptation et politique de protection | Non par défaut sans relation/autorisation | Non par défaut sans relation/autorisation | Non par défaut sans relation/autorisation |
| Lire une conversation privée | Membres actifs seulement | Membres actifs seulement | Membres actifs seulement | Membres actifs seulement |
| Modérer une communauté | Si rôle de modération attribué | Si rôle attribué | Si rôle attribué | Si rôle attribué |
| Voir les statistiques privées d'un établissement | Non | Non | Selon autorisation | Selon permission métier |

La direction ou un administrateur ne reçoit pas automatiquement accès au contenu chiffré des conversations privées. Les rôles de modération doivent être attribués explicitement et journalisés.

### Cloisonnement des données scolaires

- Un élève lit uniquement son propre bulletin et ses données personnelles scolaires.
- Un parent lit uniquement les dossiers des enfants liés et autorisés.
- Un professeur lit les données des classes/matières qui lui sont assignées.
- La direction et les personnels habilités accèdent selon leurs permissions scolaires.
- CampusLink n'ajoute aucun endpoint de recherche sociale qui retourne notes, classements, bulletins, identifiants scolaires, téléphone, email, adresse ou dossier privé.

## 7. Contrats API cibles

Les noms ci-dessous décrivent des contrats à implémenter ou à adapter ; ils ne prétendent pas que toutes ces routes existent déjà.

| Domaine | Contrat cible | Règle centrale |
|---|---|---|
| Découverte | `GET /social/discover` | filtres par type, audience et blocage |
| Annuaire messagerie | `GET /social/messages/members?q=` | même organisation pour élèves, aucun champ privé |
| Demande de contact | `POST /social/friend-requests` | initiateur issu de la session, destinataire validé |
| Demandes reçues | `GET /social/friend-requests/incoming` | destinataire seulement |
| Demandes envoyées | `GET /social/friend-requests/outgoing` | initiateur seulement |
| Réponse | `POST /social/friend-requests/:id/accept` ou `/decline` | destinataire uniquement, transition contrôlée |
| Annulation | `DELETE /social/friend-requests/:id` | initiateur, uniquement si pending |
| Conversation directe | `POST /social/messages/conversations` | exige friendship accepted |
| Historique | `GET /social/messages/conversations/:id` | membre actif, blocage et date d'adhésion |
| Envoi | `POST /social/messages/conversations/:id/messages` | membre actif, E2EE, limites anti-abus |
| Profil | `GET /social/users/:id/profile` | données publiques sûres seulement |
| Avatar | `POST /social/users/me/avatar` | propriétaire du compte, format réel, limite et stockage privé |

Les opérations de changement d'état doivent être idempotentes ou protégées contre la double soumission.

## 8. Modèle de données cible — contraintes

- Chaque table sociale est rattachée à un propriétaire et/ou une organisation lorsque le contexte l'exige.
- Indexer les clés de recherche, les dates de pagination, les memberships et les statuts.
- Unicité : une demande active par paire directionnelle ; une amitié mutuelle unique ; une réaction par membre/publication ; une adhésion par membre/groupe ; une réponse RSVP par membre/événement.
- Les transitions d'état sont contrôlées en transaction.
- Les suppressions utilisent une politique explicite de conservation et de nettoyage des médias.
- Les tables de relations doivent avoir des contraintes empêchant l'auto-amitié, l'auto-demande et les doublons.
- Les migrations ne suppriment pas les anciennes conversations ni les contenus historiques.

## 9. Sécurité, confidentialité et protection des mineurs

- Refus par défaut et vérification serveur par objet.
- Requêtes SQL filtrées par organisation et audience avant chargement des résultats.
- Aucun accès à une conversation privée par simple ID.
- Blocage appliqué dans recherche, profil, fil, commentaires, invitations, messages, pièces jointes et appels.
- Limitation de débit sur recherche, demandes, acceptations, publications, commentaires, upload et signalements.
- Validation MIME réelle, taille, nom aléatoire, stockage privé, antivirus/scan disponible et suppression contrôlée.
- Aucun secret ou message en clair dans les logs.
- Paramètres de confidentialité accessibles ; réglages sûrs par défaut pour les comptes mineurs.
- Les interactions adultes/élèves doivent être gouvernées par des règles explicites d'établissement, de relation et de modération ; aucune messagerie non sollicitée par défaut.
- Les signalements et actions de modération sont auditables et comportent motif, auteur, date et statut.

## 10. Temps réel et infrastructure conditionnelle

| Fonction | Dépendance | Comportement si non configuré |
|---|---|---|
| Messagerie temps réel | WebSocket / signalisation et sessions | Repli en actualisation périodique si supporté, sinon état indisponible |
| Appels audio/vidéo | Signalisation, STUN et TURN valides | Masquer/désactiver l'appel avec raison |
| Notifications push | Service push, consentement et tokens | Notifications internes seulement |
| Live vidéo | Infrastructure de streaming, ingestion, transcodage, distribution et modération | Ne pas afficher comme fonction active |
| Salons audio | Transport temps réel adapté et modération | Ne pas afficher comme fonction active |
| Vidéo adaptative | Transcodage et stockage de variantes | Lecture source contrôlée sans promesse de qualité adaptative |

## 11. Architecture d'interface et états obligatoires

Chaque vue doit gérer :
- chargement initial ;
- contenu réel ;
- liste vide ;
- erreur réseau/serveur ;
- succès d'action ;
- absence de permission ;
- compte/établissement inactif ;
- média indisponible ;
- mode hors connexion ou réseau faible ;
- action en cours et prévention du double clic.

Les interfaces mobile et web partagent les contrats et composants de base, mais pas nécessairement la même composition. Les contrôles tactiles, clavier virtuel, safe areas et faible bande passante sont prioritaires sur mobile.

## 12. Découpage de modules recommandé

Après validation de la phase 3, extraire progressivement le composant principal vers :
- `features/campuslink/feed`
- `features/campuslink/discovery`
- `features/campuslink/profile`
- `features/campuslink/messaging`
- `features/campuslink/communities`
- `features/campuslink/events`
- `features/campuslink/studio`
- `features/campuslink/clips`
- `features/campuslink/collaboration`
- `features/campuslink/settings`
- `features/campuslink/shared`

Côté serveur, isoler services et politiques par domaine sans dupliquer le routeur Express ou la session School Haïti. Toute extraction doit préserver les routes publiques existantes jusqu'à migration et tests.

## 13. Critères d'acceptation de l'architecture

- Le schéma des domaines et la source d'identité sont documentés.
- Les destinations mobile et web sont définies.
- Les modules et sous-pages sont inventoriés.
- Les rôles et frontières d'accès sont explicités.
- Les demandes de contact sont distinctes des abonnements.
- Les règles de messagerie élève sont limitées au même établissement et à une relation acceptée.
- Les conversations privées restent limitées aux membres.
- Les données scolaires restent dans le domaine School Haïti.
- Les fonctionnalités conditionnelles ne sont pas annoncées comme opérationnelles.
- Les entités existantes à conserver et les nouvelles entités cibles sont séparées.
- Les migrations et les changements de données réelles restent soumis à tests et autorisation.

## 14. Statut Phase 2

Cette phase livre l'architecture cible, les règles de domaine, l'inventaire des espaces, les contrats API et les critères d'acceptation. Elle ne modifie pas encore les routes ni le schéma de production. Les implémentations correspondantes seront réalisées dans les phases suivantes, avec migrations et tests dédiés.