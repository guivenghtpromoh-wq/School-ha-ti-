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

- Terminer l’audit fonctionnel de chacun des dix espaces et vérifier les parcours réels de bout en bout.
- Finaliser la visioconférence de groupe hébergée dans School Haïti ; les séances planifiées et le suivi des présences déclarées sont présents, mais le lien de réunion est encore externe.
- Relier les élèves qui ne disposent pas encore d’un compte utilisateur au flux de validation des présences et terminer la visioconférence de groupe intégrée.
- Terminer les flux de modification, d’annulation et de consultation détaillée des dossiers pour les modules spécialisés.
- Compléter la couverture française et créole de l’ensemble des écrans.
- Tester chaque rôle, les refus d’accès, l’isolation multi-établissement, les flux de données et les vues mobiles.
- Ajouter les tests dédiés aux composants E2EE, au fil social et aux nouveaux parcours métier.
- Réaliser une revue de sécurité, de migrations et de sauvegarde avant toute mise en production.
- Effectuer la fusion finale uniquement après validation complète et autorisation explicite.

## Règle de livraison

Les modifications intermédiaires restent sur la branche de travail. La production ne sera pas fusionnée ni déployée avant l’intégration, les tests complets et l’autorisation finale.


## Correctifs supplémentaires — 11 décembre 2026

Commits ajoutés à la même branche de travail après le premier rapport :

- `d0e8d6f` : alignement de l’interface de messagerie avec l’API E2EE et ses champs réels (`members`, `senderPublicKey`, `ciphertext`, `iv`). Aucun envoi en texte clair en cas de clés manquantes.
- `e891851` : déchiffrement des messages reçus avec la clé publique de leur expéditeur ; les messages envoyés par le compte courant utilisent la clé du destinataire.
- `252e9ca` : initialisation des clés E2EE avant de publier l’utilisateur authentifié dans le contexte, pour éviter une interface active avant la disponibilité de ses clés.
- `2ac60cc` et `1bae1c8` : connexion du fil social aux routes réelles `/social/posts`, ajout des réactions et des commentaires avec les routes tenant-scoped existantes.
- `f85fd13` : séparation de la permission de gestion des dossiers RH de la permission de gestion de la paie. La gestion du personnel ne doit pas exiger automatiquement un droit de paie.

## Audit fonctionnel complémentaire

- Les routes serveur des opérations scolaires existent pour admissions, bibliothèque, prêts, transport, itinéraires, affectations, cantine, abonnements, inventaire, maintenance, RH, contrats, congés, paie, santé, discipline, notifications et internat.
- L’écran Opérations expose maintenant des sous-parcours dédiés pour les prêts/retours de bibliothèque, les itinéraires et affectations de transport, les abonnements de cantine, ainsi que les contrats, congés et la paie RH. Les décisions d’approbation/refus des congés sont reliées à la route serveur existante. Une route de lecture tenant-scoped a été ajoutée pour les affectations de transport. Les transitions de statut des admissions et interventions de maintenance sont également accessibles depuis les fiches.
- Les cours et leçons disposent d’un écran de gestion avec lecture native des fichiers vidéo directs pris en charge et ouverture sécurisée des autres ressources HTTPS. Les séances virtuelles planifiées sont maintenant associées à un cours, à une classe, à un enseignant et éventuellement à une leçon ; leur statut et le registre de présence sont suivis côté serveur. Le registre liste les élèves inscrits de la classe ; la Direction ou le professeur peut confirmer une présence ou enregistrer une absence pour les comptes reliés. Le lien de réunion reste externe : la visioconférence de groupe hébergée directement dans School Haïti n’est pas encore intégrée.
- Le fil social a été relié à ses vraies routes ; les tests d’intégration dédiés au flux social et les tests de composants E2EE restent à ajouter.
- La présence de tables et de routes ne sera pas considérée comme une validation de bout en bout : chaque parcours doit être exercé avec des comptes de rôles autorisés et refusés.



## Compléments opérationnels — 11 décembre 2026

- Ajout de sous-modules dédiés pour les prêts de bibliothèque, les itinéraires et affectations de transport, les abonnements de cantine, les contrats, congés et paie RH.
- Séparation du droit de gestion des dossiers du personnel et du droit de paie : la création d’un dossier RH ne requiert plus l’accès à la paie.
- `726f9ff` et `375b163` : contrôle séparé des permissions de lecture et de gestion de la paie dans l’interface, et correction de l’ordre des déclarations TypeScript.
- `11de04f` : nettoyage des libellés du tableau de gestion.
- `cd84edb` : ajout de la lecture des affectations de transport, limitée à l’établissement connecté.
- `aa10857` : affichage des élèves et itinéraires dans le registre des affectations de transport et ajout des décisions d’approbation/refus des congés.
- `b54318a` : omission des champs facultatifs laissés vides afin de préserver les valeurs par défaut côté serveur, notamment pour les calculs de paie.

