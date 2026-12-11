# SCHOOL HAÏTI — Cahier des charges fonctionnel

**Version :** 1.0 — 11 décembre 2026  
**Statut :** spécification cible à valider avant développement  
**Dépôt :** guivenghtpromoh-wq/School-ha-ti-  
**Branche documentaire :** `docs/school-haiti-functional-spec-audit-2026-12-11`

## 1. Vision et objectifs

School Haïti est une plateforme intégrée de gestion d'établissements scolaires haïtiens. Elle doit couvrir les opérations administratives, pédagogiques, financières, humaines et les services aux élèves, tout en proposant des espaces réellement distincts selon les responsabilités des utilisateurs.

La plateforme doit :
- centraliser les données d'un établissement sans mélanger celles d'autres établissements ;
- proposer des parcours cohérents sur téléphone Android et ordinateur ;
- fonctionner en français et en créole haïtien ;
- préserver les données et modules déjà présents dans le dépôt ;
- utiliser des données réelles, avec des états vides explicites lorsque les données n'existent pas ;
- appliquer les règles d'accès dans l'API et non uniquement dans l'interface ;
- permettre d'activer des modules selon les services réellement proposés par chaque école.

Ce cahier décrit une cible fonctionnelle. Il ne certifie pas que les fonctionnalités listées sont déjà implémentées.

## 2. Périmètre et principes

### 2.1 Espaces utilisateurs

La cible comprend :
1. Direction d'établissement ;
2. Professeur ;
3. Élève ;
4. Parent / tuteur ;
5. Secrétariat et administration ;
6. Comptabilité et finances ;
7. Ressources humaines ;
8. Services scolaires (bibliothèque, équipements, installations) ;
9. Super administrateur de la plateforme ;
10. Portail public de l'établissement.

Modules spécialisés activables :
- Santé scolaire / infirmerie ;
- Transport scolaire ;
- Internat ;
- Restauration / cantine ;
- Bibliothèque ;
- Cours vidéo et classes virtuelles ;
- Messagerie et réseau éducatif.

La bibliothèque est un module du domaine Services scolaires, accessible aux personnes autorisées ; elle peut avoir une interface de travail dédiée pour le bibliothécaire. Le personnel administratif, la comptabilité et les RH sont des espaces fonctionnels pouvant être attribués à une même personne avec des permissions distinctes. Il ne faut pas imposer un compte différent à chaque fonction.

### 2.2 Principes non négociables

- Une seule plateforme et une base de services partagée, pas dix applications indépendantes.
- Séparation stricte des organisations (multi-tenant) et contrôle de propriété de chaque ressource.
- Rôles de base complétés par des permissions granulaires et des affectations (école, campus, service, classe, matière).
- Le serveur est l'autorité pour l'identité, le rôle, l'organisation et les droits.
- Pas de comptes, écoles, élèves, notes, paiements, statistiques ou messages fictifs présentés comme réels.
- Pas de suppression destructive de données scolaires ou financières sans procédure contrôlée, historique et autorisation.
- Pas de déploiement ni de migration de production pendant les travaux de spécification et d'audit.
- Les règles scolaires, financières, médicales et de conservation doivent être configurables et validées par l'établissement ; ne pas inventer des obligations légales.

## 3. Identité, organisations et accès

### 3.1 Organisation et structure

Chaque organisation scolaire possède :
- identité officielle, nom d'affichage, code unique et coordonnées ;
- statut (demande, vérification, active, suspendue, archivée) ;
- un ou plusieurs campus si nécessaire ;
- années scolaires, périodes et calendrier ;
- paramètres de langue, fuseau horaire, devise et formats ;
- modules activés ;
- règles d'accès et responsables désignés.

Les identifiants d'organisation doivent être résolus côté serveur à partir de la session. Une valeur `organizationId` envoyée par le navigateur ne constitue jamais une preuve d'appartenance.

### 3.2 Comptes et permissions

Les profils de base sont Direction, Professeur, Élève, Parent et Super administrateur. Les profils de Secrétariat, Comptabilité, RH, Bibliothécaire, Infirmier, Transport et Internat doivent être modélisés comme fonctions ou rôles spécialisés selon le modèle existant, avec permissions attribuables. Éviter de créer des rôles rigides en grand nombre si les permissions peuvent être composées.

