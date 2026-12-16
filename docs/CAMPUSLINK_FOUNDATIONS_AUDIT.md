# CampusLink — audit des fondations et contrat d'intégration

Date de mise à jour : 16 décembre 2026
Branche examinée : `feat/campuslink-social-rebuild`
Portée : code source, schéma Drizzle, migrations suivies et routes backend. Cet audit est statique. Il ne constitue ni une recette d'exécution, ni une certification de sécurité, ni une validation de production.

## 1. Architecture réellement présente

CampusLink est une surface intégrée au produit School Haïti. Il n'a pas de projet frontend, de compte ni de système de rôles indépendant.

| Couche | Source existante | Responsabilité |
|---|---|---|
| Routage applicatif | `src/App.tsx` | Monte `CampusLinkApp` sous `/campuslink/*` uniquement pour un compte connecté non-plateforme ayant un `organizationId`. |
| Identité frontend | `src/context/AuthContext.tsx` | Charge `/auth/me`, ouvre la session Firebase via `/auth/firebase/session`, expose l'utilisateur et l'établissement à l'application. |
| Authentification Firebase | `src/firebaseAuth.ts` et `src/server/firebaseAdmin.ts` | Firebase fournit la preuve d'identité; le serveur rattache cette identité au compte scolaire local. |
| Session et autorisation | `src/server/auth.ts`, `src/server/authorization.ts` | Session serveur, périmètre SCHOOL/PLATFORM, statut actif et contrôle de l'établissement. |
| Client HTTP | `src/api/client.ts` | Appels frontend à l'API School Haïti. |
| Contrat social typé | `src/components/social/campuslink-api.ts` | Façade typée pour fil, groupes, événements et découverte; aucune autorisation n'est déléguée au client. |
| Interface sociale | `src/components/social/CampusLinkApp.tsx` et composants de présentation | Écrans et interactions de CampusLink. |
| Persistance | PostgreSQL via Drizzle : `src/db/schema.ts` | Identités, publications, relations, groupes, messages, événements et notifications. |
| API métier | `src/server/routes.ts` | Contrôles d'accès, validation, opérations et réponses sociales. |
| Médias | `src/server/storage.ts` | Stockage privé et liens temporaires contrôlés par le serveur. |
| Temps réel | serveur persistant et `src/server/signaling.ts` | Signalisation des appels et événements de messagerie; la compatibilité de l'hôte de déploiement doit être validée séparément. |

## 2. Identité, établissement et permissions

Le parcours d'accès observé est le suivant :

1. School Haïti authentifie le membre avec Firebase Authentication.
2. Le frontend échange le jeton Firebase contre une session applicative via `/auth/firebase/session`.
3. Le serveur vérifie le compte local, le périmètre, l'établissement et l'état de la session.
4. `AuthContext` expose l'utilisateur et l'établissement à CampusLink.
5. La route frontend refuse l'espace aux comptes absents, aux identités plateforme et aux comptes sans établissement.
6. Les routes sociales privées exigent `requireAuth`; les opérations CampusLink contrôlent en plus le périmètre SCHOOL et, selon le parcours, `requireActiveCampusLinkMember`.
7. Les autorisations d'objets (auteur, membre de groupe, participant de conversation, blocage et visibilité) sont décidées côté serveur.

**Source d'autorité :** PostgreSQL et les contrôles backend restent la source d'autorisation. Un rôle, un identifiant de groupe, un auteur, un établissement ou une visibilité envoyés par le navigateur ne constituent jamais une preuve.

**Conséquence :** ne pas ajouter un deuxième AuthProvider, un login CampusLink, des comptes autonomes, un rôle stocké dans localStorage ou des règles de permission exclusivement frontend.

## 3. Persistance sociale déjà présente

Le schéma `src/db/schema.ts` contient notamment :

| Domaine | Tables observées |
|---|---|
| Publications | `posts`, `comments`, `reactions` |
| Sondages | `social_polls`, `social_poll_options`, `social_poll_votes` |
| Relations et confiance | `follows`, `social_blocks`, `social_reports` |
| Collections | `social_collections`, `social_collection_posts` |
| Communautés | `groups`, `group_members`, `group_join_requests`, `group_files`, `group_events`, `group_event_rsvps` |
| Messagerie sociale | `social_conversations`, `social_conversation_members`, `social_messages`, `social_message_attachments`, `social_calls` |
| Studio | `campuslink_studio_drafts`, `campuslink_studio_saved_drafts` |
| Notifications | `notifications`, `campuslink_notification_preferences` |

