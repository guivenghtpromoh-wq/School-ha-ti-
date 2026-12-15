# School Haïti — Plan directeur de préparation à la production

> Document de pilotage. Les fonctionnalités listées ci-dessous sont des exigences cibles, pas une déclaration qu'elles sont déjà implémentées ou validées.
>
> **Branche de travail :** `feat/bulk-enrollment-installment-gated-reports`  
> **Règle de livraison :** aucun merge vers la branche de production, aucun déploiement de production et aucune migration sur la base réelle sans autorisation explicite du propriétaire.

## 1. Objectif et méthode

Objectif : amener chacun des dix espaces à 95–100 % de préparation à la production, uniquement après revue du code, validation fonctionnelle par le propriétaire et vérifications de sécurité. Un écran visible ou un bouton cliquable ne suffit pas : chaque fonction doit être reliée à des données persistées, à des règles métier, à des permissions serveur, à des états d'erreur et à une traçabilité.

Les tests automatisés ne seront pas lancés par l'agent, car le quota d'exécution disponible est épuisé. Le travail continuera par inspection statique du dépôt et revue des changements. Les scénarios manuels seront fournis au propriétaire, qui exécutera les tests depuis son téléphone et transmettra les résultats.

### Échelle de maturité

- **0–20 % :** absent ou simple maquette.
- **21–40 % :** base présente, couverture fonctionnelle faible.
- **41–60 % :** parcours principaux partiellement construits.
- **61–80 % :** couverture large, intégration et contrôles à terminer.
- **81–94 % :** presque prêt, validation et corrections restantes.
- **95–99 % :** prêt après validation manuelle et sécurité, réserves mineures documentées.
- **100 % :** exigences, sécurité, validation fonctionnelle, exploitation, sauvegarde, surveillance et procédures de reprise démontrées.

Aucun espace ne reçoit 95 % ou 100 % sur la seule base de l'existence de composants.

## 2. Les dix espaces et leur périmètre cible

### A. Direction — pilotage de l'établissement

- Tableau de bord avec indicateurs calculés depuis les données réelles, filtres par année, classe et période.
- Configuration de l'établissement, années scolaires, périodes, classes, niveaux, matières et coefficients sans plafond arbitraire injustifié.
- Affectation des professeurs aux classes et matières.
- Emploi du temps : création, modification, conflits de salles/professeurs/classes, jours, périodes, impression et publication.
- Dossiers élèves, parents/tuteurs et personnel ; importation par lots avec modèle, prévisualisation, validation, rapport d'erreurs et reprise sûre.
- Admissions, inscriptions, réinscriptions, transferts et départs.
- Suivi de présence, évaluations, notes, bulletins et publication.
- Gestion des versements et paramètres scolaires, sans possibilité de confirmer soi-même un encaissement si ce droit appartient à la comptabilité.
- Documents, annonces, événements, demandes et assistance.
- Journal des opérations et historique.
- Permissions minimales : pas de suppression irréversible de dossiers, notes, paiements ou pièces sensibles ; utiliser archivage, annulation contrôlée ou correction auditée selon le domaine.
- Confidentialité : aucune donnée médicale, disciplinaire, financière ou personnelle sensible hors du besoin professionnel autorisé.

### B. Professeur — enseignement et suivi pédagogique

- Tableau de bord personnel : classes, matières, séances, tâches et alertes qui concernent réellement le professeur.
- Emploi du temps publié et changements notifiés.
- Listes d'élèves limitées aux classes/matières affectées.
- Appel, retards, absences, justification et historique.
- Création d'évaluations, barèmes, saisie/importation de notes, brouillon, soumission et correction contrôlée.
- Devoirs, consignes, pièces jointes, échéances, remises et commentaires.
- Cours, leçons, ressources et progression pédagogique.
- Consultation des résultats publiés et des bulletins autorisés, sans modifier les résultats d'autres enseignants.
- Communication avec élèves, parents et direction selon les règles de l'établissement.
- Historique des modifications et traçabilité des notes.

### C. Élève — apprentissage personnel

- Tableau de bord adapté à l'élève et à son année/classe.
- Emploi du temps, matières, enseignants et calendrier.
- Cours, ressources, devoirs, échéances, dépôts et statut de correction.
- Résultats et bulletins publiés.
- Présences, retards et informations qui le concernent.
- Documents personnels et demandes administratives autorisées.
- Messagerie et annonces modérées.
- Accès strictement limité à son propre dossier ; aucune lecture d'un autre élève par modification d'identifiant ou d'URL.

### D. Parent / tuteur — suivi de ses enfants

- Un compte parent peut être lié à plusieurs enfants après vérification.
- Sélecteur d'enfant ; toutes les pages doivent conserver le bon contexte d'enfant.
- Résultats publiés, bulletins, devoirs, emploi du temps, absences et annonces.
- Factures, échéances, reçus et solde ; distinction nette entre déclaration d'un paiement et paiement confirmé.
- Demandes de rendez-vous, justificatifs d'absence et demandes administratives.
- Communication avec les interlocuteurs autorisés.
- Accès limité aux enfants effectivement liés au parent ; liens vérifiés côté serveur et dans le même établissement.