Chaque permission doit définir :
- ressource et action (lire, créer, modifier, valider, publier, exporter, archiver, supprimer) ;
- portée (plateforme, organisation, campus, classe, élève lié, dossier/service) ;
- éventuelle réauthentification ou validation à deux personnes ;
- journalisation requise.

Un compte peut cumuler plusieurs fonctions au sein d'une même organisation, sans obtenir automatiquement les droits des autres fonctions.

### 3.3 Cycle de vie du compte

- invitation ou activation contrôlée ;
- vérification de l'identité et des coordonnées selon la politique de l'école ;
- création et renouvellement de mot de passe ;
- récupération de compte sans révéler l'existence d'un compte ;
- MFA pour les comptes privilégiés et les actions sensibles lorsque configurée ;
- affichage et révocation des sessions/appareils ;
- suspension, réactivation et clôture ;
- historique des actions d'administration.

## 4. Espaces et fonctionnalités détaillés

## 4.1 Direction d'établissement

**Objectif :** piloter l'école et superviser ses opérations.

### Tableau de bord
- synthèse des effectifs et de leur évolution ;
- inscriptions et réinscriptions en cours ;
- présence/absence du jour ;
- répartition par cycle, classe et campus ;
- état des évaluations et bulletins ;
- synthèse financière avec droits appropriés ;
- alertes, tâches en attente et calendrier ;
- activités récentes et rapports.

Chaque indicateur doit être calculé depuis des données autorisées, datées et traçables. Afficher chargement, erreur, absence de données et zéro comme états distincts.

### Gestion académique
- années scolaires, périodes, trimestres/semestres ;
- cycles, niveaux, classes, sections, salles ;
- matières, coefficients et programmes ;
- affectations enseignants/classes/matières ;
- emplois du temps et calendrier ;
- règles de notation et de validation ;
- paramètres de publication des résultats.

### Gestion des élèves
- dossiers, matricules, inscriptions et réinscriptions ;
- admissions, transferts, changements de classe ;
- liens parent/tuteur et contacts d'urgence ;
- documents, historique, statut et archivage ;
- listes, filtres, exports autorisés ;
- anciens élèves et attestations.

### Pilotage pédagogique
- examens, évaluations, notes et moyennes ;
- suivi de progression des programmes ;
- validation et publication des résultats ;
- bulletins, appréciations et relevés ;
- analyses par matière, classe et période ;
- suivi des devoirs et activités pédagogiques.

### Vie scolaire
- présences, absences, retards et justifications ;
- incidents, discipline, sanctions et récompenses ;
- convocations, autorisations et suivis ;
- règlement intérieur et calendrier des événements.

### Gouvernance
- réunions, comptes rendus et décisions ;
- objectifs et plans d'amélioration ;
- délégations, permissions et responsables ;
- journal d'audit des actions sensibles.

## 4.2 Professeur

**Objectif :** préparer les cours, enseigner, évaluer et suivre les classes qui lui sont attribuées.

- tableau de bord personnalisé : cours du jour, tâches à corriger, appels à faire, échéances ;
- classes, groupes, matières et élèves affectés ;
- emploi du temps et calendrier ;
- plan de cours, syllabus, progression et journal de classe ;
- leçons, ressources, documents et liens pédagogiques ;
- devoirs, exercices, projets, quiz et travaux de groupe ;
- critères, barèmes, évaluations et examens ;
- saisie/correction des notes, commentaires et propositions de bulletins ;
- appel, absences, retards et observations ;
- communication avec élèves, parents et direction selon permissions ;
- cours vidéo, classes virtuelles et ressources enregistrées ;
- historique des activités et statistiques limitées à ses affectations.

Un professeur ne doit pas consulter les dossiers de classes non affectées ni modifier les résultats après verrouillage sans procédure de déverrouillage autorisée et journalisée.

## 4.3 Élève

**Objectif :** accéder à son parcours scolaire et effectuer ses travaux.

- tableau de bord personnel et calendrier ;
- profil scolaire et documents publiés ;
- classes, matières, emploi du temps et leçons ;
- devoirs à faire, échéances et soumissions ;
- corrections et retours des enseignants ;
- exercices, quiz et projets ;
- notes, moyennes, examens et bulletins publiés ;
- présence, absences et retards le concernant ;
- bibliothèque et ressources numériques ;
- cours vidéo et classes virtuelles ;
- annonces, messages et activités scolaires ;
- demandes administratives autorisées ;
- préférences de langue et de notification.

