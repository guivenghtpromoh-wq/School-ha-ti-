# CampusLink — Phase 1 : audit du dépôt

Date de vérification : 15 décembre 2026  
Branche de travail : `feat/campuslink-phases-1-2-dec-2026`  
Branche de référence : `feat/school-haiti-complete-platform`  
Commit de référence vérifié : `5af7b0b5b74f675fa39f319f9d8e44c97066eb32`

## 1. Objectif et méthode

Cet audit établit l'état réel du code CampusLink avant la définition de son architecture cible. Il distingue :
- les éléments observés directement dans le dépôt ;
- les fonctionnalités présentes dans le code mais qui restent à valider en exécution ;
- les fonctionnalités absentes du schéma ou des routes inspectés ;
- les exigences nouvelles à prendre en compte avant toute implémentation.

Périmètre consulté : configuration du projet, composants sociaux, schéma Drizzle, routes Express, tests d'intégration CampusLink et documentation produit existante. La vérification est une inspection statique du code source et des contrats API. Aucun test Vitest, contrôle TypeScript, build, migration, test Android réel ou déploiement n'a été exécuté dans cette phase.

## 2. État du dépôt et socle technique

- Dépôt : `guivenghtpromoh-wq/School-ha-ti-`.
- Branche produit étudiée : `feat/school-haiti-complete-platform`.
- Branche de travail créée pour les phases 1 et 2 : `feat/campuslink-phases-1-2-dec-2026`.
- Frontend : React 19, TypeScript, Vite 8 et React Router.
- Backend : Node.js/Express, TypeScript.
- Données : PostgreSQL avec Drizzle ORM.
- Identité : comptes School Haïti et sessions contrôlées par le serveur ; Firebase Admin est présent dans le socle.
- Stockage : adaptateur de stockage serveur avec prise en charge du stockage objet et des fichiers.
- Tests : Vitest et Supertest ; plusieurs suites d'intégration existent déjà.
- Scripts disponibles : `npm run typecheck`, `npm test`, `npm run build`.

CampusLink est intégré au même dépôt et au même système d'identité que School Haïti. Il ne doit pas créer un second système de comptes.

## 3. Cartographie des composants et modules existants

### Frontend observé

| Élément | État observé | Limite / vérification restante |
|---|---|---|
| `CampusLinkApp.tsx` | Composant principal, environ 235 Ko de source, rassemble navigation et plusieurs espaces | Composant trop concentré ; extraire progressivement des modules après tests de non-régression |
| `CampusLinkVideoEditor.tsx` | Éditeur local multi-séquences | Dépend de MediaRecorder, Canvas capture et Web Audio ; compatibilité Android non vérifiée |
| `SocialFeed.tsx` | Ancien composant de fil distinct | Ne pas le réintroduire sans cartographier ses usages |
| Compositeur et brouillons | Brouillon local et synchronisation serveur ; bibliothèque de brouillons | Les médias sources ne sont pas restaurés avec le brouillon textuel |
| Profil | Chargement de profil, modification du profil et avatar | Le remplacement/suppression et le nettoyage des anciens objets de stockage doivent être vérifiés |
| Découverte | Recherche API avec filtres personnes, publications, vidéos, communautés, établissements, événements et hashtags | Le périmètre de visibilité doit être formalisé par type de résultat |
| Messagerie | Liste, historique, pièces jointes chiffrées, clés E2EE et signalisation d'appels | Création directe sans demande d'amitié acceptée ; annuaire de messagerie interétablissements |
| Groupes | Écrans et parcours de création/adhésion existants | Vérifier toutes les opérations de membre et la cohérence de l'organisation des participants |
| Événements | Écrans de calendrier et d'événements présents | Vérifier les règles de visibilité, inscription et notifications bout en bout |
| Vidéos | Flux filtrant les publications vidéo et lecteur natif | Pas de preuve d'un classement algorithmique ou d'un transcodage adaptatif |
| Navigation | Dix sections dans la navigation source : Fil, Découvrir, Clips, Événements, Créer, Communautés, Messages, Notifications, Profil, Sécurité | Ne correspond pas à la navigation mobile cible en cinq destinations |

### Navigation cible à respecter

