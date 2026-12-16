# CampusLink — cahier des charges de reconstruction sociale

Version: 1.0
Statut: spécification de travail, à valider par audit technique et tests.

## 1. Vision produit

CampusLink est le réseau social privé des membres actifs des établissements School Haïti. Il doit offrir une expérience sociale complète centrée sur la vie étudiante, les relations entre établissements, la créativité, les talents, les projets et les communautés. Il ne doit pas être une simple extension du tableau de bord scolaire ni une copie visuelle de TikTok.

La valeur distinctive de CampusLink est la rencontre entre:
- la vie quotidienne des campus;
- les créations et talents des étudiants;
- les communautés et clubs;
- les collaborations inter-établissements;
- les contenus vidéo et les formats de discussion;
- les projets et événements scolaires.

Aucun compte fictif, publication de démonstration, compteur inventé ou faux contenu populaire ne doit être utilisé.

## 2. Principes d'expérience

1. Mobile-first, conçu pour Android et les connexions mobiles variables.
2. Navigation courte, cohérente et persistante.
3. Le fil ne doit pas être l'unique point d'entrée: vidéos, communautés, messages et profil doivent être des destinations de premier plan.
4. Une action affichée doit être fonctionnelle, persistée et protégée côté serveur.
5. Les états chargement, vide, erreur, succès et hors connexion doivent être explicites.
6. Les contenus et recommandations doivent être réels; aucun faux nombre de vues, likes ou membres.
7. Respect de la vie privée des élèves, contrôle des interactions, signalement, blocage et modération.
8. Identité graphique propre à CampusLink: vert profond, jaune lumineux, noir, blanc et surfaces neutres; le vert structure l'interface, le jaune souligne les actions importantes et le noir renforce le contraste. Pas de dégradés décoratifs systématiques, halos, ombres lourdes ou cartes imbriquées.

## 3. Architecture de navigation cible

### Mobile
Barre basse à cinq destinations:
- Accueil
- Groupes
- Créer
- Messages
- Profil

Découvrir, Vidéos, Événements et Notifications restent accessibles depuis l'en-tête ou les parcours internes. Le profil est une destination de premier plan dans la navigation mobile.

### Bureau
Navigation latérale:
- Accueil
- Découvrir
- Clips
- Événements
- Créer
- Groupes
- Messages
- Notifications
- Mon profil
- Sécurité

La navigation doit conserver la destination et l'état de consultation au retour arrière.

## 4. Modules fonctionnels

### 4.1 Identité sociale et profils
- Profil social avec avatar, nom, biographie, établissement et rôle public limité.
- Onglets Publications, Vidéos, Médias enregistrés (privés) et Activité publique.
- Abonnés et abonnements avec règles de confidentialité.
- Publications épinglées et liens vers les clubs/projets.
- Paramètres de visibilité, mentions et demandes de message.
- Ne jamais exposer email, téléphone, adresse, identifiants scolaires ou informations académiques sensibles.

### 4.2 Publications et interactions
- Texte, photos, albums/carrousels, vidéos et sondages.
- Brouillons, modification, suppression, audience et commentaires.
- Réactions cohérentes, commentaires, réponses, mentions, partage interne et favoris.
- Fil chronologique Abonnements et fil personnalisé Pour toi.
- Pagination par curseur, états de chargement et actualisation.
- Une vidéo peut être publiée sans légende; la légende est facultative.
- Les actions optimistes doivent être annulées en cas d'échec serveur.

### 4.3 Découverte
- Recherche des membres actifs, contenus, établissements, clubs, projets et événements.
- Filtres par sujet, type de contenu et établissement.
- Tendances basées sur des données réelles et fenêtre temporelle explicite.
- Contrôle anti-répétition et diversité des créateurs dans le fil personnalisé.
- Ne pas révéler les données privées à travers la recherche.

### 4.4 Campus Clips et Studio
- Flux vidéo vertical avec lecture/pause, volume, plein écran, sous-titres si disponibles, progression et état d'erreur.
- Upload depuis galerie et caméra.
- Formats autorisés, taille clairement annoncée et validation serveur.
- Progression, annulation, reprise après interruption et idempotence.
- Miniature, légende facultative, brouillon et aperçu avant publication.
- Téléchargement uniquement lorsque l'auteur l'autorise; commande dédiée, nom de fichier correct et URL signée à durée courte.
- Favoris, partage interne, commentaires et réponses vidéo.
- Ne pas promettre montage avancé, effets ou transcodage tant que ces fonctions ne sont pas implémentées.

### 4.5 Communautés et clubs
- Création de groupes, catégories et règles.
- Rôles propriétaire, administrateur, modérateur et membre.
- Groupes ouverts, sur demande ou privés selon politique institutionnelle.
- Publications, fils de discussion, annonces, événements et fichiers.
- Invitations, demandes d'adhésion, départ, exclusion et signalement.
- Modération et contrôle d'accès sur chaque action.