L'élève ne voit que ses propres informations et les contenus destinés à sa classe ou à son groupe.

## 4.4 Parent / tuteur

**Objectif :** suivre les enfants légalement ou administrativement liés au compte.

- tableau de bord familial avec sélection de l'enfant ;
- dossiers et informations scolaires autorisées ;
- notes, résultats, bulletins et appréciations publiés ;
- devoirs, calendrier, emplois du temps ;
- présences, absences, retards et demandes de justification ;
- frais, factures, échéances, paiements enregistrés et reçus ;
- convocations, rendez-vous et réunions ;
- messages avec l'école et enseignants ;
- documents et autorisations parentales ;
- notifications importantes.

Les liens parent-enfant doivent être vérifiés côté serveur. Le parent ne doit accéder qu'aux enfants effectivement associés à son compte et aux données permises par son statut.

## 4.5 Secrétariat et administration

**Objectif :** gérer les opérations administratives courantes.

- préinscriptions, candidatures et liste d'attente ;
- vérification des pièces et dossiers incomplets ;
- admissions, inscriptions, réinscriptions et transferts ;
- registre des élèves, parents et contacts ;
- création contrôlée de matricules ;
- attestations, certificats, relevés et cartes scolaires ;
- modèles, numérotation, génération et vérification des documents ;
- accueil, visiteurs, rendez-vous et courrier ;
- calendrier des échéances administratives ;
- archivage et demandes de dossiers ;
- rapports administratifs.

Les actions doivent être limitées à la fonction attribuée. Le secrétariat ne reçoit pas automatiquement l'accès aux données médicales, aux salaires ou à la comptabilité.

## 4.6 Comptabilité et finances

**Objectif :** enregistrer les obligations et mouvements financiers de l'établissement.

- catalogue des frais et règles de facturation ;
- frais d'inscription, scolarité, examens et services ;
- factures individuelles et familiales ;
- échéanciers, remises, bourses et exonérations autorisées ;
- caisse, ouverture/fermeture et sessions de caisse ;
- encaissements selon les moyens réellement acceptés ;
- reçus numérotés et historique ;
- dépenses, justificatifs, budgets et catégories ;
- créances, soldes et rapprochements ;
- écritures et journaux comptables ;
- rapports par période et exports autorisés ;
- validation, remboursement, annulation et correction avec traçabilité.

Les montants doivent être stockés en unités monétaires exactes (pas de calcul monétaire en flottants binaires), avec devise et règles d'arrondi explicites. Une opération financière ne doit pas être supprimée silencieusement. Le paiement en espèces peut être pris en charge ; tout autre moyen doit être activé uniquement si réellement configuré par l'école.

## 4.7 Ressources humaines

- registre du personnel et fonctions ;
- départements, postes et affectations ;
- recrutement et candidatures si activés ;
- contrats, pièces et dates d'échéance ;
- horaires, présence, absences et congés ;
- formations et évaluations professionnelles ;
- rémunération, primes, retenues et paie ;
- bulletins de paie et historique ;
- départs, clôture et archivage.

Les salaires, identifiants nationaux et pièces RH doivent avoir des permissions spécifiques et des consultations journalisées.

## 4.8 Services scolaires

### Bibliothèque
- catalogue, exemplaires, auteurs et catégories ;
- adhésions et droits d'emprunt ;
- prêts, retours, renouvellements et réservations ;
- retards, pertes et dégradations ;
- inventaire, acquisitions et rapports.

### Équipements et inventaire
- matériel, mobilier, équipements numériques ;
- catégories, fournisseurs et localisation ;
- attribution à une salle ou personne ;
- entrées, sorties et transferts ;
- maintenance, réparations et historique ;
- inventaires périodiques.

### Installations
- salles, laboratoires, terrains et espaces ;
- réservations et conflits de disponibilité ;
- signalement d'incident ;
- entretien et maintenance préventive.

## 4.9 Super administrateur de la plateforme

**Objectif :** exploiter le service global, sans agir comme directeur d'une école.

