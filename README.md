# SCHOOL HAÏT — Système Intégré de Gestion Scolaire Multi-Établissement

Plateforme numérique scolaire complète et sécurisée pour établissements d'enseignement en Haïti.
Gère l'intégralité du cycle de vie éducatif, administratif et financier : gestion académique, administrative, comptabilité caisse espèces (HTG/USD), réseau social interne sécurisé, messagerie chiffrée de bout en bout (E2EE) et cours en ligne.

---

## 1. Architecture Globale

L'application repose sur une séparation stricte entre deux périmètres d'autorité :

```
                        ┌─────────────────────────────────────┐
                        │           PLATFORM ADMIN            │
                        │    scope: PLATFORM (org: null)      │
                        │  Authentification: platform_identities│
                        │   Permissions: platform_permissions │
                        └──────────────────┬──────────────────┘
                                           │
                         Supervision globale & Validation
                                           │
                        ┌──────────────────┴──────────────────┐
                        │      ÉTABLISSEMENTS SCOLAIRES       │
                        │            organizations            │
                        └──────────────────┬──────────────────┘
                                           │
                        ┌──────────────────┴──────────────────┐
                        │           ÉCOLE LOCALE              │
                        │       scope: SCHOOL (org: id)       │
                        │  DIRECTION / PERSONNEL / PROFESSEUR │
                        │           ÉLÈVES / PARENTS          │
                        └─────────────────────────────────────┘
```

- **Backend** : Node.js (>=22) avec Express, sessions serveur sécurisées avec hachage HMAC-SHA256, cookies SameSite/HttpOnly, et protection CSRF à double jeton.
- **Base de Données** : PostgreSQL avec Drizzle ORM et migrations SQL versionnées et déterministes. En environnement de développement/test local, support PGlite embarqué sans dépendances externes.
- **Frontend** : React 19 SPA avec Vite, React Router v7, Tailwind CSS, composants modulaires et typage TypeScript strict.
- **Messagerie E2EE** : Chiffrement client-side basé sur l'API Web Crypto (ECDH P-256 + AES-GCM 256 bits). Le serveur stocke uniquement les clés publiques et les ciphertexts sans jamais posséder les clés privées.
- **WebRTC & Signaling** : Courtier de signalisation découplé avec support multi-instance pour appels audio/vidéo et notifications temps réel.

---

## 2. Variables d'Environnement

Configurez un fichier `.env` à la racine du projet (voir `.env.example`) :

| Variable | Description | Requis en Production |
|---|---|---|
| `NODE_ENV` | Environnement (`production`, `development`, `test`) | **Oui** |
| `PORT` | Port d’écoute du serveur HTTP (défaut : 3000) | Optionnel |
| `DATABASE_URL` | URL de connexion PostgreSQL (`postgres://...` ou `postgresql://...`) | **Oui** |
| `SESSION_SECRET` | Clé secrète de signature des sessions (minimum 32 caractères aléatoires) | **Oui** |
| `BOOTSTRAP_ENCRYPTION_KEY` | Clé secrète AES-256-GCM pour le chiffrement des secrets MFA (minimum 32 caractères) | **Oui** |
| `PLATFORM_ADMIN_EMAIL` | Adresse email unique autorisée pour le bootstrap Platform Admin | **Oui** |
| `APP_URL` | URL publique canonique de l’application | **Oui** |
| `ALLOWED_WS_ORIGINS` | Origines autorisées pour les connexions WebSocket (ex: `https://app.schoolhait.ht,https://admin.schoolhait.ht`) | **Oui** |
| `UPSTASH_REDIS_REST_URL` | URL de l’instance Upstash Redis REST pour le pub/sub cluster, présence et verrous distribués | **Oui** |
| `UPSTASH_REDIS_REST_TOKEN` | Token d’authentification Upstash Redis REST | **Oui** |
| `S3_ENDPOINT` | Point de terminaison S3/R2 pour le stockage sécurisé des documents scolaires | Requis si S3 |
| `S3_BUCKET` | Nom du compartiment S3/R2 | Requis si S3 |
| `S3_ACCESS_KEY_ID` | Identifiant d'accès S3/R2 | Requis si S3 |
| `S3_SECRET_ACCESS_KEY` | Clé secrète S3/R2 | Requis si S3 |
| `S3_REGION` | Région S3 (défaut : `auto` ou `us-east-1`) | Requis si S3 |
| `TURN_SERVER_URI` | URI du serveur STUN/TURN pour WebRTC (ex: `turn:turn.schoolhait.ht:3478`) | Optionnel |
| `TURN_USERNAME` | Nom d'utilisateur TURN | Optionnel |
| `TURN_CREDENTIAL` | Mot de passe TURN | Optionnel |

