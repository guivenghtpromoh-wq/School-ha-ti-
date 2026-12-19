# Phase 2 — Système académique

## Objectif

Rendre le carnet de notes, les évaluations, les bulletins et les présences cohérents entre les interfaces, les API et PostgreSQL, avec un contrôle d'accès par établissement et par rôle.

## Modèle de données existant réutilisé

- `academic_years` et `terms` : années et périodes scolaires réelles.
- `classes`, `subjects`, `teacher_assignments` : structure pédagogique et affectations.
- `assessments` : évaluation, classe, matière, enseignant responsable, période, note maximale, coefficient et état.
- `grades` et `grade_history` : résultats individuels et historique des changements de note.
- `attendance_sessions` et `attendance_records` : feuilles d'appel et statuts par élève.
- `report_cards` : moyennes pondérées, absences, rang, effectif, mention et publication.

Aucune donnée scolaire fictive n'est ajoutée.

## Contrat des évaluations et des notes

1. Une évaluation est créée pour une classe, une matière et une période scolaire existantes.
2. Un professeur ne peut créer/soumettre que les évaluations pour lesquelles il est affecté.
3. La direction choisit un enseignant réellement affecté à la classe et à la matière via la liste des affectations disponibles.
4. Les notes sont enregistrées via `POST /assessments/:id/grades` avec `gradesList` ; chaque élève ne peut apparaître qu'une fois par soumission.
5. La soumission est refusée tant qu'un élève de la classe n'a pas de note pour cette évaluation ; une note nulle ou une justification doit être saisie explicitement.
6. Les notes sont modifiables avant publication. Après approbation/publication, l'API refuse les modifications ordinaires.
7. Les changements de score sont inscrits dans `grade_history` ; les commentaires peuvent aussi être corrigés avant publication.
8. Le parcours de statut est `DRAFT → SUBMITTED → APPROVED → PUBLISHED → LOCKED`, avec contrôle du rôle et mise à jour conditionnelle pour éviter les transitions concurrentes.

## Bulletins

- La génération utilise `POST /report-cards/generate` avec `classId` et `termId`.
- Une période sans évaluation ne produit pas de bulletin.
- Toutes les évaluations de la classe et de la période doivent être `PUBLISHED` ou `LOCKED` avant le calcul officiel.
- Les moyennes sont pondérées à partir de la note maximale et du coefficient de chaque évaluation.
- Les bulletins sont recalculés dans une transaction et mis à jour sans créer un doublon par élève/période.
- Le contrôle financier existant pour la remise des bulletins reste côté serveur.
- Les élèves et parents ne reçoivent que les bulletins autorisés par leur lien réel avec l'élève.

## Présences

- Le contrat API utilise `PRESENT`, `ABSENT`, `RETARD` et `EXCUSE`.
- La même classe, date et matière correspondent à une seule feuille d'appel.
- Enregistrer à nouveau une feuille met à jour la feuille existante au lieu de créer une nouvelle séance.
- Les identifiants d'élèves sont vérifiés en lot et doivent appartenir à la classe et à l'établissement de l'utilisateur.
- Les élèves et parents consultent uniquement les enregistrements associés à leur compte.

## Endpoints académiques utilisés

- `GET /terms` : périodes réelles, année scolaire courante prioritaire dans les sélecteurs.
- `GET /classes` : classes limitées aux affectations du professeur ou aux enfants liés au compte.
- `GET /assessments`, `POST /assessments`.
- `PATCH /assessments/:id/status`.
- `GET /assessments/:id/grades`, `POST /assessments/:id/grades`.
- `GET /grades/my-results` : résultats publiés de l'élève ou des enfants liés au parent.
- `GET /report-cards` et `POST /report-cards/generate`.
- `GET /attendance/records` pour la direction et les professeurs.
- `GET /attendance/my-records` pour l'élève, le parent et les rôles scolaires autorisés.
- `POST /attendance` pour enregistrer ou mettre à jour une feuille d'appel.
- `GET /academic/eligible-teachers` pour les enseignants affectés à la combinaison classe/matière choisie par la direction.

## Intégrité et concurrence

La migration `0039_academic_integrity_constraints.sql` ajoute des index uniques pour :
- une note par élève et évaluation ;
- un statut de présence par élève et séance ;
- une séance d'appel par établissement/classe/date/matière ;
- un bulletin par établissement/élève/période.

La migration échoue volontairement si des doublons historiques existent. Elle ne supprime aucun résultat ni aucune présence automatiquement. Les écritures concurrentes sont sérialisées par verrouillage transactionnel et les index uniques restent la dernière protection.

## Limites de validation à lever avant fermeture de Phase 2

- La CI vérifie les types, tests, migrations et builds sur la branche de travail.
- La migration 0039 doit encore être appliquée et contrôlée sur une base PostgreSQL réelle isolée avant toute mise en production.
- Les parcours multi-rôles doivent être vérifiés avec des comptes et des affectations réels de l'établissement.
- Aucun merge, déploiement ou écriture sur une base de production n'est autorisé par ce lot.
