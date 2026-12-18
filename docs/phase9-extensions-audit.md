# Phase 9 — Lot 9 : Extensions

## Branche et règles de travail

- Branche dédiée : `feat/school-haiti-phase9-extensions`.
- Base : branche `feat/school-haiti-phase8-mobile-accessibility`.
- Aucun merge, aucune pull request et aucun déploiement sans autorisation explicite.
- Chaque extension doit être intégrée aux espaces et aux permissions existants, sans données fictives en production.
- Les données sont toujours limitées à l'établissement issu de la session serveur; un identifiant d'organisation fourni par le client n'est jamais une autorité.
- Chaque mutation sensible doit être auditée et les états/erreurs doivent être explicites.

## Périmètre du Lot 9

1. **Analytique** : indicateurs scolaires et opérationnels fiables, filtres par période/classe/matière, agrégations côté serveur, droits par rôle, export contrôlé et protection contre les fuites inter-établissements.
2. **Alertes précoces** : règles configurables et désactivées par défaut, signaux explicables (absences, retards, baisse des résultats, devoirs manqués), déduplication, suivi/prise en charge et historique. Les alertes ne constituent pas un diagnostic et ne doivent pas être exposées publiquement.
3. **Compétences** : compléter et fiabiliser le référentiel existant, les évaluations, preuves, consultation par rôle et suivi longitudinal. Ne pas dupliquer le module déjà présent.
4. **Rendez-vous** : demandes et réservations entre familles/élèves et personnel autorisé, disponibilité, fuseaux/horaires explicites, prévention des doubles réservations, annulation et historique.
5. **Certificats** : génération de documents officiels à partir de données vérifiées, numérotation par établissement, statut/émission/révocation, vérification d'authenticité sans exposer de données personnelles, journal d'audit.
6. **Achats** : demandes d'achat, lignes, fournisseurs, approbations, réception et rapprochement avec inventaire/finance; séparation des rôles et prévention des validations par leur propre demandeur.

## Audit initial — éléments déjà présents

- Référentiel de compétences : migration `0047_competency_frameworks.sql`, API et interface `CompetencyFrameworkManager`, documentation `docs/phase4/PHASE_4_COMPETENCY_FRAMEWORK.md`. Cette brique doit être auditée et étendue, pas recréée.
- Alertes précoces : migration `0045_early_warning_rules.sql` crée `student_risk_rules` pour absences, retards, baisse des notes et devoirs manqués. Les règles sont désactivées par défaut. Il faut vérifier moteur de calcul, endpoints, suivi et permissions avant d'affirmer que le module est opérationnel.
- Inventaire et transactions : présents dans le schéma et les routes opérationnelles. Ils ne remplacent pas un cycle d'achat avec demandes, fournisseurs, approbations et réception.
- Documents et séquences : infrastructure documentaire et séquences existantes; elles ne prouvent pas l'existence d'un registre de certificats avec révocation et vérification.
- Analytique et rendez-vous : aucune implémentation dédiée n'a été confirmée par l'audit initial.

## Séquence d'exécution

A. Cartographier les tables, migrations, routes, interfaces et permissions déjà présentes pour les six axes.
B. Corriger les lacunes des briques existantes (compétences et alertes) avant d'ajouter de nouveaux modules.
C. Implémenter les extensions manquantes avec migrations réversibles/compatibles, validations, isolation multi-tenant, journalisation et tests.
D. Intégrer les interfaces dans les espaces existants, en français et créole haïtien.
E. Exécuter TypeScript, tests ciblés, tests d'intégration, migrations PostgreSQL, audits de sécurité et build.
F. Corriger les échecs et répéter les validations sur le commit final.

## Critères de sortie

- Les six axes sont réellement utilisables, pas seulement des écrans ou des endpoints factices.
- Permissions, isolation par établissement, validations, audit et états d'erreur sont testés.
- Aucun jeu de données fictives ou identifiant sensible codé en dur.
- Les migrations passent sur une base PostgreSQL isolée.
- CI complète et scan de secrets réussis sur le SHA final.
- Les limites restantes sont documentées; aucun déploiement ou merge implicite.
