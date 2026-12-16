# CampusLink — système visuel et règles d'interface

Statut : référence de conception pour la refonte en cours de CampusLink dans School Haïti.
Portée : interfaces membre, mobile et bureau, thèmes clair et sombre.
Principe : conserver l'identité School Haïti et les services existants; CampusLink reste un espace social intégré, sans identité ni authentification séparées.

## Planches de référence haute résolution

Les quatre planches SVG vectorielles 1600 × 1200 du dossier `docs/campuslink-reference/` illustrent les parcours et les principes décrits ici :
- [01 — Mobile core](campuslink-reference/01-mobile-core.svg)
- [02 — Communautés et événements](campuslink-reference/02-communities-events.svg)
- [03 — Messages, profil et sécurité](campuslink-reference/03-messaging-profile-security.svg)
- [04 — Bureau et modération centrale](campuslink-reference/04-desktop-moderation-system.svg)

Ce sont des références de conception, pas des captures d'écran ni des preuves d'exécution. Les placeholders ne représentent aucune donnée réelle.

## 1. Direction artistique

CampusLink doit évoquer une communauté scolaire active, structurée et fiable. L'interface doit être éditoriale, lisible et chaleureuse, sans ressembler à un tableau de bord administratif ni à un modèle social générique.

- Identité : vert profond, jaune lumineux, noir et blanc.
- Le vert porte les actions positives, la navigation active et l'identité.
- Le jaune sert à souligner une action principale ou un état à remarquer; il ne doit pas devenir une couleur de fond omniprésente.
- Le noir sert aux surfaces d'identité et aux contenus à fort contraste.
- Les gris et verts très pâles structurent les surfaces secondaires.
- Les rouges restent réservés aux erreurs, suppressions, blocages et signalements.
- Pas de dégradés décoratifs, halos, glassmorphism, ombres épaisses ou cartes imbriquées sans nécessité.
- Les illustrations et avatars doivent provenir de contenus réels ou d'éléments de marque; ne pas inventer de membres ni de publications.

## 2. Palette et tokens

### Thème clair

| Token | Valeur | Usage |
|---|---|---|
| Fond principal | `#F5F8F5` | Arrière-plan général |
| Surface | `#FFFFFF` | En-tête, panneaux et contenus |
| Surface secondaire | `#F0F5F1` | Zones de saisie et états discrets |
| Texte principal | `#151B17` | Titres et contenus |
| Texte secondaire | `#68736B` | Métadonnées, aide et dates |
| Bordure | `#E1E9E2` | Séparateurs et contours |
| Vert principal | `#087F5B` | Actions principales et sélection |
| Vert profond | `#075E45` | Texte et boutons verts à fort contraste |
| Vert doux | `#E8F2EB` | Sélection et surfaces de soutien |
| Jaune | `#F2C230` | Accent principal et repère de création |
| Danger | `#B42332` | Erreur et action destructive |

### Thème sombre

Le thème sombre possède ses propres surfaces et contrastes. Il ne doit pas être une simple inversion du thème clair.

| Token | Valeur | Usage |
|---|---|---|
| Fond principal | `#101713` | Arrière-plan général |
| Surface | `#17211B` | En-tête et panneaux |
| Surface élevée | `#202B24` | Contenu élevé et champs |
| Surface secondaire | `#26352C` | Séparateurs et zones secondaires |
| Texte principal | `#F4F7F4` | Titres et contenus |
| Texte secondaire | `#B5C0B8` | Métadonnées et aide |
| Bordure | `#34443A` | Contours |
| Vert principal | `#78B79A` | Actions et sélection |
| Jaune | `#F4C430` | Accent et repère de création |
| Danger | `#FF929B` | Erreur et action destructive |

Les composants doivent utiliser les variables CSS `--cl-*` plutôt que créer une troisième palette locale.

## 3. Typographie

- Titres et hiérarchie éditoriale : Poppins (graisses 500 à 800).
- Corps, formulaires et métadonnées : Inter.
- Repli : system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif.
- Titres de page : 22 à 27 px, graisse 750–850, interlignage compact.
- Titres de section : 15 à 18 px, graisse 650–750.
- Corps de publication : 14 à 16 px, interlignage 1.5 à 1.7.
- Libellés et métadonnées : 11 à 13 px; ne pas réduire le texte essentiel sous 12 px sur mobile.
- Les dates, établissements et rôles sont secondaires; ils ne doivent jamais concurrencer le nom de l'auteur ou le contenu.

## 4. Grille et espacements

