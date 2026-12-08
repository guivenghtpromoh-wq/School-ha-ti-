# Contrôle des secrets

Le workflow `.github/workflows/secret-scan.yml` utilise Gitleaks sur les événements push, pull request et selon un calendrier hebdomadaire.

- `fetch-depth: 0` récupère l'historique complet.
- `GITLEAKS_LOG_OPTS: --all` demande à Gitleaks d'examiner toutes les références/commits accessibles plutôt que le seul commit courant.
- `contents: read` et `pull-requests: read` donnent au scanner uniquement les lectures nécessaires.
- Les rapports sont masqués par Gitleaks ; ne jamais publier une valeur de secret dans les logs ou les commentaires.

Une exécution en échec pour une raison de permission GitHub n'est pas une détection de secret. Toute détection réelle doit être triée, puis le secret révoqué chez le fournisseur avant toute tentative de nettoyage de l'historique.
