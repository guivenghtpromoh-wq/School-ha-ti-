# CampusLink — GO 3 : phases 5 et 6

Date d'exécution : 15 décembre 2026 (UTC)  
Branche : `feat/campuslink-phases-9-10-dec-2026`  
Commit de code validé : `6e072159ed35f1f8d3429a95d3be6eb47459783a`  
PR : [#68 — CampusLink](https://github.com/guivenghtpromoh-wq/School-ha-ti-/pull/68)

## Périmètre examiné

### Phase 5 — Messagerie et relations

L'audit confirme que le dépôt contenait déjà les routes serveur, la migration des demandes de contact et le raccordement client. Le travail de ce GO a renforcé la preuve automatisée de ces règles plutôt que de créer une seconde implémentation.

- Annuaire limité aux membres actifs du même établissement ; les coordonnées privées ne sont pas exposées.
- Demandes de contact : envoi, réception et acceptation.
- Une conversation directe est refusée avant acceptation.
- Après acceptation, l'ouverture répétée retourne la même conversation directe.
- Un compte d'un autre établissement ne peut pas lire l'historique.
- Les conversations de groupe sont limitées aux membres actifs de l'établissement.
- Seuls les responsables autorisés peuvent ajouter des membres.
- Un membre qui quitte un groupe perd l'accès à son historique.

### Phase 6 — Communautés et événements

Les fonctions de base étaient déjà présentes. Les tests ajoutés vérifient :

- Demande d'adhésion à une communauté privée et approbation par un responsable.
- Création d'un événement avec dates et fuseau horaire valides.
- RSVP d'un membre.
- Refus de modification par un membre non organisateur.
- Modification et annulation par le responsable.
- Un événement annulé disparaît de la liste des événements actifs.

Les tests existants de `campuslink_groups_polls.test.ts` couvrent également l'accès aux fichiers privés, le refus d'accès aux non-membres et la révocation de l'accès après départ, ainsi que les sondages.

## Fichier ajouté

- `tests/integration/campuslink_communication_communities.test.ts` — nouveaux tests d'intégration sur les demandes de contact, conversations directes et de groupe, appartenance, permissions d'événements et RSVP.

Aucune migration de base de données n'a été ajoutée pendant ce GO. Les migrations et routes existantes ont été auditées et conservées.

## Vérifications automatisées

Sur le commit de code `6e072159ed35f1f8d3429a95d3be6eb47459783a` :

- TypeScript : réussi.
- Tests : **30 fichiers réussis, 254 tests réussis**.
- Build frontend : réussi.
- Build Docker de production : réussi.
- Scan historique des secrets : réussi.
- CI push : [run 49704817383](https://github.com/guivenghtpromoh-wq/School-ha-ti-/actions/runs/49704817383).
- CI PR : [run 49704825256](https://github.com/guivenghtpromoh-wq/School-ha-ti-/actions/runs/49704825256).
- Scan de secrets PR : [run 49704825078](https://github.com/guivenghtpromoh-wq/School-ha-ti-/actions/runs/49704825078).

Les trois workflows ci-dessus sont terminés avec succès.

## Limites et éléments non certifiés

- Les appels audio/vidéo et la signalisation WebRTC n'ont pas été validés sur deux appareils réels.
- Aucune certification de chiffrement de bout en bout n'est revendiquée ; le mécanisme existant n'a pas fait l'objet d'un audit cryptographique indépendant.
- Les règles produit de visibilité inter-établissements pour les communautés publiques restent à confirmer.
- Les projets et tâches collaboratifs avancés ne sont pas déclarés livrés : leur périmètre fonctionnel reste à arbitrer.
- Les notifications temps réel et la livraison multi-appareils restent à vérifier dans un environnement réel.
- Aucun test visuel complet sur appareil Android physique ni audit WCAG 2.2 AA automatisé n'est revendiqué.

## État de livraison

Les phases 5 et 6 sont validées au niveau des parcours automatisés couverts par les tests décrits. Les limites ci-dessus restent ouvertes. Aucun merge et aucun déploiement n'ont été effectués. La PR #68 reste ouverte en brouillon.