---

## 3. Installation et Démarrage

### 3.1 Installation des dépendances
```bash
npm install
```

### 3.2 Exécution en Développement
```bash
npm run dev
```
Le serveur full-stack démarre sur `http://localhost:3000`.

### 3.3 Build de Production
```bash
npm run build
```

### 3.4 Démarrage en Production
```bash
npm start
```

---

## 4. Migrations de Base de Données

Les migrations sont stockées dans le dossier `/migrations` et exécutées de façon déterministe et versionnée :

- `0001_initial_schema.sql` : Schéma de base complet de l'établissement.
- `0002_platform_identity_and_null_org.sql` : Découplage de l'administrateur plateforme.
- `0003_session_scope_and_platform_identity.sql` : Périmètres de session (`PLATFORM` vs `SCHOOL`).
- `0004_remove_org_platform_root.sql` : Éradication des entités d'organisation racines fictives.
- `0005_school_code_unique_and_personnel.sql` : Contraintes d'unicité et index d'isolation tenant.
- `0006_platform_admin_hardening_and_resets.sql` : Renforcement des identités plateforme et réinitialisations de mot de passe.
- `0007_platform_permissions_and_institutional_id_hardening.sql` : Découplage d'identifiant institutionnel et MFA unifiée.
- `0008_remove_platform_permissions_user_id.sql` : Suppression de `user_id` sur les permissions plateforme.
- `0009_bootstrap_state_and_mfa_unique.sql` : Table dédiée `bootstrap_state` et secret MFA chiffré.
- `0010_bootstrap_state_columns_fix.sql` : Colonnes de suivi d'invalidation et tentatives atomiques.
- `0011_drop_platform_permissions_user_id.sql` : Nettoyage définitif de l'ancienne colonne `user_id` sur `platform_permissions`.

L'historique des migrations est consigné dans la table `schema_migrations`.

---

## 5. Bootstrap Initial du Platform Admin

Pour initialiser le tout premier compte administrateur global de la plateforme de manière sécurisée et à usage unique :

```bash
npm run platform-admin:bootstrap-link
```

Cette commande génère un lien sécurisé unique (durée de validité : 24 heures). 
- Le secret MFA TOTP est généré côté serveur et chiffré au repos via AES-256-GCM.
- 8 codes de secours cryptographiques indépendants sont générés et stockés exclusivement sous forme de hachages SHA-256 (invalidation atomique à l'usage).
- Une fois le premier administrateur configuré, le bootstrap est scellé de façon irréversible (`platform_bootstrap_completed = true`) et tout lien ultérieur est formellement rejeté.

---

## 6. Sécurité et Isolation Multi-Tenant

1. **Isolation Stricte par Établissement** :
   Chaque requête scolaire déduit le tenant (`organizationId`) directement depuis la session authentifiée serveur (`req.user.organizationId`). Le paramètre `organizationId` transmis dans le corps ou l'URL par le client n'est jamais utilisé comme autorité.
2. **Autorisation Plateforme** :
   Les permissions globales d'administration (`platform.schools.suspend`, `platform.requests.approve`, etc.) sont exclusivement associées à `platform_identity_id` dans `platform_permissions` et requièrent `scope: 'PLATFORM'` avec MFA obligatoire.
3. **MFA Obligatoire & Codes de Secours Indépendants** :
   L'authentification du Platform Admin suit une machine à états stricte :
   `PASSWORD_AUTHENTICATED` ➔ `MFA_REQUIRED` ➔ `MFA_VERIFIED` ➔ `SESSION_CREATED`.
   Les codes d'urgence sont à usage unique et dissociés du secret TOTP.
4. **Comptabilité en Espèces** :
   Enregistrement rigoureux en partie double avec contrainte de vérification `CHECK (debit >= 0 AND credit >= 0)`, numérotation séquentielle des reçus (`REC-YYYY-XXXXXX`) et protection d'idempotence contre les doubles paiements.

---

## 7. Tests Automatisés et Validation

```bash
# Exécuter l'ensemble des suites de tests automatisés
npm test

# Tests Redis et Signaling multi-instance
npm run test:redis

# Tests MFA et codes de secours indépendants
npm run test:mfa

# Tests du cycle de vie du bootstrap sécurisé
npm run test:bootstrap

# Tests de sécurité (MFA, reauth, IDOR, origines WebSocket)
npm run test:security

# Tests des invariants financiers et idempotence
npm run test:finance

# Tests d'intégration API et activation
npm run test:integration

# Tests unitaires
npm run test:unit

# Validation TypeScript et linting
npm run typecheck
npm run lint
```