Mobile : **Accueil, Explorer, Créer, Messages, Profil**. Le bouton Créer reste l'action centrale. Les communautés, clips et événements doivent rester accessibles sans ajouter de destinations permanentes à la barre mobile.

Web : navigation latérale comprenant Accueil, Explorer, Communautés, Événements, Messages, Notifications, Enregistrements, Profil, Studio et Paramètres.

## 4. Routes et données déjà présentes

Le schéma `src/db/schema.ts` comprend notamment :
- `posts`, `comments`, `reactions`, `follows` ;
- `socialBlocks`, `socialReports`, `socialCollections` et leurs éléments ;
- `groups`, `groupMembers`, `groupJoinRequests`, `groupFiles`, `groupEvents`, `groupEventRsvps` ;
- `socialConversations`, `socialConversationMembers`, `socialMessages`, `socialMessageAttachments`, `socialCalls` ;
- `campusLinkStudioDrafts`, `campusLinkStudioSavedDrafts` et préférences de notifications.

Les routes sociales observées dans `src/server/routes.ts` couvrent notamment le fil, les publications, les vidéos, les profils, les avatars, les annuaires, les groupes, les événements, les notifications et la messagerie.

### Fonctionnalités confirmées au niveau du code

1. **Fil social** : route `GET /social/posts`, pagination par curseur et modes récents/abonnements.
2. **Publications** : création texte et publication vidéo ; le serveur valide les membres actifs et les médias vidéo.
3. **Profil** : route `GET /social/users/:id/profile` qui renvoie un profil social limité (nom, rôle, avatar, biographie, établissement) et non les coordonnées scolaires privées.
4. **Photo de profil** : `POST /social/users/me/avatar` existe. Le serveur accepte PNG/JPEG/WebP, vérifie la signature via le validateur de fichier, limite la taille à 1,5 Mo, stocke l'image et met à jour `users.avatarUrl`. Ce parcours existe dans le code ; il reste à tester sur un vrai compte et un vrai stockage.
5. **Brouillons Studio** : persistance d'un brouillon personnel et d'une bibliothèque de brouillons.
6. **Groupes et sondages** : schéma, routes et tests d'intégration présents.
7. **Messagerie** : conversations et membres persistés ; messages chiffrés côté client ; téléchargements de pièces jointes soumis à l'appartenance à la conversation.
8. **Appels** : signalisation WebRTC et configuration STUN/TURN conditionnelle présentes ; la disponibilité réelle des appels dépend de la configuration TURN et des essais réseau.

La présence d'un endpoint ou d'un bouton ne prouve pas à elle seule que le parcours complet fonctionne sur un appareil réel.

## 5. Écarts critiques identifiés

### CL-SEC-01 — Recherche de membres de messagerie trop large

La route `GET /social/messages/members` filtre les utilisateurs actifs et les établissements actifs, mais ne limite pas la requête à `req.user.organizationId`. Elle peut donc retourner des membres d'autres établissements. Cela contredit la règle demandée pour les élèves : rechercher uniquement les membres de leur propre établissement avant d'envoyer une demande de contact.

**Correction d'architecture :** annuaire de messagerie limité à la même organisation, filtre serveur obligatoire, sans possibilité de contourner la restriction par un identifiant.

### CL-SEC-02 — Conversation directe créée sans demande acceptée

La route `POST /social/messages/conversations` permet actuellement de créer ou récupérer une conversation directe après vérification du statut actif et du blocage. Le code inspecté ne vérifie pas l'existence d'une demande de contact acceptée.

**Correction d'architecture :** introduire une relation de demande de contact explicite (en attente, acceptée, refusée, annulée) ; l'ouverture d'une nouvelle conversation directe exige une relation acceptée. L'acceptation doit être effectuée par le destinataire. Les conversations existantes doivent être traitées par une migration logique prudente, sans supprimer l'historique.

### CL-SEC-03 — Modèle d'amitié absent

La recherche dans le schéma inspecté ne révèle pas de table `friend_requests`, `friendships` ou `message_requests`. La table `follows` représente un abonnement unidirectionnel et ne doit pas être réutilisée comme preuve d'amitié mutuelle.

**Correction d'architecture :** séparer abonnements et contacts acceptés.

### CL-SEC-04 — Tests existants alignés sur une règle différente

