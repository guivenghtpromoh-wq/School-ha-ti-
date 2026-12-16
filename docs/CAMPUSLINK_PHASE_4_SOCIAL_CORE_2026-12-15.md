# CampusLink — Phase 4 : socle du réseau social

Date : 15 décembre 2026  
Portée : fil social, publication, réactions, commentaires, profils, abonnements et enregistrements.

## 1. Parcours utilisateur du socle social

1. Un membre actif ouvre Accueil et reçoit le fil chronologique paginé.
2. Il peut passer du fil récent au fil des abonnements.
3. Il publie un texte, une photo, une vidéo courte ou un sondage via le compositeur.
4. Il réagit à une publication avec J'aime, J'adore ou Bravo.
5. Il ouvre les commentaires, charge les pages précédentes et publie une réponse.
6. Il peut modifier ou supprimer sa propre publication.
7. Il peut signaler une publication qui enfreint les règles.
8. Il consulte son profil, ses publications, ses abonnés et ses abonnements.
9. Il enregistre une publication dans une collection privée par défaut.
10. Il peut créer des collections, les renommer, les ouvrir, changer leur visibilité et retirer des publications.

## 2. Implémentation existante réutilisée

Les fonctionnalités ci-dessous existaient déjà et sont conservées :
- `GET /social/posts` avec curseur et modes `recent` / `following` ;
- `POST /social/posts`, création de publications texte ;
- routes de photo, vidéo et sondage ;
- `POST /social/posts/:id/react` pour LIKE / LOVE / APPLAUD ;
- routes de commentaires et pagination ;
- modification/suppression de publication par son auteur ;
- signalement de publication ;
- profils, listes paginées d'abonnés et d'abonnements ;
- abonnements unidirectionnels ;
- collections et enregistrements privés/publics.

L'interface existante n'est pas remplacée par un faux fil ni par des données de démonstration.

## 3. Modifications apportées pendant la phase

- Navigation desktop alignée sur les dix destinations prévues.
- Navigation mobile alignée sur Accueil, Explorer, Créer, Messages et Profil.
- Action centrale Créer distinguée visuellement.
- Nouveau menu Enregistrements avec création, ouverture, visibilité et retrait des collections.
- Les avatars fournis par l'API sont maintenant affichés dans les publications, les Clips et les commentaires ; l'initiale reste le repli lorsque le membre n'a pas de photo.
- Une publication peut être enregistrée directement depuis son menu d'actions. Si aucune collection n'est choisie, CampusLink charge d'abord les collections existantes puis crée ou réutilise une collection privée nommée « Enregistrements ».
- Les collections restent des données du membre connecté ; aucune collection fictive n'est injectée.
- Les appels de sauvegarde continuent de passer par l'API existante, qui vérifie le propriétaire de la collection et l'accessibilité de la publication.

## 4. Règles métier

- Le fil ne contient que les publications actives dont l'auteur et l'établissement sont actifs.
- Le mode Abonnements ne retourne que les auteurs suivis.
- Un membre ne peut filtrer l'endpoint de fil personnel que sur son propre identifiant.
- Les personnes bloquées sont retirées du fil et leurs interactions sont refusées.
- Une réaction par membre et publication ; un second clic sur la même réaction la retire, un autre type remplace la réaction.
- Un commentaire doit contenir entre 1 et 2 000 caractères.
- Le propriétaire seul peut modifier ou supprimer sa publication.
- Les collections privées ne sont visibles que par leur propriétaire.
- Les publications enregistrées doivent rester actives et accessibles ; les publications de groupe ne sont pas ajoutées aux collections générales.
- Le serveur reste l'autorité des permissions ; le frontend ne remplace pas ces contrôles.

## 5. Tests à exécuter

Les tests d'intégration du socle social doivent couvrir :
- accès anonyme refusé ;
- création d'une publication et lecture dans le fil ;
- pagination et validation des curseurs ;
- follow idempotent, unfollow et refus de self-follow ;
- réactions et bascule du type ;
- commentaires et limites de taille ;
- collections privées et contrôle du propriétaire ;
- enregistrement et retrait idempotents ;
- blocage appliqué au fil et aux interactions ;
- aucune donnée d'exemple dans les réponses.

## 6. Critères d'acceptation

- La navigation mobile a exactement cinq destinations.
- La navigation web a les dix destinations attendues.
- Les fonctions du fil, de publication, de réaction, de commentaire, de profil, d'abonnement et d'enregistrement utilisent les API réelles.
- Une publication enregistrée apparaît dans une collection persistée et reste privée par défaut.
- Les actions ne sont pas considérées réussies avant la réponse de l'API.
- Les données sociales sont paginées et ne sont pas simulées.
- Les tests d'intégration et le contrôle TypeScript/build doivent réussir avant de considérer la phase validée.

## 7. Limites et dépendances

Cette phase ne réalise pas encore le système de demandes d'amitié ni les règles finales de création de conversation directe : ces éléments appartiennent à la phase 5 Communication. Elle ne réalise pas non plus les stories, les directs, les salons audio, le montage avancé, les communautés avancées ni les projets pédagogiques. Les règles de confidentialité générales et la revue complète des données scolaires sont poursuivies dans la phase 9.

Les tests doivent être exécutés dans un environnement de test isolé. Aucun déploiement de production ni migration de production n'est inclus.