### E. Secrétariat / admissions / administration

- Préinscriptions et dossiers de candidature.
- Vérification des pièces, complétude, statut, décision et historique.
- Inscription, réinscription, transfert, changement de classe et départ avec validation et traçabilité.
- Dossiers élèves et contacts des responsables légaux.
- Génération et suivi des matricules et documents officiels selon les séquences de l'établissement.
- Attestations, certificats, lettres, relevés et modèles imprimables.
- Importation et correction de données en lots avec prévisualisation.
- Recherche, filtres, exports autorisés et archivage.
- Aucun accès par défaut aux notes confidentielles, données médicales ou fonctions de caisse.

### F. Comptabilité / finance

- Plan comptable et journaux, caisse, sessions de caisse et clôtures.
- Frais, versements, factures, remises autorisées, échéances et soldes.
- Encaissements, reçus numérotés, remboursements et annulations contrôlées.
- Paiements en USD et HTG avec devise enregistrée par opération ; aucune conversion implicite ni addition de devises différentes sans taux explicite et historique.
- Rapprochement, grand livre, balance, compte de résultat et rapports de caisse.
- Retards, créances, relances et historique par élève.
- Séparation des tâches : création des frais, validation des paiements, remboursements, clôture et audit selon permissions.
- Montants calculés en unités monétaires minimales ; opérations idempotentes et transactions atomiques.
- Le bulletin reste verrouillé si un versement obligatoire possède un solde strictement positif ; seul le serveur décide du déblocage à partir des paiements confirmés.

### G. Ressources humaines

- Dossiers du personnel et identifiants professionnels.
- Contrats, postes, départements, dates et renouvellements.
- Affectations, horaires, présence, retards et congés.
- Paie, primes, retenues, avances et bulletins de paie avec accès restreint.
- Évaluations, formation, documents et historique de carrière.
- Recrutement et intégration, départ et désactivation des accès.
- Rapports RH agrégés et exports contrôlés.
- Confidentialité stricte des salaires, pièces d'identité et informations personnelles.

### H. Services scolaires

- Transport : véhicules, chauffeurs, itinéraires, arrêts, affectations, listes et incidents.
- Cantine : menus, abonnements, allergies uniquement pour les rôles autorisés, commandes et suivi.
- Bibliothèque : catalogue, exemplaires, prêts, retours, réservations et pénalités configurables.
- Internat : chambres, lits, affectations, entrées/sorties et suivi autorisé.
- Santé scolaire : dossier hautement confidentiel, consentement et accès au strict besoin ; jamais exposé dans les espaces généraux.
- Inventaire, fournitures, maintenance et incidents.
- Clubs, activités, événements et visiteurs.
- Chaque service doit être activable/configurable indépendamment, avoir son propre écran, ses données, ses droits et son état vide.

### I. Super administrateur de la plateforme

- Vue multi-établissements avec séparation stricte des tenants.
- Création, vérification, activation, suspension et archivage des établissements selon procédure.
- Gestion des identités de plateforme et des permissions privilégiées.
- Gestion des demandes d'établissement et de support.
- Santé technique, statistiques agrégées et rapports d'exploitation.
- Journal d'audit inviolable pour actions sensibles.
- MFA, réauthentification pour actions critiques, sessions, révocation et récupération sécurisée.
- Accès aux données d'un établissement seulement selon une procédure autorisée, limitée, motivée et journalisée.
- Le super administrateur ne doit pas contourner silencieusement la confidentialité ni modifier des données financières sans piste d'audit.

### J. Portail public

- Présentation institutionnelle et informations publiques de chaque établissement.
- Recherche et découverte d'établissements selon données publiées.
- Formulaires de demande d'admission ou de contact avec validation anti-abus.
- Pages d'information, actualités et calendrier public contrôlé.
- Pages accessibles sur mobile, rapides, indexables et conformes aux règles d'accessibilité.
- Aucune donnée privée d'élève, parent, personnel ou établissement ne doit être exposée.
- Consentement, politique de confidentialité, conditions et contact de support.

## 3. Exigences transversales obligatoires

### Identité et autorisation
- Authentification robuste, activation à usage unique, expiration et révocation.
- Contrôle des permissions côté serveur sur chaque route et chaque objet.
- Ne jamais faire confiance à un rôle, UID, organisation, statut de paiement ou indicateur de vérification fourni par le navigateur.
- Cloisonnement tenant/établissement et vérification des liens parent-enfant et professeur-classe-matière.
- MFA et réauthentification pour actions administratives sensibles.

### Données et audit
- Validation stricte des entrées, contraintes DB et migrations revues.
- Transactions pour opérations multi-tables ; idempotence sur paiements, imports et créations répétables.
- Journaliser auteur, date, action, objet et motif pour les opérations sensibles.
- Suppression logique ou procédure de correction pour les données scolaires et financières.
- Sauvegardes, restauration testée, rétention et politique de conservation.

