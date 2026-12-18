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