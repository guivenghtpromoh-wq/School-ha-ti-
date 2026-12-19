# N03 — Référentiel de compétences

## Objectif
Évaluer les acquis par compétence, domaine et période scolaire, sans réduire le suivi pédagogique à une moyenne générale.

## Modèle fonctionnel
- Un référentiel appartient à un établissement et peut être associé à une année scolaire et à une matière.
- Un référentiel contient des domaines ordonnés.
- Chaque domaine contient des compétences identifiées par un code et un intitulé; une compétence peut être liée à un cours existant.
- Chaque référentiel définit ses propres niveaux de maîtrise, avec code et rang ordonné. Aucun niveau n'est imposé ni prérempli.
- Une évaluation conserve l'élève, la compétence, le niveau atteint, la période, l'évaluateur, la date et une observation.
- Une preuve peut documenter une observation, un cours, une évaluation ou un document. Cette première version conserve les métadonnées de preuve; le stockage des fichiers reste soumis au système documentaire existant.

## Accès et confidentialité
- La Direction crée et configure les référentiels, domaines, compétences et niveaux.
- Les enseignants voient uniquement les référentiels actifs correspondant à une matière qui leur est attribuée.
- Un enseignant ne peut évaluer que les élèves des classes pour lesquelles il possède une affectation sur la matière du référentiel.
- Les requêtes sont limitées à l'organisation issue de la session authentifiée. Les identifiants d'organisation fournis par le client ne sont jamais utilisés comme autorité.
- Les réponses de suivi sont privées et non mises en cache.
- Les historiques d'évaluation sont conservés; une nouvelle évaluation ne remplace pas l'ancienne.

## API ajoutée
- GET /api/competency-frameworks
- POST /api/competency-frameworks
- GET /api/competency-frameworks/:frameworkId
- PATCH /api/competency-frameworks/:frameworkId/status
- POST /api/competency-frameworks/:frameworkId/domains
- POST /api/competency-frameworks/:frameworkId/mastery-levels
- POST /api/competency-domains/:domainId/competencies
- POST /api/competency-evaluations
- POST /api/competency-evaluations/:evaluationId/evidence

## Limites de cette livraison
- Les exports PDF/Excel et les bulletins de compétences formels ne sont pas inclus.
- Les preuves sont des références descriptives; l'ajout de fichiers doit passer par le service de stockage et ses contrôles de droits.
- Les évaluations par compétences restent distinctes des notes chiffrées; aucune conversion automatique en note n'est effectuée.
- La migration SQL doit être testée sur une base de test puis comparée au schéma réel de chaque environnement avant toute adoption en production.