# Incident — identifiants exposés dans l'historique Git

**Gravité : critique.** Un ancien commit du dépôt contenait un fichier `.env.example` avec des valeurs qui correspondent à des identifiants réels de services. Elles doivent être considérées comme compromises, même si le fichier courant a été nettoyé.

Aucune valeur secrète n'est reproduite ici.

## Services concernés et actions requises

| Service / variable | Action obligatoire |
|---|---|
| Neon / `DATABASE_URL` | Révoquer l'ancien mot de passe PostgreSQL, générer un nouveau mot de passe/connection string, mettre à jour le coffre de secrets, redéployer et vérifier les connexions. |
| Upstash / `UPSTASH_REDIS_REST_TOKEN` | Révoquer/régénérer le REST token, mettre à jour l'environnement de production et vérifier Redis. |
| Supabase Storage S3 / `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Révoquer l'ancienne paire de clés, créer une nouvelle paire et vérifier upload/téléchargement sur le bucket privé. |
| Fournisseur TURN / `TURN_USERNAME`, `TURN_CREDENTIAL` | Régénérer les identifiants, mettre à jour l'environnement et tester un appel entre deux comptes. |
| Sessions / `SESSION_SECRET` | Générer un secret aléatoire d'au moins 32 caractères, le remplacer dans l'hébergeur et forcer la reconnexion des utilisateurs. |
| Chiffrement MFA / `BOOTSTRAP_ENCRYPTION_KEY` | Ne pas remplacer directement : les secrets MFA existants sont chiffrés avec cette clé. Utiliser l'outil de rechiffrement ci-dessous après sauvegarde vérifiée. |

Les URL publiques, noms de bucket et adresses email ne sont pas des secrets d'authentification, mais doivent être examinés pour limiter l'exposition de données personnelles.

## Rotation de la clé MFA

Le dépôt fournit `npm run security:rotate-bootstrap-key`.

1. Faire une sauvegarde PostgreSQL vérifiée.
2. Dans un environnement d'administration protégé, fournir l'ancienne clé dans `BOOTSTRAP_ENCRYPTION_KEY` et la nouvelle clé aléatoire dans `BOOTSTRAP_ENCRYPTION_KEY_NEXT`.
3. Définir `CONFIRM_BOOTSTRAP_KEY_ROTATION=YES`.
4. Exécuter le script une seule fois contre la base cible.
5. Vérifier les comptes MFA et le déchiffrement avec la nouvelle clé.
6. Remplacer `BOOTSTRAP_ENCRYPTION_KEY` par la nouvelle valeur dans le coffre de l'hébergeur, retirer `BOOTSTRAP_ENCRYPTION_KEY_NEXT`, redéployer et vérifier l'authentification MFA.

Le script utilise une transaction et annule toute la rotation si une valeur non chiffrée ou invalide est rencontrée. Ne jamais exécuter sans sauvegarde et sans fenêtre de maintenance contrôlée.

## Historique Git

Le fichier courant `.env.example` est assaini, mais les anciens commits restent consultables. Après révocation et remplacement de toutes les valeurs :
- planifier une réécriture de l'historique avec `git filter-repo` pour retirer les anciennes valeurs ;
- coordonner la réécriture avec tous les collaborateurs et toutes les branches ;
- effectuer un force-push contrôlé de toutes les branches/tags concernés ;
- demander aux collaborateurs de recloner le dépôt ;
- relancer le scan complet de l'historique.

Ne pas réécrire l'historique avant d'avoir révoqué les identifiants. Un force-push change les SHA et peut casser les branches, forks et Pull Requests existants.

## Statut

**Non résolu tant que la rotation fournisseur n'est pas confirmée.** L'accès aux consoles Neon, Upstash, Supabase, TURN et à l'hébergeur de production n'est pas disponible dans cette session. Le code et la procédure de rotation sont préparés ; aucune clé n'a été révoquée depuis ChatGPT.
