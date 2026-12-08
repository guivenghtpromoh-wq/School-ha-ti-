# Contrôle des secrets

Le workflow `.github/workflows/secret-scan.yml` installe la version Gitleaks 8.24.3 et exécute directement le scanner CLI.

- `actions/checkout` utilise `fetch-depth: 0` pour récupérer l'historique complet.
- La commande `gitleaks detect --source . --redact --verbose --exit-code 2 --log-opts=--all` examine les commits accessibles sur toutes les références.
- Le fichier `.gitleaks.toml` ajoute des règles ciblées pour les variables d'environnement de SCHOOL HAÏTI, en plus des règles par défaut.
- Les rapports masquent les valeurs détectées ; ne jamais publier une valeur de secret dans les logs ou les commentaires.
- Le workflow échoue volontairement en présence d'un secret historique non révoqué. Ne pas ajouter une allowlist pour faire passer le contrôle sans preuve de révocation.

Une détection réelle impose la révocation du secret chez le fournisseur et son remplacement dans le coffre de secrets. Le nettoyage de l'historique Git ne remplace jamais la révocation.