Ces interfaces ne créent aucune donnée de démonstration et ne remplacent pas les contrôles d’autorisation serveur. Les principaux champs de référence (livre, emprunteur, élève, itinéraire, véhicule, article, classe et compte du personnel) utilisent des listes tenant-scoped et protégées par les permissions correspondantes. Le registre de présence liste les élèves inscrits et permet de confirmer présence ou absence ; la validation de bout en bout avec des comptes réels de chaque rôle reste à effectuer.


## Modules complémentaires — séances virtuelles et références réelles

- `6be91ec` : ajout de listes de référence limitées à l’établissement pour les emprunteurs, élèves du transport et élèves de la cantine.
- `ab56022` et `7dc54f7` : ajout de listes d’élèves protégées par les permissions Santé/Discipline et remplacement des saisies libres d’identifiants par des sélecteurs.
- `4314129` : lecture vidéo native des ressources directes MP4/WebM/OGG et des documents internes autorisés dans les leçons.
- `f9589ae` et `3daf4f9` : schéma et migration versionnée `0019_virtual_classrooms.sql` pour les séances et présences.
- `4efe838` et `9a9e6b4` : API de planification, de participation, de clôture et de consultation du registre des présences, avec contrôle d’accès au cours, au rôle et à l’établissement.
- `a728c82` : interface de planification des séances, association facultative à une leçon, lien HTTPS externe et commandes de statut/présence dans le gestionnaire de cours.
- `04f9922` : tests d’intégration ajoutés pour l’application de la migration virtuelle et le refus des accès non authentifiés aux nouvelles routes.
- `ab7beb7` et `6aa7d6d` : historique des mouvements de stock et formulaire d’entrée/sortie/ajustement relié aux articles réels.
- `af62c3b` et `8a869dd` : liste de classes tenant-scoped pour sélectionner une classe dans un dossier d’admission.
- `ba2b5fd` et `8d83754` : sélection des comptes actifs du personnel depuis une route protégée par les permissions RH, sans exposer courriel ni téléphone.
- `b537a8d` : extension des tests d’accès non authentifiés aux listes de classes, mouvements de stock et comptes du personnel.
- `3c1c144` : registre de présence étendu à tous les élèves inscrits de la classe, avec statut « à confirmer » lorsque aucune présence ou absence n’a encore été enregistrée.
- `61cda3d` : actions de validation de présence et de déclaration d’absence pour la Direction et le professeur.
- `1b257bd` et `972eabe` : tests de confirmation/absence, d’unicité de présence et de refus d’accès aux élèves pour la gestion du registre.

- `d142d71` : correction de la configuration des sous-modules de stock après un échec de vérification TypeScript.
- `314000d` : matrice d’autorisation mise à jour pour les routes de consultation et d’historique ajoutées.


La participation enregistrée est une déclaration d’entrée/sortie dans la séance ; elle ne constitue pas une preuve indépendante de présence par un système vidéo hébergé.

### Visioconférence de groupe intégrée — première version WebRTC mesh
- `2b26390` : relais de signalisation pour les offres, réponses et candidats ICE d’une salle virtuelle.
- `489a33c` : authentification des participants par session WebSocket, établissement, séance active, rôle et appartenance au cours ; gestion des arrivées/départs et heartbeat de salle via Redis avec TTL.
- `93c417d`, `b508392` et `75b7014` : composant de visioconférence dans le gestionnaire de cours, flux audio/vidéo locaux et distants, commandes micro/caméra, reconnexion/erreurs et sortie de salle.
- `3586d2d` : liaison des séances démarrées au composant de salle intégré ; l’appel à la route de présence est effectué avant l’ouverture de la salle.
- `030064e` : tests unitaires du relais de signalisation de salle.
- `2b26390` : relais Redis des messages de signalisation WebRTC propres à une salle.
- `489a33c` : contrôle serveur de l’accès à une séance virtuelle active et de l’appartenance à l’établissement, au cours et à la classe ; gestion des membres temporaires de salle et limite de six participants.
- `93c417d`, `b508392`, `75b7014` : interface audio/vidéo intégrée, flux média locaux/distants, commandes micro/caméra, sortie et gestion des erreurs.
- `3586d2d` : raccordement de la salle intégrée aux séances planifiées et au registre de présence.
- `b2d6d3e`, `e0a0c40`, `f94d26a` : corrections de types et de cycle de vie du composant de salle.
- `80d4884` : matrice d’autorisation complétée pour les messages WebSocket de la salle virtuelle.
- `01cf4f6` et `d5f51cc` : nettoyage de salle autorisé après fin de séance et libération des périphériques média à la déconnexion WebSocket.
- `4b52b51` : sortie de séance idempotente lorsqu’un participant n’a pas encore de présence active.
- `bafdb62` et `8595e55` : présence enregistrée après l’accusé de réception de la salle WebRTC, et non avant l’autorisation média ou la connexion de signalisation.
- `c869cac` : test d’intégration pour la sortie d’une séance avant toute présence.
- `b8df9ed` : test d’intégration supplémentaire : un élève inscrit dans une autre classe du même établissement ne peut ni lister les séances du cours ni rejoindre la séance.
- `c149f75` : prérequis de déploiement documenté : la salle WebRTC nécessite le serveur Node persistant et ne fonctionne pas sur le handler Vercel serverless seul.

