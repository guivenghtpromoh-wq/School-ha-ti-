# Configuration Resend — SCHOOL HAÏTI

La récupération du mot de passe utilise l'API HTTP de Resend depuis le serveur Node.js. Aucune clé API ne doit être ajoutée au dépôt, au frontend, aux commits ou aux journaux.

## Variables serveur requises

Configurer ces variables dans l'environnement d'exécution du serveur :

- `RESEND_API_KEY` : clé API Resend secrète.
- `RESEND_FROM_EMAIL` : expéditeur vérifié chez Resend, par exemple `SCHOOL HAÏTI <comptes@votre-domaine.ht>`.
- `APP_BASE_URL` : URL publique HTTPS de l'application, sans chemin, par exemple `https://votre-domaine.ht`.

Ne pas mettre de valeurs réelles dans ce fichier ou dans GitHub. Les variables doivent être configurées dans le gestionnaire de secrets de l'hébergeur.

## Fonctionnement

1. Le serveur crée un jeton aléatoire à usage unique et n'enregistre que son empreinte SHA-256.
2. Resend envoie un lien contenant le jeton au compte correspondant.
3. Le lien ouvre l'écran de réinitialisation de SCHOOL HAÏTI.
4. Le serveur vérifie le jeton, sa date d'expiration et son utilisation unique avant de changer le mot de passe et de révoquer les sessions existantes.

Le jeton expire après une heure. Le serveur conserve une réponse générique pour éviter de révéler si une adresse email est enregistrée.

## Vérification avant activation

- Vérifier le domaine d'envoi dans Resend.
- Configurer les trois variables dans l'environnement serveur.
- Vérifier que le domaine de `APP_BASE_URL` correspond au domaine réel de l'application.
- Effectuer une demande de réinitialisation avec un compte de test contrôlé et confirmer la réception du message.
- Tester le lien, l'expiration et le rejet d'une seconde utilisation.

La configuration du fournisseur et le test d'envoi réel restent nécessaires : un commit GitHub ne configure pas les secrets de l'hébergeur.
