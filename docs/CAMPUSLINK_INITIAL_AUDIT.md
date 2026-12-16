# CampusLink — audit initial du dépôt

Date: 2026-12-13
Branche d'audit: feat/campuslink-social-rebuild
Base: feat/bulk-enrollment-installment-gated-reports

## Périmètre observé
Inspection statique des fichiers du dépôt. Aucun test automatisé, aucune migration et aucun déploiement n'ont été exécutés pendant cet audit.

## Architecture observée
- Route frontend: /campuslink/* rend src/components/social/CampusLinkApp.tsx.
- Un autre composant de fil existe: src/components/social/SocialFeed.tsx.
- Le backend social est principalement défini dans src/server/routes.ts.
- Le stockage vidéo utilise des URL S3 signées via src/server/storage.ts.
- Le dépôt possède déjà une architecture produit et un plan de validation CampusLink.

## Constats vérifiés dans le code

### 1. Deux composants de fil social
CampusLinkApp.tsx et SocialFeed.tsx implémentent chacun chargement du fil, publication, réactions et commentaires. La route /campuslink/* utilise CampusLinkApp.tsx. Il faut cartographier les usages de SocialFeed avant suppression ou fusion; ne pas supposer qu'il est inutilisé ailleurs.

### 2. Blocage de publication vidéo sans légende
Dans CampusLinkApp.tsx, publish() retourne immédiatement si draft.trim() est vide, même si videoFile est sélectionné. Le bouton Publier est aussi désactivé lorsque le texte est vide. Le backend /social/posts/video exige actuellement un champ content non vide. Résultat: une vidéo seule ne peut pas être publiée. La légende doit devenir facultative de façon cohérente côté client et serveur.

### 3. Téléversement direct S3
Le client demande /social/videos/upload-url, envoie le fichier par PUT direct vers l'URL signée et finalise via /social/posts/video. Le code limite les formats MP4/WebM et la taille à 100 Mo. Le téléversement direct dépend de la configuration CORS du bucket et des en-têtes signés. Une erreur client indique actuellement de vérifier CORS, mais la configuration réelle du bucket n'a pas été inspectée.

### 4. Vérification du média
Le serveur vérifie l'existence du fichier avec HEAD, contrôle le type, la taille et quelques octets de signature. Ce contrôle est utile mais ne remplace pas un antivirus, un décodage réel, une analyse de sécurité ou un transcodage.

### 5. Lecture et téléchargement
Le composant affiche une balise video avec controls et source /api/social/videos/:postId. Le serveur vérifie l'adhésion active, le blocage et le média, puis redirige vers une URL signée S3. Aucun bouton de téléchargement explicite n'a été repéré dans ce composant. La route ne semble pas distinguer lecture et téléchargement par Content-Disposition. La lecture peut donc fonctionner sans fournir une action de téléchargement claire; le comportement exact du navigateur dépend aussi des en-têtes du stockage.

### 6. Légende facultative
Le schéma de finalisation vidéo accepte `content` facultatif, avec une limite maximale de 5 000 caractères. Le frontend a été aligné pour autoriser une vidéo sans légende.

## Risques et éléments non encore vérifiés
- Configuration CORS réelle du bucket S3/Filebase.
- Compatibilité du navigateur Android avec les formats réellement téléversés.
- En-têtes Range/Content-Length/Content-Type servis par le fournisseur de stockage.
- Téléchargement forcé avec nom de fichier et respect du choix de l'auteur.
- Reprise d'upload après coupure: le client actuel utilise un PUT simple, pas un protocole multipart résumable.
- Présence et branchement réel de toutes les routes pour groupes, profils, notifications et messages.
- Couverture des composants, états d'erreur et navigation sur petit écran.
- Tests de sécurité du blocage sur toutes les surfaces sociales.

## Actions immédiates recommandées
1. Autoriser une vidéo sans légende dans l'UI et le contrat API.
2. Ajouter un vrai parcours de téléchargement contrôlé, distinct de la lecture.
3. Vérifier CORS et les en-têtes du bucket sans exposer de secrets.
4. Unifier les composants de fil après cartographie de leurs usages.
5. Établir une matrice UI/API/permissions/tests pour chaque fonctionnalité.
6. Valider en environnement de test isolé avant toute migration ou mise en production.

## Addendum — refonte de navigation (2026-12-13)

- La route `/campuslink/*` de `src/App.tsx` monte `CampusLinkApp.tsx`.
- Dans cette branche, `DashboardLayout.tsx` ne référence pas `SocialFeed`; le composant `SocialFeed.tsx` reste présent comme ancien composant et ne doit pas être réintroduit dans le parcours CampusLink.
- La navigation mobile a été réorganisée autour de cinq destinations: Fil, Découvrir, Créer, Communautés et Messages. Notifications et Profil sont accessibles depuis l'en-tête.
- Une rubrique Vidéos filtre les publications vidéo déjà retournées par l'API sociale. Elle ne prétend pas encore fournir un algorithme de recommandation ou un lecteur vertical à défilement automatique.
- L'écran Créer réutilise le même parcours de publication et de téléversement que le fil; il n'introduit pas une seconde implémentation de publication.
- Aucun endpoint ni schéma de données n'a été ajouté pendant cette étape. Aucun test automatisé, aucune migration et aucun déploiement n'ont été lancés.

## Addendum — Campus Clips (2026-12-13)

- Ajout d'un parcours vidéo vertical à défilement par cartes avec accrochage de défilement (scroll snap), sans lecture automatique imposée.
- Le lecteur natif HTML5 conserve les commandes, prend en charge le plein écran sur mobile via `playsInline`, et charge les métadonnées avant lecture.
- Chaque carte expose le créateur, l'établissement, les réactions, les commentaires, le signalement et le lien de téléchargement déjà prévu par l'API.
- Les commentaires utilisent les routes sociales existantes; aucun faux compteur ni contenu de démonstration n'a été ajouté.
- La rubrique dépend des publications renvoyées par l'API avec `mediaType === 'VIDEO'`; aucune recommandation algorithmique, conversion/transcodage ou lecture adaptative n'est revendiquée.
- Aucun test navigateur ou appareil Android n'a été exécuté. Le lecteur et le téléchargement doivent encore être validés avec des médias réellement stockés et les autorisations du backend.


## Addendum — Studio vidéo mobile (2026-12-13)

- L'écran Créer est présenté comme un Studio CampusLink et permet de lancer la capture vidéo du navigateur/appareil mobile ou de choisir une vidéo existante via le sélecteur natif (`capture="environment"`). Le comportement exact du sélecteur dépend du navigateur et de l'appareil.
- Une vidéo sélectionnée est prévisualisée localement avec le lecteur HTML5 avant l'envoi. Le nom, la taille et la durée disponible dans les métadonnées sont affichés; l'URL locale de prévisualisation est révoquée au changement de fichier ou au démontage du composant.
- Le client valide le type MP4/WebM et la limite de 100 Mo avant le téléversement. La légende est facultative: l'API `/social/posts/video` accepte déjà `content` vide ou absent; le formulaire frontend a été aligné.
- Cette étape ne fournit pas encore de montage multi-segments, de découpage, de texte incrusté, de couverture personnalisée ni de brouillons persistants. Ces fonctions nécessitent des capacités média et/ou des contrats backend supplémentaires.
- Aucun test automatisé, test sur appareil Android, migration ou déploiement n'a été exécuté.


## Addendum — Montage vidéo multi-séquences (2026-12-13)

- Ajout d'un éditeur frontend dédié dans `src/components/social/CampusLinkVideoEditor.tsx`.
- L'éditeur accepte jusqu'à cinq sources MP4/WebM, avec sélection de points de début et de fin pour chaque source et assemblage dans l'ordre affiché.
- L'export est réalisé localement dans le navigateur via Canvas capture, Web Audio et MediaRecorder, au format WebM. La durée totale est limitée à 90 secondes et le fichier exporté doit rester sous 100 Mo pour correspondre au contrat d'upload existant.
- Le montage exporté est renvoyé au parcours de publication existant, qui l'envoie vers le stockage privé via URL signée. Aucun endpoint backend ou schéma de base de données n'a été ajouté.
- L'export dépend des capacités du navigateur (MediaRecorder, captureStream, Web Audio) et de la mémoire disponible sur l'appareil. La compatibilité réelle sur Android n'a pas encore été validée; les erreurs de lecture/export sont affichées dans l'éditeur.
- La légende d'une vidéo est facultative selon le schéma backend existant; le contrôle frontend a été corrigé pour refléter ce contrat.
- Aucun test automatisé, test sur appareil Android, migration ou déploiement n'a été exécuté.


## Addendum — identité visuelle CampusLink vert / jaune / noir / blanc (2026-12-13)

- La direction visuelle demandée pour CampusLink exclut le bleu et privilégie le vert, le jaune, le noir et le blanc.
- Les accents violets/indigo et les surfaces à dominante lavande ont été remplacés dans CampusLinkApp.tsx et CampusLinkVideoEditor.tsx par une palette verte, jaune et neutre.
- Palette de référence: vert principal #087F5B, vert profond #066B4D, jaune #F5C518 / #D9A900, noir #111111 / #202522, blanc #FFFFFF / #FCFDFC, surfaces vert très pâle #E7F2EB.
- Les couleurs sémantiques d'erreur et d'alerte restent distinctes afin de conserver leur signification.
- Le changement est limité aux composants CampusLink; il ne modifie pas globalement l'identité des autres espaces School Haïti.
- Cette étape est une harmonisation des couleurs existantes, pas une refonte complète des pages ni une preuve de fonctionnement des fonctionnalités. Aucun test visuel automatisé ou test sur appareil n'a été exécuté.


## Addendum — refonte GO 1 et intégration des fondations (2026-12-16)

Les ajouts suivants sont sur la branche `feat/campuslink-social-rebuild` et remplacent les anciennes descriptions de navigation de cet audit initial :

- Navigation mobile actuelle : Accueil, Groupes, Créer, Messages, Profil. Découvrir est ouvert depuis la recherche de l'en-tête; Clips et Événements sont accessibles depuis Découvrir; Notifications depuis l'en-tête; Sécurité et thème depuis Profil.
- Navigation bureau : Accueil, Découvrir, Clips, Événements, Créer, Groupes, Messages, Notifications, Mon profil et Sécurité.
- Présentation extraite dans `CampusLinkHeader`, `CampusLinkDesktopNavigation`, `CampusLinkMobileNavigation`, `CampusLinkScreenHeading`, `CampusLinkComposer` et `CampusLinkGroupFilters`.
- Le fil vidéo est désormais filtré par `mediaType=VIDEO` dans `GET /social/posts`, côté serveur, avec pagination; il ne dépend plus seulement des vidéos qui se trouvent dans la première page du fil général.
- Les contrats TypeScript du fil, des groupes, des événements, de la découverte et de l'annuaire sont centralisés dans `campuslink-api.ts`; les permissions restent contrôlées côté backend.
- Le contexte de rôle vient toujours de School Haïti. Les identités plateforme restent dans `/platform-admin/*`; la modération centrale est dans l'onglet `CAMPUS_MODERATION`.
- Les quatre planches vectorielles haute résolution sont dans `docs/campuslink-reference/`.
- Les stories ne sont pas déclarées opérationnelles dans GO 1; elles relèvent de GO 2, phase 3.

Cette étape a été inspectée statiquement. Aucun build, test automatisé, test sur appareil, migration ou déploiement n'a été exécuté.