- Unité d'espacement de référence : 4 px.
- Espacements fréquents : 4, 8, 12, 16, 20, 24, 32 px.
- Largeur maximale du contenu principal : environ 1280 px.
- Bureau : navigation latérale, contenu central et panneau contextuel lorsque la largeur le permet.
- Tablette : priorité au contenu; panneaux latéraux masqués ou repositionnés.
- Mobile : une seule colonne, marges latérales de 12 à 16 px et navigation basse persistante.
- Les contenus de lecture doivent conserver une largeur confortable; les formulaires et éditeurs peuvent être plus larges.
- Les zones tactiles doivent viser au moins 44 px de hauteur.

## 5. Navigation

### Mobile — cinq destinations fixes

1. Accueil
2. Groupes
3. Créer
4. Messages
5. Profil

- La barre reste visible au bas de l'écran et respecte `env(safe-area-inset-bottom)`.
- La destination active possède un fond discret vert et un repère jaune.
- Créer est le point d'action principal, visuellement identifiable sans écraser les quatre autres destinations.
- Découvrir, Vidéos, Événements et Notifications restent accessibles depuis l'en-tête ou leurs parcours internes; Sécurité du compte est accessible depuis le profil.
- Chaque bouton a un libellé visible et un état actif annoncé avec `aria-current`.

### Bureau

La navigation latérale expose les destinations de premier plan : Accueil, Découvrir, Clips, Événements, Créer, Groupes, Messages, Notifications, Mon profil et Sécurité. L'élément actif doit être visuellement et sémantiquement identifié.

## 6. Anatomie des écrans

### En-tête global
- Retour vers School Haïti.
- Marque CampusLink.
- Filtre des publications dans l'en-tête sur grand écran uniquement dans les vues de fil; accès à la recherche complète depuis Découvrir sur mobile et bureau.
- Accès à Clips, Événements, Notifications et Profil.
- Nom, rôle scolaire et établissement lorsque l'espace le permet.
- Bascule clair/sombre accessible et persistante; sur mobile, elle est regroupée dans le profil pour préserver la largeur de l'en-tête.

### Accueil et fil
- Titre de destination et contexte adapté au rôle scolaire.
- Compositeur de publication clairement distinct du fil.
- Formats disponibles affichés avant l'édition : texte, photo, vidéo et sondage.
- Sélecteur de fil clairement actif.
- Publication : auteur, rôle public limité, établissement, date, contenu, média et actions.
- Les états vides expliquent comment commencer sans afficher de fausses publications.

### Groupes
- Création de communauté publique ou privée via un formulaire replié par défaut, pour privilégier la recherche et la liste des communautés.
- Liste des groupes, recherche locale sans distinction des accents sur les groupes déjà chargés (nom, description et établissement) et filtre de visibilité publique/privée.
- Un état « aucun résultat » permet d'effacer les filtres sans perdre les groupes chargés.
- Chaque groupe doit indiquer son nom, sa visibilité, son établissement et son état d'adhésion.
- Les actions rejoindre, demander l'accès, quitter ou gérer dépendent des droits réels du membre.
- Les groupes privés ne doivent jamais révéler leurs contenus à un non-membre.

### Événements
- Calendrier mensuel avec sélection d'une date et agenda correspondant.
- Les événements affichent leur communauté, leur établissement, leur horaire et les réponses disponibles.
- La fin doit être postérieure au début; le champ de fin est également contraint par le début choisi.
- La création reste liée à une communauté dont le membre possède l'accès requis.

### Créer / Studio
- Choix du format avant composition.
- Aperçu média et validation des limites.
- Brouillon local et synchronisation serveur avec état explicite.
- Bibliothèque de brouillons enregistrés.
- Aucune fonction d'édition avancée ne doit être affichée si le traitement correspondant n'existe pas.

### Messages
- Liste des conversations séparée du panneau de discussion sur grand écran.
- Sur mobile, la liste des conversations et le fil sont deux vues distinctes : ouvrir une conversation affiche le fil, et un bouton de retour ramène à la liste.
- Sur bureau, les deux panneaux restent visibles côte à côte.
- État de chiffrement, récupération des clés et limites doivent être expliqués sans promesse excessive.
- Pièces jointes, appels et présence ne sont présentés comme disponibles que si le service correspondant fonctionne réellement.

### Profil
- Accès aux préférences de thème et à la sécurité du compte sur mobile.
- Identité publique minimale : nom, avatar, rôle public autorisé et établissement.
- Biographie, publications, abonnés et abonnements.
- Paramètres privés et données scolaires sensibles exclus du profil public.
- Les contenus enregistrés restent privés sauf partage explicitement autorisé.

### Notifications
- Type, auteur, contexte et date lisibles.
- Distinction nette entre lu et non lu.
- Une notification ne peut être créée qu'après réussite de l'action source.

### Sécurité
- Mot de passe, sessions et appareils dans un écran distinct.
- Actions destructrices avec confirmation et résultat explicite.
- Ne jamais présenter les paramètres sociaux comme un système d'authentification séparé de School Haïti.

