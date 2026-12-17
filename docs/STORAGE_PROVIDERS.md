# Stockage multi-fournisseur — School Haïti

Le stockage est exécuté exclusivement côté serveur. Ne jamais placer une clé Appwrite, Supabase service-role ou Upstash dans une variable `VITE_*`, le navigateur, une réponse API ou les journaux.

## Sélection explicite

`STORAGE_PROVIDER` accepte `s3`, `appwrite`, `supabase`, `upstash` ou `local`. En production, `local` est interdit pour les documents privés. Le choix ne bascule jamais automatiquement vers un autre fournisseur. Le mode S3 historique conserve les variables `S3_*` et Filebase/Railway Object Storage.

## Fournisseurs configurés

| Fournisseur | Variables serveur | Bucket | Confidentialité |
|---|---|---|---|
| Appwrite | `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID`, `APPWRITE_BUCKET_ID`, `APPWRITE_API_KEY` | `school-haiti-media` | Bucket privé, permissions de fichier vides |
| Supabase | `SUPABASE_URL`, `SUPABASE_BUCKET`, `SUPABASE_SERVICE_ROLE_KEY` | `school-haiti-private` | Bucket privé, URLs signées 5 minutes |
| Upstash Blob | `UPSTASH_BLOB_TOKEN`, `UPSTASH_BLOB_BUCKET` | `school-haiti-media` | Bucket privé, URL de lecture signée |

Les identifiants de projet et noms de bucket peuvent être renseignés dans les variables d'environnement; les clés secrètes doivent être créées/stockées directement dans le gestionnaire de secrets du service API. Ne pas les envoyer dans Git, le chat ou l'application mobile.

## Références et métadonnées

Les références distantes sont stockées sous la forme `storage://<provider>/<key>`. La migration `0037_storage_objects.sql` ajoute `storage_objects` avec le fournisseur, le bucket, la clé, le type MIME, le statut privé et l'établissement. Les documents existants gardent leurs URL historiques et le stockage S3/local demeure compatible.

Appwrite ne fournit pas de signed URL de lecture via le SDK Node utilisé ici: les téléchargements privés sont récupérés côté serveur puis transmis via le chemin authentifié School Haïti. Supabase et Upstash fournissent des URLs signées temporaires (300 secondes). Le téléversement direct reste désactivé pour ces fournisseurs; les fichiers passent par le serveur qui applique les validations de l'application.

## Activation

1. Créer les secrets serveur manquants dans l'environnement du service API.
2. Définir `STORAGE_PROVIDER` sur un seul fournisseur après vérification de ses secrets et de son bucket privé.
3. Appliquer les migrations DB via le mécanisme normal de démarrage.
4. Tester upload, lecture, suppression et autorisation par établissement dans un environnement de test avant toute activation en production.

Aucun secret, environnement Railway ou déploiement n'est modifié par ce code.