- tableau de bord de santé de la plateforme ;
- demandes d'adhésion et validation d'établissements ;
- provisionnement, suspension et réactivation ;
- gestion des identités et administrateurs de plateforme ;
- rôles et permissions globales ;
- modules activés et quotas ;
- plans et abonnements si le modèle commercial est confirmé ;
- assistance et tickets ;
- notifications de service ;
- surveillance API, base, stockage et files de traitement ;
- sauvegardes, restauration et incidents ;
- journaux d'audit globaux ;
- politiques de sécurité et configuration ;
- documentation et statut des versions.

L'accès aux données personnelles des écoles n'est pas automatique. Le support doit utiliser un accès exceptionnel, limité dans le temps, justifié, autorisé et audité. Les actions de plateforme ne doivent pas contourner l'isolation tenant.

## 4.10 Portail public

- présentation de l'établissement ;
- cycles, niveaux et programmes ;
- calendrier et actualités publiques ;
- conditions d'admission et préinscription ;
- formulaire de demande d'information ;
- coordonnées et localisation publiées ;
- documents publics ;
- vérification de documents via identifiant non devinable et réponse minimale ;
- accès à la connexion/activation.

Aucune donnée d'élève, facture, dossier ou document privé ne doit être exposée par le portail public.

## 5. Modules spécialisés

## 5.1 Santé scolaire / infirmerie
- accès réservé au personnel habilité ;
- dossier de santé minimal et informations nécessaires aux soins ;
- visites, symptômes déclarés, interventions et suivi ;
- accidents et incidents ;
- médicaments administrés uniquement selon protocole autorisé ;
- contacts d'urgence et notification au responsable selon règles ;
- autorisations parentales ;
- journal de consultation et accès d'urgence tracé ;
- rapports agrégés non identifiants lorsque possible.

Les dossiers de santé sont particulièrement sensibles. Le directeur et les professeurs ne doivent pas disposer automatiquement de leur contenu.

## 5.2 Transport scolaire
- véhicules, documents et capacité ;
- chauffeurs et accompagnateurs ;
- itinéraires, arrêts et horaires ;
- inscription et affectation des élèves ;
- listes de montée/descente ;
- présence par trajet ;
- incidents et retards ;
- entretien et disponibilité des véhicules ;
- alertes aux parents ;
- frais de transport si activés.

La géolocalisation en temps réel est une option distincte, soumise à une décision explicite, une base légitime, une politique de conservation et des protections renforcées.

## 5.3 Internat
- bâtiments, chambres et lits ;
- capacité et affectations ;
- entrées/sorties et présence ;
- autorisations de sortie et visites ;
- incidents et discipline ;
- restauration et services associés ;
- facturation si applicable ;
- suivi des résidents et alertes.

## 5.4 Restauration / cantine
- menus et calendrier ;
- inscriptions et forfaits ;
- repas servis et présence ;
- stocks et approvisionnement ;
- fournisseurs et livraisons ;
- coûts et tarifs définis par l'école ;
- allergies et restrictions alimentaires avec accès limité ;
- rapports de consommation et pertes.

## 5.5 Cours vidéo et classes virtuelles
- création de cours/sessions ;
- calendrier, invitations et inscriptions ;
- contrôle d'accès par classe et rôle ;
- audio/vidéo, partage de contenu si supporté ;
- présence et durée de participation ;
- ressources et enregistrements avec politique de conservation ;
- modération, signalement et contrôle enseignant ;
- compatibilité Android et réseau à faible débit ;
- gestion des interruptions et reconnexion.

La plateforme doit distinguer un appel privé d'une classe virtuelle structurée. Les enregistrements ne sont pas activés par défaut.

## 5.6 Messagerie et réseau éducatif
- conversations individuelles et groupes autorisés ;
- pièces jointes privées ;
- annonces officielles ;
- publications de classe/club ;
- commentaires et réactions si activés ;
- signalement, modération et blocage ;
- notifications et préférences ;
- appels audio/vidéo selon permissions ;
- règles de conservation et suppression ;
- protection contre spam, harcèlement et partage non autorisé.

Le réseau éducatif doit être modéré et adapté aux mineurs. Les paramètres de confidentialité doivent être restrictifs par défaut.

## 6. Fonctionnalités transversales

