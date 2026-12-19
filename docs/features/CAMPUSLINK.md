# CampusLink — réseau social éducatif de School Haïti

CampusLink remplace entièrement l'ancien module social (`SocialFeed.tsx`, supprimé). Il est intégré à School Haïti : **aucun second compte, aucun mot de passe, aucun identifiant séparé**. La session School Haïti existante (`requireAuth`) est la seule source d'identité ; un profil social (`cl_profiles`) est créé automatiquement à la première visite.

## Accès

- Application : `/campuslink/*` (onglet CampusLink du tableau de bord, bouton dans l'espace plateforme).
- API : `/api/campuslink/*`, montée dans `src/server/routes.ts`. Erreurs au format `{ error, code }`.
- Interface sombre uniquement (pas de mode clair), Android d'abord, responsive. Langues : français et créole haïtien ; l'anglais s'ajoute dans `src/campuslink/i18n.ts` (`LOCALES`).

## Architecture

| Couche | Emplacement |
| --- | --- |
| Migration | `migrations/0013_campuslink_social.sql` (tables `cl_*`) |
| Serveur | `src/server/campuslink/` : `core` (viewer, droits, audit), `feed`, `posts`, `media`, `comments`, `social`, `messaging`, `communities`, `events`, `institutions`, `search`, `notifications`, `moderation`, `admin` |
| Client | `src/campuslink/` : `CampusLinkApp.tsx`, `context.tsx`, `lib/` (API, médias, E2EE), `ui/` (kit, icônes), `screens/` (chargés à la demande) |
| Icônes | `src/assets/icons/<catégorie>/*.svg` (aucun emoji) |
| Tests | `tests/campuslink/campuslink.test.ts` |

### Fonctionnalités

- Fil vertical (Pour toi, Abonnements, Établissement, Communautés) avec lecture automatique, économie de données, explication « Pourquoi je vois ceci ». Les tendances sont calculées à partir de données réelles uniquement.
- Création : caméra (MediaRecorder), import, éditeur (découpe, recadrage, texte, sous-titres, vitesse, couverture) dont les opérations sont réellement appliquées au média via un rendu canvas dans le navigateur ; brouillons, envoi avec reprise idempotente, statuts réels (`UPLOADING`, `PROCESSING`, `AVAILABLE`, `FAILED`…). Une publication n'est annoncée qu'une fois enregistrée côté serveur.
- Commentaires, réponses, mentions, hashtags, enregistrements, partages, abonnements, comptes privés et demandes d'abonnement.
- Messagerie privée chiffrée de bout en bout (clés E2EE existantes de School Haïti), demandes de message, archivage, blocage. **Les messages ne sont lisibles par aucun directeur, enseignant ou administrateur.** Un signalement de message n'inclut que les extraits que la personne choisit de fournir.
- Communautés et clubs (publics, privés, sur invitation), règles, rôles, bannissements.
- Événements (présentiel ou en ligne), inscriptions, annulation motivée.
- Espaces d'établissement : publications officielles réservées aux publieurs désignés.
- Paramètres : confidentialité, lecture, notifications, recommandations, langue, blocages, contenus masqués, signalements, sanctions et recours. Aucun changement de mot de passe indépendant.

### Protection des mineurs

Comptes mineurs privés par défaut, non découvrables publiquement, messages limités aux contacts, pas de droits de modération possibles. Toutes ces règles sont appliquées côté serveur.

## Droits et modération

- Un enseignant ou un administrateur School Haïti **n'est pas** automatiquement modérateur ou administrateur CampusLink.
- Modérateurs : table `cl_moderators` (périmètre `GLOBAL` ou `ORGANIZATION`), nommés par un administrateur CampusLink depuis `/campuslink/admin`.
- Administrateurs CampusLink : permission explicite `campuslink.admin` (ou `campuslink.moderate`) dans `platform_permissions`, attribuée uniquement à la main :

```bash
npx tsx scripts/grant_campuslink_permission.ts admin@exemple.ht campuslink.admin
npx tsx scripts/grant_campuslink_permission.ts admin@exemple.ht campuslink.admin --revoke
```

- File de modération (`/campuslink/moderation`) : statuts `RECEIVED → IN_REVIEW → ACTION_REQUIRED → RESOLVED | REJECTED`, puis `APPEALED`. Une personne ne peut pas modérer son propre contenu ni un signalement qu'elle a fait ; un recours est examiné par une autre personne que l'auteur de la décision. Chaque décision exige un motif et est journalisée (`cl_audit_logs`).
- Statistiques d'administration : agrégats calculés en direct, aucune lecture de messages privés, principe du moindre privilège.

## Limites connues

- Pas de transcodage serveur ni de `ffprobe` : les modifications vidéo sont rendues dans le navigateur, en un temps proche de la durée réelle de la vidéo. Formats de sortie selon le navigateur (WebM ou MP4).
- Pas de bibliothèque musicale sous licence : seul l'audio d'origine ou un fichier importé par la personne est utilisable.
- Pas de notifications push : les notifications sont visibles dans CampusLink.
- Conversations 1:1 uniquement (pas de groupes).
- E2EE : si la clé de l'appareil change, les anciens messages deviennent illisibles (affichés comme tels).
- Envois jusqu'à 80 Mo : nécessite le serveur Express persistant (`server.ts`) ; les fonctions serverless Vercel ont des limites de taille de requête inférieures.
- Le cahier des charges reçu s'interrompt à la section 28 (modèle de données) ; les sections suivantes n'ont pas pu être prises en compte.


## Modération CampusLink — règles métier (Phase 5 N09)

- La modération prolonge le système CampusLink existant; aucun second système de signalement n'est créé.
- Les signalements sont limités aux contenus réellement visibles par la personne qui signale. Les signalements répétés actifs du même auteur sur la même cible sont idempotents, y compris en cas de requêtes simultanées.
- Les statuts suivent un cycle contrôlé : RECEIVED → IN_REVIEW → ACTION_REQUIRED → RESOLVED ou REJECTED; un recours fait passer le signalement lié à APPEALED. Un signalement clôturé ne peut pas être rouvert par l'API de prise en charge.
- Une personne ne peut ni consulter ni modifier un signalement qu'elle a elle-même créé, ni traiter son propre contenu. Les décisions et transitions sont verrouillées et exécutées dans une transaction SQL.
- La mise à jour du contenu ou du compte, la création de la décision et son journal d'audit sont atomiques. En cas d'échec, aucun état partiel n'est conservé.
- Les recours sont examinés dans une transaction avec verrouillage; seul un autre modérateur habilité dans le bon périmètre peut décider. Une décision de recours, son éventuel rétablissement et son audit sont atomiques.
- Les notifications de décision sont envoyées après validation de la transaction afin de ne pas annoncer une décision non enregistrée.
- Les messages privés restent chiffrés de bout en bout et ne sont jamais déchiffrés pour la modération. Seuls les extraits volontairement fournis par la personne qui signale sont examinés.
- Les permissions de modération sont explicites (cl_moderators / permissions plateforme); aucun rôle scolaire n'accorde automatiquement ces droits. Les modérateurs d'établissement restent limités à leur établissement; les actions globales de suspension restent réservées aux modérateurs globaux.
- La migration 0054 ajoute les contraintes de valeurs autorisées et les index de file, d'audit et de recours. Les tests couvrent l'isolation des périmètres, les conflits d'intérêts, les transitions terminales et les signalements concurrents.