### Structure commune des écrans
- Chaque espace présente un fil d'Ariane, un titre explicite et une description liée à la tâche de l'écran.
- L'action d'actualisation n'apparaît que dans les espaces de fil (accueil, clips, profil) et recharge la bonne source, pas un fil global depuis une autre rubrique.
- Les écrans utilisent les mêmes tokens de surface, bordure, typographie, focus visible et zones tactiles.
- Les scènes vidéo gardent une surface noire dédiée même lorsque le thème sombre est activé; elles ne sont pas recolorées comme des cartes de contenu.

## 7. Personnalisation selon le rôle

La personnalisation change le contexte, les libellés et les actions réellement permises. Elle ne crée pas un deuxième système de rôles et ne remplace jamais l'autorisation serveur.

Le panneau contextuel du bureau affiche le rôle actif et son message d'accueil, à partir du rôle fourni par School Haïti.
Sur mobile, le rôle actif reste visible dans le contexte du titre de chaque écran, même lorsque les informations détaillées de l'en-tête sont masquées.

- Élève : clubs, talents, projets, activités et échanges entre membres autorisés.
- Parent : vie de la communauté scolaire et échanges autorisés.
- Professeur : ressources, projets pédagogiques et activités scolaires.
- Direction : communication et valorisation des projets de l'établissement.
- Administration : informations et échanges utiles à la vie de l'établissement.
- Comptabilité et RH : participation sociale sans exposition des données confidentielles.
- Services scolaires : informations utiles aux activités et à la vie scolaire.
- Super-administration plateforme : accès uniquement selon les permissions plateforme existantes.

Les rôles ne doivent jamais être déduits d'un champ contrôlé par le navigateur. Les API restent responsables des permissions.

## 8. États obligatoires

Chaque écran ou action asynchrone doit prévoir :
- Chargement : indicateur et contexte de l'opération.
- Vide : explication courte et action suivante pertinente.
- Erreur : message compréhensible et possibilité de réessayer lorsque cela est sûr.
- Succès : confirmation après réponse positive du serveur.
- Hors connexion : indication de ce qui reste disponible localement et de ce qui attend une synchronisation.
- Chargement supplémentaire : bouton désactivé pendant la requête et pagination cohérente.
- Aucun compteur, contenu, membre ou événement fictif ne doit être utilisé pour remplir un état vide.

## 9. Accessibilité et interaction

- Contrastes conformes à WCAG 2.2 AA lorsque les couleurs sont utilisées pour du texte.
- Focus clavier clairement visible.
- Icônes accompagnées d'un libellé ou d'un nom accessible.
- Les états actifs ne reposent pas uniquement sur la couleur.
- Les médias ont un texte alternatif pertinent; les vidéos doivent permettre les commandes natives et les sous-titres lorsqu'ils existent.
- Les animations respectent `prefers-reduced-motion`.
- Les formulaires associent explicitement labels, erreurs et champs.
- Les actions destructrices sont distinguées des actions ordinaires.

## 10. Règle d'implémentation

Ce document définit le langage visuel cible. Il ne prouve pas qu'un écran ou une fonctionnalité est déjà terminé. Une interface n'est considérée comme livrée qu'après raccordement aux données réelles, respect des permissions, traitement des états et vérification sur les formats d'écran concernés.


## 11. Découpage des composants de présentation

Le shell de présentation est séparé de la logique métier principale :
- `CampusLinkHeader.tsx` : marque, recherche, changement de thème, raccourcis et identité du membre.
- `CampusLinkDesktopNavigation.tsx` : navigation latérale, état actif et compteur de notifications.
- `CampusLinkMobileNavigation.tsx` : cinq destinations mobiles fixes, accessibles et adaptées aux zones sûres.
- `CampusLinkGroupFilters.tsx` : recherche et filtre de visibilité des communautés, sans déplacer les données ni les permissions hors du composant applicatif.
- `CampusLinkScreenHeading.tsx` : hiérarchie de titre, fil d'Ariane, description et action contextuelle commune aux écrans.
- `CampusLinkComposer.tsx` : composition de publications texte, photo, vidéo et sondage, prévisualisations et validation des champs.
- `CampusLinkEmptyState.tsx` : présentation cohérente des états vides du fil et des communautés, avec action contextuelle facultative.
- `campuslink-api.ts` : contrats TypeScript et fonctions d'accès aux routes existantes du fil, des groupes, des événements et de la découverte.
- `campuslink-role-context.ts` : libellés et textes de contexte associés aux rôles déjà fournis par School Haïti.
- `campuslink-design-system.css` : tokens et règles responsives limitées au conteneur CampusLink.

Ce découpage concerne la présentation. Il ne déplace pas les règles d'autorisation, les données ou les opérations métier dans le navigateur et ne crée pas de nouveau système d'identité.