### Expérience utilisateur
- Interfaces mobiles prioritaires et utilisables sur Android.
- Espaces distincts : les tableaux de bord ne doivent pas être des copies avec un titre différent.
- Navigation cohérente, modules indépendants, recherche, filtres, pagination et états vides.
- États de chargement, succès, erreur, confirmation et absence de permission.
- Français et créole haïtien cohérents, sans texte technique exposé.

### Exploitation
- Gestion des erreurs sans fuite d'informations internes.
- Logs structurés, alertes, surveillance de disponibilité et limites de débit.
- Configuration par variables d'environnement ; aucun secret dans Git ou le navigateur.
- Procédures de déploiement, rollback, migration, sauvegarde et reprise.
- Vérification de la santé du backend distincte de la disponibilité du frontend.

## 4. Méthode de livraison par espace

Pour chaque espace :

1. Inventorier les pages, composants, routes, tables et permissions existants.
2. Établir une matrice exigences / présent / incomplet / absent / risque.
3. Définir les parcours utilisateurs et les règles métier.
4. Construire les écrans et composants manquants.
5. Construire ou corriger les routes serveur et validations.
6. Ajouter/mettre à jour le schéma et préparer une migration additive si nécessaire.
7. Vérifier statiquement les permissions, le cloisonnement et les erreurs.
8. Fournir au propriétaire une fiche de tests manuels sur téléphone.
9. Corriger les retours et documenter les limites.
10. N'augmenter le score de préparation qu'après preuve suffisante.

## 5. Ordre de réalisation

1. Socle commun : identité, autorisations, tenants, navigation, journal d'audit, documents et notifications.
2. Direction.
3. Secrétariat / admissions.
4. Comptabilité / finance.
5. Professeurs.
6. Élèves.
7. Parents / tuteurs.
8. Ressources humaines.
9. Services scolaires.
10. Super administrateur.
11. Portail public.
12. Revue transversale, exploitation et préparation finale.

Les dépendances seront traitées avant les écrans qui en dépendent. L'ordre pourra être ajusté si l'audit révèle un blocage de sécurité ou de données.

## 6. Registre des preuves et statut initial

| Espace | Statut initial | Preuve nécessaire pour déclarer prêt |
|---|---|---|
| Direction | À auditer ; composants et routes déjà présents | Parcours complet, permissions, confidentialité, imports, emplois du temps |
| Professeur | À auditer ; composants pédagogiques partagés présents | Affectations réelles, appel, notes, devoirs, résultats et restrictions |
| Élève | À auditer ; navigation dédiée présente | Données personnelles uniquement, cours, devoirs, résultats et présence |
| Parent | À auditer ; navigation et liens parent-enfant présents | Plusieurs enfants, vérification des liens, finances et bulletins |
| Secrétariat / admissions | À auditer ; administration et opérations présentes | Admission à inscription, documents, matricules, transferts et historique |
| Comptabilité / finance | À auditer ; caisse et versements en cours de construction | Encaissements, reçus, rapprochement, rapports, séparation des tâches |
| RH | À auditer ; routes et composants personnel présents | Contrats, congés, paie, accès confidentiels et audit |
| Services scolaires | À auditer ; modules spécialisés et opérations présents | Chaque service indépendant, données réelles et permissions |
| Super administrateur | À auditer ; interface et routes dédiées présentes | MFA, gouvernance multi-tenant, support, audit et actions privilégiées |
| Portail public | À auditer ; composants publics présents | Pages publiques, admissions, anti-abus, confidentialité et accessibilité |

## 7. Limites actuelles de validation

- Aucun test automatisé ou test sur base réelle ne sera lancé par l'agent tant que le quota gratuit n'est pas disponible.
- L'inspection statique peut détecter des défauts visibles dans le code, mais ne prouve pas le comportement en production.
- Les migrations seront préparées et relues, jamais appliquées à la base réelle sans autorisation.
- Les secrets déjà exposés ou suspects doivent être renouvelés via leurs fournisseurs ; ils ne doivent pas être recopiés dans les commits.
- Les branches de travail et previews restent séparées de la production jusqu'à validation explicite.

## 8. Définition de « prêt à 95–100 % »

Un espace ne peut atteindre ce niveau que si :
- tous les parcours critiques sont implémentés et reliés à la persistance réelle ;
- les permissions sont vérifiées côté serveur et testées manuellement par rôle ;
- les données d'un établissement ne sont pas accessibles depuis un autre ;
- les états d'erreur, limites et cas de bord sont traités ;
- le propriétaire a exécuté les scénarios manuels critiques ;
- les migrations, sauvegardes, logs, alertes et procédures de reprise sont prêts ;
- aucune vulnérabilité critique ou fonctionnalité critique bloquante ne reste ouverte.

**Le score final est une mesure de preuves, pas une estimation optimiste.**
