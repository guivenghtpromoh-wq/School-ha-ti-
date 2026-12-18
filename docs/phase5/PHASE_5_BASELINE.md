# Phase 5 — Audit initial et stratégie de livraison

Branche de travail : feat/school-haiti-phase5-services-campuslink
Commit de base : e43369ee7a11340a6df1a81a959265f599247f2b
Périmètre : LOT 5 — Services/CampusLink du cahier directeur v2.

## 1. Règles de livraison

- Conserver l'identité et la session School Haïti existantes.
- Ne pas créer de deuxième compte ni de système d'identité parallèle pour CampusLink.
- Ne pas remplacer une fonctionnalité existante sans preuve de lacune.
- Toutes les lectures et écritures des services scolaires doivent être isolées par établissement côté serveur.
- Toute transition métier doit être validée côté serveur, auditée et couverte par des tests positifs et négatifs.
- Pas de données fictives dans les parcours de production.
- Pas de fusion ni de déploiement sans autorisation explicite.
- Ne déclarer un module terminé qu'après tests, migrations, typecheck, build et scans sur le commit exact.

## 2. Inventaire existant

### Transport scolaire
Présent : tables transport_vehicles, transport_routes, transport_assignments; endpoints de lecture/création des véhicules, itinéraires et affectations; sélection des élèves inscrits; interface Direction/Services scolaires.

Lacunes constatées à traiter :
- la capacité du véhicule est enregistrée mais n'est pas contrôlée lors des affectations;
- aucune transition complète d'affectation (suspension, fin, réactivation) n'est exposée dans le workflow transport;
- l'itinéraire n'a pas de cycle de vie explicite;
- l'unicité des plaques par établissement doit être garantie en base;
- les affectations simultanées sur un même véhicule doivent être sérialisées et testées;
- la relation chauffeur/véhicule est actuellement stockée comme texte, sans dossier personnel lié.

### Cantine
Présent : menus hebdomadaires, allergènes, abonnements d'élèves et endpoints associés.

À auditer/compléter : unicité du menu par date et jour, cycle d'abonnement, capacité/présence au repas, vérification des droits sur l'élève, et cohérence entre inscription et service réellement consommé.

### Bibliothèque
Présent : catalogue, exemplaires disponibles, prêts et retours transactionnels.

À auditer/compléter : échéances, retards, renouvellements, pertes/dégradations, historique par emprunteur, réservation, contrôle des exemplaires et transitions idempotentes.

### Maintenance
Présent : tickets avec titre, description, actif/local, priorité, statut, responsable texte et coût estimé.

À auditer/compléter : cycle de vie complet, affectation vérifiée, journal des interventions, pièces jointes, coûts réels, clôture et réouverture contrôlées.

### Médias, modération et CampusLink
Présent : application intégrée à la session School Haïti, API dédiée, profils, publications, médias, commentaires, messagerie E2EE, communautés, événements, signalements, modération, notifications internes et tests d'intégration.

Limites explicitement documentées :
- pas de transcodage vidéo serveur ni de contrôle ffprobe;
- pas de notifications push;
- conversations privées 1:1 uniquement;
- changement de clé E2EE d'un appareil pouvant rendre les anciens messages illisibles.

À auditer/compléter : traitement serveur des médias, protection des mineurs, périmètres de modération, recours, notifications, quotas/rate limits, conservation et suppression des médias, reprise d'envoi et tests Android/réseau faible.

## 3. Ordre de traitement

1. N01 — Transport scolaire : capacité, unicité, affectations, transitions, autorisations et concurrence.
2. N02 — Cantine : menus, abonnements, allergènes, présence/service et historique.
3. N03 — Bibliothèque : catalogue, prêts, retours, retards, réservations et pertes.
4. N04 — Maintenance : demandes, affectations, interventions, pièces, coûts et clôture.
5. N05 — Médias : cycle serveur, stockage privé, vérification, quotas, traitement et suppression.
6. N06 — Modération CampusLink : signalements, décisions, sanctions, recours, conflits d'intérêts et audit.
7. N07 — Notifications : préférences, ciblage, déduplication, lecture, livraison et canaux disponibles.

Cet ordre est un ordre de travail proposé pour réduire les risques métier. Les fonctionnalités existantes seront réutilisées après vérification; les limites des fournisseurs et des appareils seront documentées plutôt que masquées.

## 4. Critères de sortie de la Phase 5

- Parcours complet de chaque module avec rôles autorisés et refusés.
- Tests inter-établissements et tests d'accès direct aux ressources.
- Transactions, contraintes d'unicité, double soumission et concurrence testées lorsque pertinentes.
- Interface, API et base cohérentes pour création, modification, archivage, historique et export lorsque le métier le requiert.
- États chargement, vide, erreur, succès intégré et permission refusée.
- Tests sur petit écran Android, upload, fichiers et réseau faible lorsque pertinents.
- Migrations testées sur base vide et existante.
- CI verte sur le SHA exact, sans merge ni déploiement automatique décidé par cette livraison.
