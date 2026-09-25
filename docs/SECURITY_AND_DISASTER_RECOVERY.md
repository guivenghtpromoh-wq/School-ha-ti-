# SCHOOL HAÏT — Procédures de Sauvegarde, Restauration & Sécurité

Ce document détaille les politiques opérationnelles et techniques relatives à la sécurité, aux sauvegardes, à la restauration des données et à la reprise après sinistre (Disaster Recovery) pour la plateforme SCHOOL HAÏT.

---

## 1. Architecture des Données & Persistance

- **Moteur de Données** : PostgreSQL (Cloud SQL / Supabase) avec réplication multi-zone et basculement automatique. En environnement local/embarqué, résilience assurée par `@electric-sql/pglite`.
- **Chiffrement au Repos** : Chiffrement intégral des volumes de données et des tablespaces via AES-256 (TDE / Cloud Storage KMS).
- **Chiffrement en Transit** : TLS 1.3 obligatoire sur toutes les connexions (HTTPS, WSS, connexions TCP base de données avec `sslmode=require` ou `verify-full`).
- **Messagerie E2EE** : Chiffrement de bout en bout réel utilisant le protocole ECDH P-256 et AES-GCM 256 bits côté client. Les serveurs de SCHOOL HAÏT n'ont jamais accès aux clés privées ni au contenu déchiffré des messages.

---

## 2. Stratégie de Sauvegardes (Backups)

### 2.1 Fréquence et Types de Sauvegarde
1. **Snapshots Automatisés Quotidiens** :
   - Prise de snapshot complet chaque nuit à 02:00 (heure de Port-au-Prince, UTC-5).
   - Rétention : 30 jours pour les sauvegardes quotidiennes, 12 mois pour les sauvegardes de fin de mois.
2. **Journaux de Transactions (Point-in-Time Recovery - PITR)** :
   - Archivage continu des WAL (Write-Ahead Logging) vers un stockage d'objets immuable (WORM).
   - Capacité de restauration à la seconde près sur une fenêtre glissante de 7 jours.
3. **Documents et Pièces Jointes Scolaires** :
   - Les fichiers (bulletins signés, diplômes, certificats, reçus de caisse numérisés) sont stockés sur stockage d'objets (S3/Cloud Storage) avec versioning actif et réplication inter-régionale.

### 2.2 Commandes d'Export et de Sauvegarde Manuelle
En cas d'opération de maintenance majeure ou de migration d'infrastructure :

```bash
# Sauvegarde complète de la base PostgreSQL
pg_dump --clean --if-exists --no-owner --no-privileges \
  -d "$DATABASE_URL" \
  -F c -b -v -f "backup_school_hait_$(date +%Y%m%d_%H%M%S).dump"

# Sauvegarde ciblée d'un établissement (Isolation multi-tenant)
psql "$DATABASE_URL" -c "COPY (SELECT * FROM organizations WHERE id = 'org_xxx') TO STDOUT WITH CSV HEADER" > org_export.csv
```

---

## 3. Procédure de Restauration des Données

### 3.1 Scénario 1 : Restauration Complète après Sinistre (Disaster Recovery)
1. **Isolation** : Couper le trafic entrant ou activer la page de maintenance via le reverse proxy.
2. **Provisionnement** : Déployer une nouvelle instance de base de données PostgreSQL dans la zone de secours.
3. **Restauration** :
   ```bash
   pg_restore --verbose --clean --no-owner --no-privileges \
     -d "$NEW_DATABASE_URL" "backup_school_hait_latest.dump"
   ```
4. **Vérification d'intégrité** :
   - Vérifier le compte d'utilisateurs et d'établissements actifs.
   - Contrôler l'intégrité de la comptabilité en partie double (`SUM(debit) == SUM(credit)` sur `journal_lines`).
   - Tester l'authentification avec un compte de test.
5. **Routage** : Mettre à jour `DATABASE_URL` et basculer le trafic réseau.

### 3.2 Scénario 2 : Restauration PITR (Point-in-Time Recovery)
En cas de corruption logique ou de fausse manipulation :
1. Identifier l'horodatage exact (UTC) précédant l'incident à l'aide de la table `audit_logs`.
2. Lancer la commande de restauration PITR via l'interface Cloud SQL / Supabase vers une instance clone.
3. Extraire les tables affectées ou basculer l'application sur le clone validé.

---

## 4. Politique de Gestion des Secrets et Identités

- **Absence de secrets dans le code** : Aucun mot de passe, token, secret JWT ou clé privée n'est commité dans le dépôt Git.
- **Variables d'environnement** :
  - `SESSION_SECRET` : Clé cryptographique minimale de 32 caractères.
  - `INSTITUTIONAL_SECRET` / `INSTITUTIONAL_SETUP_KEY` : Clé de provisionnement d'établissement réservée aux administrateurs.
- **Platform Admin & Séparation des Rôles** :
  - L'accès à la plateforme racine est protégé par authentification multifacteur (MFA - TOTP RFC 6238 ou clé de secours).
  - Réauthentification obligatoire par mot de passe avant toute action critique (suspension d'établissement, archivage, révocation de permissions).
- **Sessions & Tokens** :
  - Cookies `HttpOnly`, `Secure` et `SameSite=Lax`.
  - Jetons CSRF double-submit et vérification stricte de l'origine (`isStrictSameOrigin`).
  - Révocation immédiate de toutes les sessions actives lors du changement de mot de passe ou de la suspension d'un compte.
