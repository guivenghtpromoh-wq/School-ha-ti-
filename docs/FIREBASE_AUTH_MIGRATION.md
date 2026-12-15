# Authentification Firebase — SCHOOL HAÏTI

## Décision de migration

Cette branche ne migre pas automatiquement les comptes existants. L'état réel des profils Firebase et PostgreSQL doit être vérifié et un plan de liaison/backfill validé avant d'activer Firebase Auth en production.

La nouvelle authentification utilise Firebase Authentication pour les identifiants, les e-mails de vérification et la récupération de mot de passe. PostgreSQL reste la source de vérité des profils, des rôles, des établissements, des relations métier, des permissions et des sessions SCHOOL HAÏTI.

## Flux prévus

### Premier compte Platform Admin

1. Le lien de bootstrap à usage unique est vérifié côté serveur.
2. Le formulaire crée une identité Firebase avec l'adresse autorisée et le mot de passe choisi.
3. Firebase envoie un e-mail de vérification.
4. Le serveur vérifie le jeton Firebase et l'adresse, puis crée le profil PostgreSQL et l'identité Platform Admin dans une transaction.
5. Le MFA TOTP et les codes de récupération restent obligatoires.
6. Le bootstrap est scellé définitivement après succès.

L'adresse du premier administrateur reste strictement contrôlée par `PLATFORM_ADMIN_EMAIL` côté serveur. Ne jamais autoriser une inscription publique à obtenir le rôle Platform Admin.

### Personnel, élèves et parents

1. La Direction crée le profil et l'invitation dans l'établissement.
2. L'utilisateur ouvre le lien et saisit son code à usage unique, son adresse e-mail et son mot de passe.
3. Firebase crée l'identité et envoie le lien de vérification.
4. Le serveur vérifie le jeton Firebase, consomme le code sous verrou transactionnel, rattache le Firebase UID au profil et crée la session sécurisée.
5. Les rôles, l'établissement et les autorisations proviennent exclusivement de PostgreSQL.

Aucune inscription publique ne peut choisir librement son rôle ou son établissement.

## Paramètres d'environnement

Configurer côté serveur comme secrets privés :
- `FIREBASE_PROJECT_ID=schoolhaiti-75008`
- `FIREBASE_SERVICE_ACCOUNT_JSON` : JSON du compte de service Firebase Admin. Ne jamais l'ajouter au dépôt ni au frontend.
- `FIREBASE_AUTH_ONLY=true`
- `FIREBASE_REQUIRE_VERIFIED_EMAIL=true`
- `PLATFORM_ADMIN_EMAIL` : adresse unique autorisée pour le bootstrap.
- `SESSION_SECRET` : secret aléatoire d'au moins 32 caractères.

Configurer côté build frontend :
- `VITE_FIREBASE_API_KEY` : clé web publique Firebase du projet. Ce n'est pas un compte de service. Restreindre son usage dans Google Cloud/Firebase selon les API nécessaires.

Dans Firebase Console :
- Activer le fournisseur **Adresse e-mail/Mot de passe**.
- Configurer les modèles d'e-mails de vérification et de réinitialisation.
- Ajouter les domaines réels de préproduction/production aux domaines autorisés.
- Vérifier les quotas et les protections anti-abus disponibles pour le projet.

## Contrôles techniques ajoutés

- Vérification serveur des ID tokens Firebase via Firebase Admin, avec contrôle de révocation.
- Association unique `users.firebase_uid` vers le profil PostgreSQL.
- Vérification de correspondance UID/e-mail et contrôle du compte actif.
- Contrôle serveur du rôle, de l'organisation, du statut de l'établissement et de l'espace demandé.
- MFA TOTP conservé pour le Platform Admin.
- Jetons de session SCHOOL HAÏTI conservés dans un cookie HttpOnly.
- Limitation des tentatives sur l'échange de session.
- Récupération de mot de passe par les liens d'action Firebase ; après confirmation, le serveur synchronise le hash bcrypt utilisé par la réauthentification transitoire, révoque les refresh tokens Firebase et supprime toutes les sessions serveur SCHOOL HAÏTI de l'utilisateur.
- Migration additive `0018_firebase_uid.sql`; elle ajoute une colonne nullable et un index unique, sans supprimer les profils ni les relations.

## À terminer et vérifier avant production

- Ajouter le changement de mot de passe depuis les paramètres du compte, avec réauthentification Firebase, mise à jour Firebase et révocation de toutes les sessions.
- Vérifier les parcours de vérification e-mail sur appareils mobiles et les liens de retour vers l'application.
- Compléter les tests d'intégration du cycle d'activation et du premier bootstrap, du compte suspendu, du mauvais établissement et des liens d'e-mail sur appareils mobiles. Les tests couvrent déjà l'échange de session Firebase, l'e-mail non vérifié, l'UID non associé, la MFA Platform Admin et la révocation des sessions après réinitialisation.
- Vérifier que les fournisseurs de connexion non utilisés sont désactivés dans Firebase.
- Vérifier les variables d'environnement sur l'hébergement, sans exposer le JSON de service.
- Exécuter la suite CI complète et tester sur un environnement de préproduction.

Aucun compte n'a été créé par ces changements. Aucune migration de comptes n'a été exécutée. Aucun déploiement n'a été effectué.