- recherche globale respectant les permissions ;
- notifications in-app et canaux configurés ;
- calendrier et rappels ;
- documents privés et génération PDF ;
- exports CSV/PDF avec autorisation ;
- journal d'audit ;
- centre d'aide et tickets ;
- préférences personnelles ;
- accessibilité WCAG 2.2 AA comme objectif de conception ;
- interface responsive et priorité Android ;
- français et créole haïtien ;
- gestion des fuseaux horaires, dates et devise ;
- états de chargement, erreur, vide, succès et hors-ligne ;
- pagination, filtres et recherche performante ;
- sauvegarde, restauration et continuité de service.

## 7. Langues

Langues requises au lancement de la cible :
- français (`fr`) ;
- créole haïtien (`ht`).

Exigences :
- toutes les chaînes UI doivent passer par le système de traduction ;
- aucune traduction métier ne doit être construite à la volée dans les composants ;
- les formats de date, nombre, montant et messages doivent être localisés ;
- les contenus saisis par les écoles ne sont pas traduits automatiquement ;
- une clé manquante doit être détectée en CI ;
- les deux langues doivent couvrir les mêmes parcours et états d'erreur.

## 8. Modèle fonctionnel des données

Entités centrales à préserver/faire évoluer après audit du schéma :
- organisation, campus, année scolaire, période ;
- compte, session, rôle, permission, affectation ;
- élève, parent/tuteur, lien élève-responsable ;
- personnel, enseignant, contrat, affectation ;
- classe, matière, emploi du temps ;
- présence, évaluation, note, historique, bulletin ;
- cours, leçon, devoir, soumission, quiz ;
- facture, paiement, reçu, caisse, écriture ;
- conversation, membre, message, appel, publication ;
- document, notification, audit ;
- livre, prêt, véhicule, itinéraire, affectation transport ;
- menu cantine, abonnement repas, inventaire, maintenance ;
- dossier de santé et incident disciplinaire ;
- internat, chambre, lit et affectation à ajouter si absent.

Les relations doivent comporter les clés et contraintes adaptées, avec organisation vérifiée pour chaque accès. Les changements de schéma doivent être progressifs, testés sur base vierge et copie représentative, sans réinitialisation des données existantes.

## 9. Règles métier communes

- Un élève appartient à une organisation et à une année/classe selon son statut.
- Un parent doit être lié explicitement à chaque enfant.
- Un professeur agit sur les classes, matières et périodes qui lui sont affectées.
- Les notes suivent une période, une matière, un barème et un statut de validation.
- Une note publiée ne peut être changée que par un processus autorisé et tracé.
- Une présence est rattachée à une séance/date/classe et à un auteur habilité.
- Une facture et un paiement sont des enregistrements distincts ; un reçu est lié à une opération confirmée.
- Une annulation financière crée une trace et, si nécessaire, une écriture inverse plutôt qu'une suppression.
- Les documents privés sont téléchargés après contrôle d'accès serveur.
- Les notifications ne doivent pas révéler de données sensibles sur écran verrouillé.
- Les données de santé, RH et discipline nécessitent des permissions dédiées.
- Les statistiques affichent leur période, leur source et leur état de disponibilité.

## 10. Parcours critiques à accepter

1. Création/validation d'une école et initialisation de son espace.
2. Création d'une année scolaire, de cycles, classes et matières.
3. Admission d'un élève et création du lien parent/tuteur.
4. Activation sécurisée des comptes direction, professeur, élève et parent.
5. Affectation d'un professeur à une classe et une matière.
6. Création d'un emploi du temps et affichage par profil.
7. Appel par le professeur et notification autorisée au parent.
8. Création d'un devoir, soumission par l'élève et correction.
9. Création d'une évaluation, saisie, validation et publication des notes.
10. Génération et consultation d'un bulletin.
11. Facturation, encaissement, reçu et rapprochement.
12. Création d'un ticket administratif et émission d'un certificat.
13. Prêt/retour d'un livre.
14. Inscription transport/cantine/internat selon module activé.
15. Enregistrement d'une visite à l'infirmerie avec accès restreint.
16. Création d'une classe virtuelle et vérification de présence.
17. Conversation et pièce jointe avec contrôle des participants.
18. Suspension d'un compte et révocation des sessions.
19. Tentative d'accès à une ressource d'un autre établissement : refus.
20. Export ou téléchargement d'un document : autorisation et audit.

## 11. États d'interface obligatoires

Chaque écran de liste, formulaire ou tableau de bord doit gérer :
- chargement ;
- succès avec données ;
- état vide normal ;
- aucune permission ;
- erreur réseau/serveur ;
- validation invalide ;
- conflit ou ressource modifiée ;
- session expirée ;
- opération en cours ;
- confirmation d'action sensible.