Les migrations CampusLink déjà présentes vont de `0022_campuslink_private_messaging.sql` à `0032_campuslink_notification_preferences.sql`. `0033_firebase_uid.sql` rattache la table `users` à l'UID Firebase. La présence d'une migration ne prouve pas qu'elle a été appliquée à une base donnée : aucun changement de base n'est effectué par cet audit.

## 4. Inventaire des routes API observées

Toutes les routes listées ci-dessous sont déclarées avec `requireAuth`. Les handlers ajoutent des vérifications spécifiques; la liste n'implique pas que chaque scénario ait été exécuté.

| Domaine | Routes et parcours observés |
|---|---|
| Fil et publications | `GET /social/posts` (filtre média `VIDEO` et pagination), `POST /social/posts`, `POST /social/posts/photo`, `POST /social/posts/video`, `PATCH/DELETE /social/posts/:id`, `POST /social/posts/:id/react` |
| Médias | `POST /social/videos/upload-ticket`, `POST /social/videos/upload`, `GET /social/videos/:postId`, `GET /social/photos/:postId` |
| Commentaires, sondages, signalements | `GET/POST /social/posts/:id/comments`, `POST /social/posts/poll`, `POST /social/posts/:id/poll/vote`, `POST /social/posts/:id/report` |
| Groupes | `GET/POST /social/groups`, `GET /social/groups/:id/details`, `GET /social/groups/:id/members`, `POST /social/groups/:id/join`, `DELETE /social/groups/:id/membership`, gestion des membres et publications de groupe |
| Demandes et ressources | `GET/POST /social/groups/:id/requests`, décision et annulation, listes/téléversements/téléchargements/suppressions de fichiers |
| Événements | `GET /social/events`, routes d'événements de groupe et RSVP |
| Profils et relations | `GET /social/users/:id/profile`, publications, collections, relations, avatar et profil propre, follow/unfollow, blocage/déblocage |
| Découverte | `GET /social/discover`, `GET /social/people` |
| Studio | brouillon courant et bibliothèque : GET/PUT/DELETE, POST/PATCH/DELETE |
| Notifications | préférences, liste, compteur non lu, lecture individuelle et lecture globale |
| Messagerie | membres, conversations directes et de groupe, membres/roles, messages, pièces jointes, serveurs ICE et appels |
| Modération plateforme | Interface `CAMPUS_MODERATION` dans `src/components/platform/PlatformAdminLayout.tsx`; `/platform/campuslink/reports` et `/platform/campuslink/moderation/history`, protégées par `requirePlatformAdmin` |

Les chemins exacts, contrats de réponse et contrôles doivent rester alignés sur les handlers dans `src/server/routes.ts`. Ne pas créer de routes concurrentes pour des opérations déjà couvertes.

## 5. Contrat frontend

Le fichier `campuslink-api.ts` centralise les contrats actuellement migrés :
- `getCampusLinkFeed` : fil récent/abonnements, pagination, filtre auteur et flux vidéo filtré côté serveur;
- `getCampusLinkGroups` : liste paginée des communautés;
- `getCampusLinkEvents` : événements bornés par intervalle et curseur;
- `getCampusLinkDiscover` : recherche typée par catégorie.
- `getCampusLinkPeople` : annuaire des membres, avec compteurs d'abonnés et d'abonnements et état de suivi.

Les réponses de découverte et d'annuaire ont des interfaces alignées sur les champs réellement renvoyés par les handlers observés. Les fonctions utilisent `apiFetch` et les routes existantes. Elles ne contiennent aucune règle d'accès, aucun secret, aucune requête directe à PostgreSQL et aucune donnée de démonstration. Les autres opérations peuvent être migrées progressivement sans réécrire les handlers backend.

## 6. Frontière entre espace scolaire et administration centrale

