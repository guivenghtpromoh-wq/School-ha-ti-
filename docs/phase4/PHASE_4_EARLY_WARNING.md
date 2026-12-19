# Phase 4 — Alerte précoce scolaire

## Périmètre de ce premier sous-lot

Ce sous-lot met en place le socle serveur du signalement précoce prévu par N01 du cahier directeur v2.

- Absences enregistrées (ABSENT).
- Retards enregistrés (RETARD).
- Baisse des résultats, calculée uniquement à partir des évaluations publiées ou verrouillées et comparée sur deux fenêtres de durée identique.
- Devoirs publiés non remis après leur échéance.

Les signaux sont explicables : chaque résultat indique l'indicateur, la valeur observée, le seuil configuré, la fenêtre d'observation et le motif.

## Configuration et absence de politique inventée

Aucune règle n'est activée par défaut. La direction doit configurer explicitement, pour chaque indicateur, un seuil, une fenêtre de 1 à 365 jours et l'état d'activation. Une école sans règle activée reçoit une réponse indiquant que le module n'est pas configuré ; elle ne reçoit pas de fausses alertes.

Le système n'attribue aucun score global, ne classe pas les élèves par gravité et ne prend aucune décision automatique. Une alerte est un signal destiné à déclencher une revue humaine, jamais une sanction.

## API

- GET /students/risk-rules — règles de l'établissement.
- PUT /students/risk-rules/:indicator — création ou mise à jour d'une règle.
- GET /students/at-risk — indicateurs déclenchés pour les élèves de l'établissement.

Les routes sont réservées à la direction et protégées par les permissions opérationnelles existantes. Les requêtes et retours sont limités à l'établissement courant. Les consultations et modifications de règles sont journalisées.

## Sécurité et données

- Pas de données de démonstration ou d'élèves fictifs.
- Les notes non publiées ne sont jamais utilisées.
- Les devoirs non publiés ne sont jamais utilisés.
- Les absences excusées ne sont pas comptées comme absences non justifiées.
- Aucun changement de statut de l'élève n'est effectué.
- Les règles sont uniques par établissement et indicateur.
- Les contraintes PostgreSQL valident les indicateurs, les seuils positifs et les fenêtres de 1 à 365 jours.

## Limites restantes avant clôture du module N01

- Ajouter l'interface de configuration et le tableau de bord de revue humaine.
- Ajouter le workflow d'accompagnement individuel N02 (plans, objectifs, actions, responsables, révisions et historique).
- Tester les routes avec des scénarios multi-écoles et les permissions autorisées/refusées.
- Exécuter la recette Android et vérifier l'affichage sur petit écran.

Les seuils restent des paramètres propres à chaque établissement. Aucun seuil de présence, de note ou de devoir n'est imposé par le code.

## N02 — Plan d’accompagnement individuel

Le sous-lot N02 ajoute des plans confidentiels par élève, avec responsable, objectifs pédagogiques, actions attribuées et révisions humaines.

- Tables : `student_support_plans`, `student_support_goals`, `student_support_actions`, `student_support_reviews`.
- Un plan est créé en brouillon, peut être activé puis clôturé. Un plan clôturé n'est pas réactivable ; un nouvel accompagnement se fait dans un nouveau plan.
- Les objectifs décrivent le résultat attendu et des critères de réussite ; aucun barème pédagogique n'est imposé.
- Les actions sont attribuées à un compte utilisateur actif de la même école.
- Les suivis conservent l'auteur, la date, le résumé de progression et les prochaines étapes.
- Routes réservées à la direction, avec permissions de lecture/gestion, vérification de l'élève, du responsable et du lien plan-objectif dans le tenant courant.
- Les réponses contenant des notes privées utilisent `Cache-Control: private, no-store`.
- Les créations, modifications et consultations sont auditées.

Le tableau de bord N01 permet de créer et consulter les plans associés aux élèves signalés. Aucun plan n'est créé automatiquement à partir d'une alerte. Le personnel n'accède pas directement à ces notes privées via une route générique ; l'accès doit passer par un workflow d'autorisation explicitement conçu et testé.

### Limites de N02

Le premier parcours de direction est en place. Il reste à étendre les tests négatifs de rôles et de séparation entre établissements, tester la concurrence des modifications, puis réaliser la recette Android. Les invitations de parents, les messages et les notifications ne sont pas inclus dans ce sous-lot.
