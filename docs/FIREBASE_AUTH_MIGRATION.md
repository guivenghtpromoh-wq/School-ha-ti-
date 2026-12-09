# Migration de l'authentification vers Firebase

## État

Cette branche ajoute le socle serveur Firebase et un outil de précontrôle/import BCRYPT. Elle ne bascule pas encore l'interface de connexion et ne supprime pas l'authentification actuelle.

## Architecture cible

- Firebase Authentication : vérification des identifiants et émission des ID tokens.
- Firebase Admin SDK : vérification serveur des ID tokens et import des comptes.
- PostgreSQL : source de vérité des utilisateurs, établissements, rôles, états de compte et autorisations.
- Sessions SCHOOL HAÏTI : cookies HttpOnly existants, conservés après échange du jeton Firebase.
- MFA TOTP Platform Admin : conservé et exigé avant émission d'une session plateforme.

Ne jamais utiliser les custom claims Firebase comme source d'autorité pour les rôles ou les organisations.

## Secrets et variables

Configurer dans l'environnement privé du serveur, jamais dans Git :

- `FIREBASE_PROJECT_ID=schoolhaiti-75008`
- `FIREBASE_SERVICE_ACCOUNT_JSON` : JSON complet du compte de service, stocké comme secret. Ne pas le coller dans le dépôt, le frontend ou une conversation.
- `FIREBASE_REQUIRE_VERIFIED_EMAIL` : optionnel, à activer seulement après mise en place et test du parcours de vérification d'adresse.

Le serveur peut aussi utiliser l'identité de charge de travail du fournisseur d'hébergement via Application Default Credentials. Dans ce cas, attribuer au compte de service uniquement les rôles IAM nécessaires.

## Précontrôle des comptes

1. Faire une sauvegarde PostgreSQL restaurable.
2. Configurer les variables serveur ci-dessus.
3. Exécuter `npm run auth:firebase:import`.
4. Le mode par défaut est une simulation sans écriture.
5. Examiner les compteurs avant toute importation.

Le script :
- conserve l'identifiant PostgreSQL comme UID Firebase ;
- importe les empreintes BCRYPT existantes sans connaître les mots de passe en clair ;
- importe les comptes inactifs comme comptes désactivés ;
- ignore les adresses en double entre établissements, les adresses d'activation locales, les e-mails invalides et les conflits avec des UID/e-mails déjà présents dans Firebase ;
- n'affiche ni les adresses e-mail ni les empreintes de mots de passe.

Ne pas utiliser `--apply` tant que les doublons et conflits ne sont pas résolus et que la sauvegarde n'a pas été vérifiée.

## Import réel

Après validation du rapport de simulation :

```bash
npm run auth:firebase:import -- --apply
```

Le SDK Firebase accepte l'import des empreintes BCRYPT sans paramètres de hachage supplémentaires. Chaque lot est limité à 1 000 comptes.

## Échange de session

L'endpoint `POST /api/auth/firebase/session` :
- exige un ID token Firebase Bearer ;
- vérifie le token côté serveur et vérifie sa révocation ;
- associe le UID au compte PostgreSQL ;
- contrôle l'adresse e-mail, l'état actif, l'établissement et l'espace demandé ;
- exige le MFA TOTP pour le Platform Admin ;
- émet le cookie de session SCHOOL HAÏTI existant, HttpOnly et suivi en base.

La connexion frontend ne doit pas être basculée avant l'import des comptes, la résolution des doublons et les tests sur un environnement de préproduction.

## Points bloquants avant bascule complète

- Résoudre les e-mails partagés par plusieurs comptes/établissements : Firebase email/password requiert une identité e-mail non ambiguë pour le parcours standard.
- Définir la synchronisation Firebase pour les nouvelles activations, changements d'e-mail et changements de mot de passe.
- Mettre en place et tester les e-mails de vérification et de récupération via Firebase.
- Tester les comptes Super Admin avec TOTP, les comptes scolaires et l'isolation multi-tenant.
- Tester révocation, fermeture de session, réinitialisation, compte désactivé et jeton expiré/révoqué.
- Après validation, seulement alors désactiver l'ancien endpoint mot de passe et le mécanisme de récupération PostgreSQL.

Aucune donnée PostgreSQL n'est supprimée par cette étape. Aucun déploiement n'est effectué.