- Les membres des établissements accèdent à CampusLink par `/campuslink/*`; l'application hôte vérifie un compte connecté, un périmètre non-plateforme et un `organizationId`.
- Les identités de plateforme utilisent une session dédiée et accèdent à `/platform-admin/*`; elles ne doivent pas être introduites dans le contexte de membre scolaire.
- La modération centrale CampusLink est déjà présente dans `PlatformAdminLayout.tsx` sous l'onglet `CAMPUS_MODERATION`. Elle affiche les signalements en attente, permet de classer ou retirer une publication et présente l'historique des décisions.
- Les routes de modération vérifient l'identité plateforme côté serveur. La visibilité de l'onglet dans l'interface ne remplace pas cette vérification.

## 7. Découpage frontend et dette connue

- `CampusLinkApp.tsx` demeure le contrôleur d'écran principal et contient encore une grande partie des états et interactions. Le découpage en composants doit se faire par parcours, sans remplacer les fonctionnalités existantes par des écrans factices.
- `SocialFeed.tsx` est un composant historique distinct. L'audit initial indique que la route `/campuslink/*` monte `CampusLinkApp.tsx`; ne pas supprimer `SocialFeed.tsx` sans rechercher et vérifier tous ses usages.
- Le shell de présentation est extrait dans `CampusLinkHeader.tsx`, `CampusLinkDesktopNavigation.tsx`, `CampusLinkMobileNavigation.tsx` et `CampusLinkGroupFilters.tsx`.
- Les rôles et textes de contexte proviennent du compte School Haïti via `campuslink-role-context.ts`; ils ne donnent aucun droit supplémentaire.
- Les appels et le temps réel dépendent d'un serveur persistant/WebSocket. Un handler HTTP serverless seul ne prouve pas que la signalisation sera disponible dans tous les environnements.

## 8. Points de contrôle avant ouverture générale

| Contrôle | État de l'audit statique |
|---|---|
| Une seule identité School Haïti | Présente dans l'architecture observée |
| Vérification d'un compte scolaire actif | Helper backend observé; couverture de chaque handler à maintenir |
| Isolation par ressource et par membre | Contrôles observés dans plusieurs familles; recette négative exhaustive non exécutée |
| Visibilité des groupes privés | Contrôles présents dans les handlers de groupe; tests de fuite à exécuter |
| Blocage appliqué à tous les parcours | Helper et filtres observés; couverture complète à prouver |
| CORS du stockage média | Non inspecté |
| Analyse antivirus/transcodage des médias | Non démontrée par l'inspection statique |
| Lecture/téléchargement réel sur Android | Non validé sur appareil |
| WebSocket/WebRTC sur l'hôte cible | Non validé |
| Migrations sur une base vierge et une copie existante | Non exécuté pendant cet audit |
| Recette complète par rôle | Non exécutée |
| Tests automatisés et build de cette branche | Non exécutés dans cette étape |

## 9. Règles de changement

1. Préserver School Haïti comme application hôte et PostgreSQL comme persistance sociale existante.
2. Réutiliser Firebase Auth et la session serveur déjà intégrées.
3. Vérifier les permissions dans les handlers backend, y compris les accès indirects et les fichiers.
4. Ne pas exécuter de migration sur une base réelle sans sauvegarde vérifiée et plan approuvé.
5. Ne pas ajouter de faux membres, posts, statistiques, messages, événements ou comptes.
6. Ne pas afficher une capacité temps réel ou média comme disponible sans infrastructure réelle.
7. Conserver les endpoints existants et documenter tout nouveau contrat avant de le brancher.
8. Les validations de cette phase restent statiques tant que l'exécution des tests et la recette ne sont pas autorisées.

## 10. Critères de sortie des fondations

- Les couches frontend, API, persistance, identité et stockage sont cartographiées.
- Les contrats frontend réutilisent les endpoints existants et sont typés.
- Les rôles et établissements restent fournis par School Haïti.
- Les permissions et règles de visibilité restent backend.
- Les tables et migrations existantes sont documentées sans prétendre qu'elles sont appliquées.
- Les risques non vérifiés sont explicitement consignés.
- Aucun changement de production, de secret ou de base réelle n'est effectué.