- `e4053e1` et `b5239bd` : solution de repli vidéo seule si le microphone n’est pas disponible, en plus du mode audio seul ; contrôles désactivés quand le périphérique correspondant manque.

- `332a901`, `0597530`, `a2e581c` et `6f8aa28` : libellés et états de la visioconférence intégrée disponibles en français et en créole haïtien.


- Capacité volontairement limitée à six participants pour cette première version mesh : chaque navigateur établit une connexion WebRTC avec les autres participants. Il ne s’agit pas d’un SFU/serveur média centralisé ; la charge réseau et la compatibilité NAT dépendent des appareils et de la disponibilité d’un serveur TURN configuré.
- Les liens HTTPS externes restent facultatifs comme solution de secours, mais ne sont plus nécessaires pour utiliser la salle intégrée.
- À vérifier avant mise en production : tests WebSocket multi-clients, appels réels Android/desktop, stabilité sur plusieurs instances, configuration TURN, fermeture de salle, gestion des déconnexions et validation des autorisations multi-établissement.

## Prérequis de déploiement pour la visioconférence

La salle WebRTC utilise le WebSocket même origine `/ws/signaling` et l’authentification par cookie HttpOnly. Le `vercel.json` actuel ne route que `/api/*` vers le handler serverless et redirige les autres chemins vers `index.html` : un déploiement Vercel serverless seul ne fournit donc pas le serveur WebSocket persistant requis. La visioconférence doit être servie par le serveur Node persistant du `Dockerfile` (ou par un reverse proxy configuré vers ce serveur, en conservant une origine et une session compatibles). Aucun serveur persistant ni URL WebSocket externe n’a été configuré ou déployé dans cette étape. Un backend externe séparé nécessiterait en plus un mécanisme de ticket WebSocket à usage unique ou une stratégie de cookie inter-sous-domaines correctement sécurisée.

## Revue de sécurité — réconciliation avec la branche active

- `8ce48b8` et `d9ff369` : la matrice d’autorisation distingue désormais les constats historiques de `main` des corrections déjà présentes sur la branche active.
- Les contrôles vérifiés dans le code actif comprennent : protection du handler Vercel, profil public minimal pour les utilisateurs plateforme, documents du personnel rattachés au même tenant et au stockage sécurisé, permissions dédiées aux dossiers médicaux/disciplinaires, date de naissance réelle obligatoire, sélection explicite de l’enseignant responsable de l’appel et validation des pièces jointes E2EE.
- Points encore ouverts : la suppression physique d’un élève, l’arbitrage de l’accès de la Direction aux champs RH très sensibles, les tests systématiques des relations multi-tenant et la recette sur deux établissements.
- Aucun déploiement ni changement de base de production n’a été effectué.

## État CI le plus récent

- Sur le commit `033a8fd`, la CI GitHub Actions `48892574587` a terminé avec succès : TypeScript, tests automatisés, build frontend et build du conteneur.
- La CI complète `48893932105` sur `dd12bdd` a réussi : TypeScript, tests, build frontend et conteneur de production.
- La CI `48894224114` sur `7678933` a réussi TypeScript, les tests automatisés, le build frontend et le build du conteneur ; le scan des secrets `48894224178` a également réussi.
- La CI plus récente `48894559232`, déclenchée après le test d’accès hors classe (`b8df9ed`), a réussi TypeScript ; les tests automatisés sont encore en cours. Le scan des secrets `48894559220` a terminé ses étapes de scan avec succès. La validation du nouveau test et les builds finaux doivent être confirmés avant livraison.
- Le scan des secrets était réussi sur les commits précédemment observés ; le dernier scan doit également être vérifié.