### 4.6 Messagerie
- Conversations individuelles et de groupe.
- Demandes de conversation et paramètres de réception.
- Messages texte, réponses, réactions, pièces jointes, notes vocales si prises en charge.
- État envoyé/livré/lu et présence si réellement disponible.
- Temps réel avec reprise après reconnexion.
- Conserver le modèle E2EE existant sans prétendre à une sécurité non vérifiée; documenter ses limites et le parcours de récupération de clés.

### 4.7 Notifications
- Abonnement, réaction, commentaire, mention, invitation, demande de groupe, message et événement.
- Création serveur après succès de l'action source.
- Déduplication, pagination, lu/non lu et préférences.
- Aucune notification générée à partir d'une action échouée.

### 4.8 Fonctionnalités différenciantes
- Campus Challenge: défis créatifs inter-campus avec règles, échéance et participation.
- Campus Spotlight: vitrine des talents et réalisations étudiantes.
- Campus Collab: recherche de collaborateurs pour des projets.
- Campus Live: diffusion d'événements et discussions en direct, uniquement après validation technique et modération.
- Campus Stories: récits en épisodes et reportages.
- Campus Pulse: synthèse des sujets et événements actifs, sans métriques inventées.
- Campus Questions: questions et entraide communautaire.
- Campus Memories: albums de souvenirs individuels ou collectifs avec permissions.
- Campus Voice: salons audio modérés.

Ces fonctionnalités sont proposées au cahier des charges; elles ne doivent pas être affichées dans l'application avant leur réalisation.

## 5. Confiance, sécurité et modération
- Accès réservé aux comptes scolaires actifs rattachés à un établissement actif.
- Vérification serveur à chaque route sociale et contrôle d'accès par objet.
- Blocage réciproque appliqué aux profils, fils, commentaires, recherche, groupes, messages et notifications.
- Signalement de profils, publications, vidéos, commentaires, groupes et messages.
- File de modération, décisions motivées, recours et journal d'audit.
- Limitation de débit, validation de type réel, limites de taille, noms d'objets générés et protection contre les abus.
- Les vidéos restent privées et ne sont délivrées qu'après vérification de l'appartenance et de la visibilité.
- Ne pas télécharger les contenus d'un tiers si le créateur a désactivé le téléchargement.

## 6. Principes UX/UI
- Hiérarchie éditoriale forte, typographie lisible, espaces respirants.
- Fil avec contenus clairement attribués, horodatage et actions accessibles.
- Vidéo immersive sans masquer les commandes ni le contexte social.
- Composer unique avec choix du format, aperçu et brouillons.
- Profils qui racontent l'identité du membre et ses créations.
- Communautés avec identité, règles et activité compréhensibles.
- Messagerie séparée du fil public.
- Navigation mobile fixe à cinq destinations — Accueil, Groupes, Créer, Messages et Profil — avec zones tactiles confortables, clavier et zones sûres.
- Accessibilité: contrastes, focus, libellés, sous-titres et alternatives textuelles.

## 7. Ordre de réalisation

P0 — Audit et stabilisation:
- Cartographier routes, composants, schémas, migrations, stockage et dépendances.
- Identifier les composants dupliqués et les fonctions non branchées.
- Vérifier le parcours vidéo de bout en bout.
- Réparer les blocages de publication, lecture et téléchargement.

P1 — Fondations sociales:
- Unifier l'expérience et les composants de fil.
- Profils, abonnements, réactions, commentaires, favoris, recherche.
- Notifications cohérentes et persistance.
- Groupes et messagerie vérifiés.

P2 — Expérience créateur:
- Campus Clips, studio de base, brouillons, progression et reprise d'upload.
- Téléchargement contrôlé, miniatures et lecture mobile robuste.

P3 — Différenciation:
- Campus Challenge, Spotlight, Collab, Questions et Memories.

P4 — Temps réel et événements:
- Live, audio et recommandations avancées après validation des fondations.

## 8. Alignement sur les GO de livraison

- GO 1 : Phase 1, refonte complète du design et de l'UX; Phase 2, audit et fondations techniques intégrées à School Haïti.
- GO 2 : Phase 3, publications, stories et interactions; Phase 4, groupes, adhésions, fichiers et événements.
- GO 3 : Phase 5, messagerie et collaboration; Phase 6, profils, paramètres, confidentialité et sécurité.
- GO 4 : Phase 7, administration, super-administration et modération; Phase 8, validation, corrections et documentation finale.

Les stories sont donc un objectif de GO 2, phase 3. Elles ne doivent pas être présentées comme opérationnelles avant la mise en place de leur persistance, de leurs règles de visibilité et de leur modération.

## 9. Définition de terminé
Une fonctionnalité n'est terminée que si:
- son parcours UI est complet sur mobile;
- son API valide identité, droits et données;
- ses données persistent réellement;
- ses états d'erreur et de chargement sont traités;
- elle respecte blocage et modération;
- les scénarios automatisés et manuels correspondants sont exécutés;
- aucune donnée de démonstration n'est utilisée;
- la documentation correspond au comportement livré.
