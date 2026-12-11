# School Haïti — suivi d’implémentation

Date : 11 décembre 2026

## Branche de travail

`feat/school-haiti-complete-platform`

Cette branche est isolée de `main`. Aucun merge vers la branche de production et aucune migration sur la base de production n’ont été effectués.

## Travaux réalisés dans cette phase

- Ajout des rôles scolaires distincts : Administration, Comptabilité, Ressources humaines et Services scolaires.
- Ajout des menus et vues d’accueil par rôle, avec libellés français et créole haïtien.
- Ajout d’une route serveur qui retourne les permissions effectives du membre du personnel connecté, limitées à son établissement.
- Ajout de permissions séparées pour les dossiers élèves, parents/tuteurs, documents, internat et services.
- Protection des opérations de création et de modification par des permissions serveur, et masquage des actions non autorisées dans l’interface.
- Ajout d’un espace de gestion documentaire : recherche, catégories, association facultative à un élève et téléversement.
- Ajout de la gestion de l’internat : chambres, capacité, lits disponibles, affectations, contrôle de l’établissement de l’élève, politique d’occupation et sorties.
- Ajout de la migration `0018_boarding_management.sql`.
- Correction de l’espace financier : connexion aux routes financières existantes et séparation entre le guichet réservé au personnel autorisé et la consultation parentale.
- Ajout de tests d’intégration pour les permissions d’Administration, l’isolation entre établissements et les règles de l’internat.
- Ajout au présent dépôt du cahier des charges fonctionnel et de l’audit initial.

## Ajout Super Admin — création d’élèves et de personnel

- Ajout d’un onglet dédié dans la console Super Admin pour créer un élève ou un membre du personnel dans un établissement actif sélectionné.
- Les rôles de personnel pris en charge sont : Direction, Professeur, Administration scolaire, Comptabilité, Ressources humaines et Services scolaires. La fonction réelle (bibliothécaire, chauffeur, technicien, surveillant, etc.) reste personnalisable dans la fiche.
- Les dossiers sont créés dans le tenant sélectionné, avec contrôle d’appartenance de la classe, unicité du matricule et journalisation.
- Un code d’activation à usage unique est généré côté serveur et affiché uniquement après la création. Aucun mot de passe n’est créé ou exposé par le Super Admin.
- L’activation associe ensuite le compte à sa fiche élève ou personnel. Le lien Direction est également pris en charge pour les nouvelles fiches, sans casser les invitations historiques de provisionnement.
- La création est protégée par la permission existante de gestion des comptes scolaires et par une réauthentification.
- Les permissions fonctionnelles sensibles du personnel ne sont pas accordées automatiquement : elles restent configurées par la Direction selon les responsabilités réelles.

## Vérifications

Sur le commit `9895a03` :

- Vérification TypeScript : réussie.
- Tests automatisés : 20 suites et 185 tests réussis.
- Compilation du frontend : réussie.
- Construction du conteneur de production : réussie.

Sur le commit `5d788cf`, après les dernières traductions et corrections d’interface :

- Vérification TypeScript : réussie.
- Nouvelle exécution des tests et de la compilation en cours au moment de cette mise à jour.

Ces résultats ne constituent pas encore une validation complète de toutes les fonctions du produit.

## Déploiement et production

- Les déploiements de prévisualisation Vercel ont été désactivés pour éviter les déploiements automatiques pendant les travaux.
- Une vérification de l’historique Vercel n’a trouvé aucun nouveau déploiement de cette branche après ce réglage.
- La branche de production n’a pas été modifiée.
- Aucune donnée réelle n’a été remplacée par des données de démonstration.
- Aucune migration n’a été exécutée sur la base de production.

## Travaux restant à faire

- Auditer et terminer chaque espace métier et chaque parcours utilisateur.
- Compléter les modules spécialisés qui ne sont pas encore validés : santé scolaire, transport, restauration, bibliothèque, internat, cours vidéo, classes virtuelles et réseau éducatif.
- Vérifier les parcours complets d’admission, de scolarité, de comptabilité, de RH et de communication.
- Compléter la couverture française et créole de l’ensemble des écrans.
- Tester chaque rôle, les refus d’accès, l’isolation multi-établissement, les flux de données et les vues mobiles.
- Réaliser une revue de sécurité, de migrations et de sauvegarde avant toute mise en production.
- Effectuer la fusion finale uniquement après validation complète et autorisation explicite.

## Règle de livraison

Les modifications intermédiaires restent sur la branche de travail. La production ne sera pas fusionnée ni déployée avant l’intégration, les tests complets et l’autorisation finale.