Aucun indicateur ne doit être remplacé par un nombre fictif. Les listes vides doivent expliquer comment commencer, si l'utilisateur a le droit de créer les éléments.

## 12. Sécurité, confidentialité et conformité

- authentification et sessions gérées côté serveur ;
- autorisation par action, rôle, organisation et ressource ;
- protection IDOR et tests multi-tenant négatifs ;
- CSRF, limitation de débit, validation Zod et en-têtes de sécurité ;
- MFA pour les comptes privilégiés ;
- fichiers privés via stockage contrôlé et URL temporaire ;
- chiffrement en transit et protection des secrets ;
- journaux sans mots de passe, jetons ou contenu confidentiel ;
- audit des lectures/écritures sensibles ;
- politiques de conservation et suppression documentées ;
- procédure d'incident, sauvegarde et restauration ;
- règles particulières pour les mineurs, la santé et les communications.

## 13. Exigences non fonctionnelles

- Android en priorité, puis tablette et ordinateur ;
- interface utilisable sur connexion lente et appareils modestes ;
- pagination serveur pour listes volumineuses ;
- aucune dépendance à une valeur de démonstration ;
- erreurs compréhensibles et identifiants de corrélation ;
- disponibilité et performances mesurées, objectifs chiffrés à définir après mesure ;
- tests automatisés et tests manuels documentés ;
- observabilité sans collecte excessive de données personnelles.

## 14. Découpage de réalisation proposé

### Phase 0 — Audit et sécurisation préalable
Inventaire complet des fichiers, routes, tables, permissions, traductions, tests, CI et déploiements. Vérifier les secrets exposés, migrations et isolation tenant. Aucun changement métier.

### Phase 1 — Fondations communes
Permissions granulaires, séparation des organisations, cycle de vie des comptes, traductions complètes, états d'interface, audit et navigation par rôle.

### Phase 2 — Espaces fondamentaux
Direction, Professeur, Élève, Parent. Tableaux de bord et menus distincts, données réelles et parcours de base validés.

### Phase 3 — Opérations de l'école
Secrétariat, comptabilité, RH, documents, gestion des services et inventaire.

### Phase 4 — Modules spécialisés
Santé, transport, internat, restauration, bibliothèque, classes virtuelles et réseau éducatif. Activer uniquement les modules réellement configurés.

### Phase 5 — Portail public et administration plateforme
Portail public, demandes d'admission, console super administrateur, assistance et observabilité.

### Phase 6 — Recette générale
Tests de rôle, sécurité, isolation multi-école, mobile, accessibilité, sauvegarde/restauration et vérification de déploiement en environnement de test.

Chaque phase doit être livrée derrière des critères d'acceptation, sans activer une fonction incomplète pour des utilisateurs réels.

## 15. Critères de réception globale

La plateforme ne peut être déclarée prête que lorsque :
- chaque espace affiche son propre tableau de bord et ses modules autorisés ;
- tous les parcours critiques sont testés de bout en bout ;
- les permissions sont vérifiées côté serveur ;
- les tests inter-établissements négatifs passent ;
- les données financières et médicales ont des protections spécifiques ;
- aucune donnée de démonstration n'est exposée comme réelle ;
- les migrations sont reproductibles et la restauration vérifiée ;
- français et créole couvrent tous les écrans livrés ;
- l'expérience Android est validée ;
- build, typecheck, tests et contrôles de sécurité passent ;
- les procédures d'exploitation et d'assistance sont documentées.

## 16. Décisions encore à confirmer avant développement

- niveaux scolaires/cycles exacts et structure des années/périodes ;
- règles de notation, coefficients, arrondis et publication ;
- frais, échéanciers, réductions et moyens d'encaissement réellement acceptés ;
- rôles du personnel et matrice détaillée de permissions ;
- services spécialisés activés par établissement ;
- politique de santé scolaire et personnes habilitées ;
- transport et éventuelle géolocalisation ;
- règles d'enregistrement des classes virtuelles ;
- conservation des messages, documents et dossiers ;
- plans commerciaux et abonnements de la plateforme ;
- obligations légales et règles de conservation applicables en Haïti.

Aucune de ces règles ne doit être codée sur la base d'une supposition.
