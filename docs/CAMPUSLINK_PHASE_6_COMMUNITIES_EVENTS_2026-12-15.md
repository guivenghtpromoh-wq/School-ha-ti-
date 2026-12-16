# CampusLink — Phase 6 : communautés et événements

Date : 15 décembre 2026  
Branche : `feat/campuslink-phases-5-6-dec-2026`

## Audit des fonctions déjà présentes

L'audit du code existant confirme que la base fonctionnelle des communautés et événements est déjà dans le dépôt. Cette phase doit préserver ces parcours plutôt que créer un second système.

### Communautés déjà implémentées

- Annuaire paginé des communautés publiques et des communautés privées dont l'utilisateur est membre.
- Création d'une communauté avec son créateur enregistré comme administrateur.
- Détails et liste des membres.
- Demandes d'adhésion, retrait de demande et traitement par les responsables.
- Adhésion et départ.
- Gestion des rôles de membre.
- Publications associées à une communauté.
- Fichiers communautaires avec contrôle d'accès au téléchargement.
- Événements associés à une communauté.

### Événements déjà implémentés

- Calendrier global limité aux événements visibles.
- Liste paginée des événements d'une communauté.
- Création, modification et annulation par le créateur ou un responsable autorisé.
- Fuseau horaire validé, dates de début/fin contrôlées.
- Réponses RSVP : `GOING`, `INTERESTED`, `NOT_GOING`.
- Comptage des réponses et notification du créateur lors d'une nouvelle réponse.
- Filtrage des auteurs bloqués dans le calendrier global.

## Règles à conserver

- Les rôles et l'organisation sont déterminés côté serveur.
- Une communauté privée n'est visible qu'à ses membres autorisés.
- Les fichiers communautaires ne sont téléchargeables qu'après vérification de l'adhésion.
- Les événements héritent de la visibilité de leur communauté.
- Les opérations de gestion sont réservées au créateur ou aux administrateurs.
- Les événements annulés ne sont pas présentés comme actifs.
- Aucun faux événement, nombre de participants ou contenu de communauté ne doit être injecté.

## Limites identifiées

- Les communautés publiques peuvent être découvertes entre établissements actifs : ce comportement est présent dans le code et doit être confirmé comme règle produit avant une restriction tenant-only.
- Les salons thématiques, projets collaboratifs avancés, invitations avec liens temporaires et outils de modération plus fins ne sont pas considérés comme livrés par le seul socle actuel.
- Les notifications temps réel dépendent du service de signalisation et doivent être vérifiées en environnement de test.

## Matrice de validation

| Scénario | Résultat attendu |
|---|---|
| Compte inactif | Refus d'accès |
| Communauté privée sans adhésion | Détails, fichiers et publications refusés |
| Demande d'adhésion en attente | Pas de double demande |
| Non-responsable modifiant un événement | HTTP 403 |
| Membre répondant à un événement | RSVP mis à jour |
| Événement annulé | Non listé comme actif |
| Fichier communautaire par un non-membre | Téléchargement refusé |
| Utilisateur bloqué | Contenu et auteur masqués selon les règles existantes |

## État de livraison

Les fonctions listées comme déjà implémentées sont conservées ; cette phase ne prétend pas livrer les modules avancés listés dans les limites. Les tests automatisés et le contrôle visuel mobile/desktop doivent être exécutés avant validation finale. Aucun déploiement de production ni migration de production n'a été lancé.