Le plan de test existant autorise explicitement la recherche de membres de tous les établissements actifs. Cette attente est incompatible avec la nouvelle règle de messagerie de même établissement. Le test doit être remplacé par des scénarios positifs/négatifs interétablissements avant l'ouverture de la fonctionnalité.

### CL-SEC-05 — Conversations de groupe

Les routes de création de groupe et de participants nécessitent une revue ciblée afin de garantir que les participants autorisés partagent l'organisation et que chaque opération vérifie le rôle de l'auteur. L'audit statique actuel ne suffit pas à certifier toutes ces opérations.

### CL-SEC-06 — Accès aux données scolaires

Les données scolaires (bulletins, notes, absences, dossiers et classements) restent sous les routes et autorisations métier de School Haïti. CampusLink ne doit jamais les exposer dans la recherche sociale. Les résultats académiques d'un élève doivent rester strictement limités à l'élève concerné et aux responsables scolaires autorisés par les règles métier. La revue détaillée des routes scolaires est un contrôle de sécurité à reprendre en phase 9 et à tester avant livraison finale.

## 6. Limites produit observées

- Le code actuel ne fournit pas de modèle de stories persistantes identifié dans le schéma consulté.
- Aucun modèle de demande d'amitié n'a été identifié.
- L'éditeur vidéo assemble jusqu'à cinq sources, coupe les segments et exporte en WebM via le navigateur ; la durée totale est limitée à 90 secondes et le fichier final doit rester sous 100 Mo. L'éditeur ne constitue pas encore un studio complet de montage avec sous-titres, titres incrustés, pistes, transitions ou couvertures éditables.
- Les appels reposent sur une infrastructure réseau réelle et ne peuvent pas être annoncés comme garantis tant que TURN et les tests multi-réseaux ne sont pas validés.
- Les directs vidéo et salons audio ne sont pas certifiés opérationnels dans le périmètre inspecté.
- Les préférences de confidentialité et les paramètres sociaux complets restent à structurer.
- Le thème visuel observé est principalement clair et repose encore sur de nombreuses classes de surfaces ; le thème sombre n'est pas validé comme système complet.

## 7. Risques de conception et de maintenance

1. Concentration de nombreux états et parcours dans `CampusLinkApp.tsx`.
2. Contrats API et navigation parfois couplés directement au composant.
3. Documents antérieurs avec des règles contradictoires (notamment palette violette dans une ancienne architecture, navigation mobile ancienne et recherche interétablissements pour les messages).
4. Couverture de tests ciblée sur certaines fonctions sociales, mais pas de preuve que chaque action visible est testée de bout en bout.
5. Absence de validation sur appareil Android réel et réseau faible dans les résultats consultés.
6. Risque de fichiers orphelins lors du remplacement de photos ou médias ; vérifier les références et la politique de suppression avant toute modification.

## 8. Décisions de conservation

- Conserver l'authentification School Haïti et l'identifiant utilisateur unique.
- Conserver PostgreSQL/Drizzle et les entités sociales valides.
- Conserver le fil, les réactions, les commentaires, les groupes, les événements, les brouillons, les profils, l'avatar et le chiffrement existants.
- Ne pas supprimer `SocialFeed.tsx` sans recherche d'usages complète.
- Ne pas remplacer l'éditeur vidéo sans comparaison fonctionnelle et tests.
- Ne pas ajouter de comptes, messages, groupes, publications ou statistiques fictifs.
- Ne pas modifier les données réelles de production pendant l'audit.

## 9. Vérification et statut

| Contrôle | Résultat |
|---|---|
| Branche et commit de référence | Vérifiés |
| Configuration et dépendances principales | Inspectées |
| Composant CampusLink principal | Inspecté |
| Schéma social | Inspecté |
| Routes de profil, avatar, fil et messagerie | Inspectées |
| Tests CampusLink existants | Inspectés |
| Recherche d'un modèle d'amitié dans le schéma | Aucun modèle identifié |
| Tests automatisés | Non exécutés |
| TypeScript / build | Non exécutés |
| Android réel / réseau faible | Non testé |
| Déploiement | Aucun |

**Conclusion Phase 1 :** audit statique et registre de recherche livrés. Les risques identifiés sont transmis à l'architecture cible. Les tests d'exécution et la validation des fonctionnalités restent à effectuer dans les phases de réalisation et de validation.