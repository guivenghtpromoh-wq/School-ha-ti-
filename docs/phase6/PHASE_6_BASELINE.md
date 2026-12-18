# Phase 6 — Profils, paramètres, confidentialité et sécurité

Branche de travail : feat/school-haiti-phase6-profils-confidentialite-securite
Branche de base : feat/school-haiti-n10-refonte-visuelle
Commit de base : 44760f63c999618c0f7686d86f5485e23b2dddd3

## 1. Règles de livraison

- Réutiliser exclusivement l'identité, la session et les permissions School Haïti existantes.
- Ne créer aucun système de comptes parallèle.
- Les opérations personnelles doivent être strictement limitées à l'utilisateur authentifié.
- Ne jamais exposer les secrets, jetons, hashes ou données de sécurité dans les réponses API ou les journaux.
- Préserver les rôles scolaires et l'identité Platform Super Admin, sans confondre leurs périmètres.
- Conserver les données réelles; aucune donnée fictive dans les parcours de production.
- Les changements de sécurité doivent être validés côté serveur, journalisés et couverts par des tests positifs et négatifs.
- Pas de merge ni de déploiement sans autorisation explicite.

## 2. État constaté sur le commit de base

### Profil
- L'API dispose de GET /auth/profile et de PATCH/PUT /auth/profile.
- Les lectures et écritures sont limitées à req.user.id.
- La mise à jour synchronise certains champs avec les dossiers élèves et personnel.
- La migration 0020 ajoute date de naissance, genre, adresse, ville, pays et contact d'urgence.
- L'écran ProfileSettings lit et modifie déjà le profil, mais ne présente pas tous les champs disponibles (ville, pays, contact d'urgence).
- L'adresse e-mail et l'identifiant institutionnel sont en lecture seule côté interface.

### Sécurité
- Un écran AccountSecuritySettings permet le changement du mot de passe et l'API révoque les sessions actives après cette opération.
- Le système de sessions conserve l'agent utilisateur, l'adresse IP, la date de création, l'expiration et le statut de révocation.
- Le MFA et les codes de récupération sont présents pour l'identité Platform Admin.
- Aucun parcours MFA équivalent pour les comptes scolaires n'a été établi pendant cet audit initial.
- Aucun écran self-service de consultation/révocation individuelle des sessions n'a été identifié.

### Paramètres et confidentialité
- Le thème clair/sombre est stocké localement dans le navigateur.
- La langue est gérée par le contexte de langue existant.
- Aucun stockage serveur de préférences de compte ni API de confidentialité n'a été identifié dans l'audit initial.
- Aucun contrôle self-service de visibilité/partage des informations du profil n'a été identifié.

## 3. Axes de réalisation

1. Compléter le profil personnel avec tous les champs déjà pris en charge par le serveur, sans exposer les identifiants immuables.
2. Organiser les paramètres de compte et synchroniser les préférences uniquement lorsque le modèle serveur existant le permet de façon sûre.
3. Définir des réglages de confidentialité explicites, avec validation serveur et valeurs par défaut prudentes.
4. Ajouter une gestion sécurisée des sessions propres à l'utilisateur, incluant révocation et protection de la session courante.
5. Auditer le parcours de changement de mot de passe, la réauthentification et les possibilités MFA sans affaiblir Firebase Auth.
6. Préserver les protections multi-établissements, les permissions et les journaux d'audit.

## 4. Points à résoudre avant extension

- Vérifier précisément le contrat Firebase Auth et les routes de changement de mot de passe avant toute évolution.
- Déterminer si le MFA des comptes scolaires est réellement pris en charge côté serveur; ne pas afficher un contrôle qui ne fonctionne pas.
- Concevoir les préférences et règles de confidentialité à partir des données et besoins réels, sans prétendre qu'une préférence locale protège une donnée côté serveur.
- Vérifier les opérations de session contre l'accès inter-utilisateur et les attaques IDOR.

## 5. Critères de sortie

- Tous les rôles scolaires autorisés peuvent gérer uniquement leurs propres données de profil et paramètres.
- Les identifiants, rôles et rattachements institutionnels ne peuvent pas être modifiés par le self-service.
- Les sessions ne peuvent être consultées ou révoquées que par leur propriétaire.
- Les changements sensibles exigent une réauthentification adaptée.
- Les règles de confidentialité sont appliquées côté serveur et testées.
- États chargement, vide, erreur, succès et refus d'accès sont traités.
- Tests, typecheck, build, migrations et audits de sécurité réussissent sur le SHA exact.
- Aucun merge ni déploiement automatique.
