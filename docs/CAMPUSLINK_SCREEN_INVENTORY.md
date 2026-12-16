# CampusLink — inventaire des écrans de la refonte

Branche : `feat/campuslink-social-rebuild`
Date : 16 décembre 2026
Ce document décrit les parcours repérés dans le code source. Il ne remplace pas une recette sur appareil ni la validation des services externes.

## 1. Shell de l'application

- En-tête : marque CampusLink, retour vers School Haïti, filtre du fil sur bureau, accès à la recherche sur mobile, thème clair/sombre, clips, événements, notifications et profil.
- Navigation bureau : Accueil, Découvrir, Clips, Événements, Créer, Groupes, Messages, Notifications, Mon profil, Sécurité.
- Navigation mobile fixe : Accueil, Groupes, Créer, Messages, Profil; zone sûre Android/iOS et état actif accessible.
- Mise en page : colonne centrale fluide, navigation et contexte institutionnel latéraux sur grand écran; colonne unique et navigation inférieure sur téléphone.
- Contexte : établissement et rôle provenant du compte School Haïti; aucun compte social séparé.

## 2. Accueil et fil

- Composer de publication avec texte, photo, vidéo et sondage.
- Prévisualisation des médias sélectionnés, validation des types et limites de taille, progression du téléversement vidéo.
- Modes Récents et Abonnements.
- Cartes de publication, réactions, commentaires, sondages, actions de publication et signalements.
- Pagination du fil et états de chargement/vide.
- Actualisation ciblée du flux courant, y compris sur mobile.
- Les stories ne sont pas présentées comme une fonctionnalité active dans GO 1; leur conception fonctionnelle et leur persistance relèvent de GO 2, phase 3.

## 3. Découvrir

- Recherche multi-catégorie : publications, vidéos, personnes, communautés, établissements, événements et hashtags.
- Annuaire des membres avec recherche, établissement, rôle, compteurs sociaux et action de suivi.
- Résultats séparés pour les communautés, établissements, événements, hashtags et publications recommandées.
- Ouverture d'un profil public, publications, collections publiques et listes de relations.
- États de recherche, aucun résultat et pagination.

## 4. Clips

- Fil vidéo vertical alimenté par une requête dédiée filtrée côté serveur, avec pagination indépendante du fil général.
- Lecture vidéo native, commandes, téléchargement, réactions et commentaires.
- Signalement d'une vidéo et états vides.
- Les surfaces de lecture restent volontairement noires dans le thème sombre.

## 5. Événements

- Calendrier mensuel avec navigation entre mois et sélection d'un jour.
- Agenda des événements de la date sélectionnée, heure locale/zone déclarée, lieu, communauté et établissement.
- Réponses J'y vais / Intéressé / Absent avec compteurs, selon l'adhésion autorisée.
- Création liée à une communauté dont le membre fait partie; début et fin validés, fin strictement postérieure au début.
- Pagination et états de chargement/vide.

## 6. Créer / Studio

- Même moteur de publication que le fil : texte, photo, vidéo, sondage.
- Outil de préparation vidéo existant, aperçu et retrait de média.
- Brouillon courant et bibliothèque de brouillons enregistrés côté serveur.
- Reprise, renommage et suppression d'un brouillon.
- Les fichiers médias ne sont pas prétendus restaurables à partir d'un simple brouillon texte; ils doivent être sélectionnés de nouveau.

## 7. Groupes et communautés

- Création de communauté publique ou privée, avec formulaire replié par défaut.
- Recherche locale insensible aux accents par nom, description et établissement; filtre de visibilité.
- Demande d'adhésion, adhésion aux groupes publics, statut des demandes et liste paginée.
- Détails de communauté, membres, rôles de responsables, demandes d'adhésion.
- Fichiers partagés, événements de groupe, publications, réactions et commentaires.
- Actions de gestion conditionnées au rôle du membre et contrôlées par le backend.

## 8. Messages

- Recherche d'un membre actif et démarrage de conversation privée si les clés nécessaires sont configurées.
- Conversations privées et de groupe, sélection de membres, rôles OWNER/ADMIN/MEMBER, ajout/retrait et sortie du groupe.
- Messages chiffrés côté client, gestion locale des clés, vérification d'empreinte et sauvegarde/récupération chiffrée.
- Pièces jointes chiffrées avec limites de nombre et de taille, déchiffrement local et téléchargement.
- Appels audio/vidéo WebRTC uniquement lorsque les participants et les serveurs ICE/TURN disponibles permettent l'établissement de l'appel; l'interface ne doit pas promettre une connexion garantie.
- Sur mobile, la liste des conversations et le fil d'une conversation sont deux vues séparées avec retour explicite.

## 9. Profil

- Accès aux préférences de thème clair/sombre et à la sécurité du compte, sans surcharger l'en-tête mobile.
- Informations du compte social, biographie et photo de profil.
- Publications personnelles et pagination.
- Compteurs et listes d'abonnés/abonnements.
- Collections personnelles, ajout de publications et gestion de visibilité.
- Liste des membres bloqués et possibilité de les débloquer.

## 10. Notifications

- Liste des notifications, état lu/non lu et compteur.
- Lecture individuelle, lecture globale et pagination.
- Préférences de notification par catégorie.

## 11. Sécurité du compte

- Modification du mot de passe du compte School Haïti, avec confirmation et message sur la révocation des sessions.
- Accès à cet écran depuis le profil sur téléphone, sans ajouter une sixième destination à la navigation mobile.
- Liste des sessions et révocation des autres sessions.
- Les paramètres d'identité et de session demeurent gérés par School Haïti, pas par un sous-système CampusLink.

## 12. Administration centrale et modération

- Les comptes de plateforme n'entrent pas dans l'espace membre `/campuslink/*`.
- L'administration centrale utilise `/platform-admin/*` et l'onglet `CAMPUS_MODERATION` de `PlatformAdminLayout.tsx`.
- L'interface permet de consulter les signalements en attente, classer sans suite ou retirer une publication et consulter l'historique.
- Les routes de modération sont protégées côté serveur par l'identité plateforme. Les permissions ne reposent pas sur le masquage d'un bouton.

## 13. Critères de validation visuelle et fonctionnelle restants

- Vérifier chaque écran en largeur téléphone, tablette et bureau sur un appareil réel.
- Vérifier les thèmes clair et sombre sur tous les écrans, y compris lecteurs vidéo, formulaires, panneaux et états d'erreur.
- Vérifier la navigation clavier, les lecteurs d'écran, le contraste et les zones tactiles.
- Vérifier les cas d'accès refusé, compte inactif, groupe privé, membre bloqué, ressource supprimée, réseau faible et upload interrompu.
- Vérifier la lecture média, les pièces jointes, les appels et les migrations sur l'environnement de test autorisé.
- Aucun résultat de test ou de build n'est déclaré dans cet inventaire.
