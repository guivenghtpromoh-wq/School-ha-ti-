# Configurer Filebase pour le stockage CampusLink

Filebase fournit une API compatible S3. Le code de CampusLink utilise déjà le SDK AWS S3 : aucun nouveau SDK ni identifiant fictif n'est nécessaire.

## 1. Créer le compte et le bucket

1. Créer un compte sur https://filebase.com/signup et confirmer l'adresse e-mail.
2. Dans la console Filebase, créer un bucket privé nommé, par exemple, `campuslink-media`.
3. Ouvrir **Access Keys** et générer la paire de clés S3.
4. Copier la clé et le secret directement dans le gestionnaire de variables d'environnement du serveur. Ne jamais les envoyer dans une conversation ni les placer dans GitHub.

Le forfait gratuit annoncé par Filebase inclut 5 Go de stockage et 5 Go de bande passante mensuelle. En cas de dépassement, les téléchargements sont bloqués jusqu'au prochain cycle ou à un changement d'offre.

## 2. Variables serveur

Configurer ces variables dans l'environnement du backend :

```env
S3_BUCKET=campuslink-media
S3_ENDPOINT=https://s3.filebase.io
S3_REGION=auto
S3_ACCESS_KEY_ID=<clé créée dans Filebase>
S3_SECRET_ACCESS_KEY=<secret créé dans Filebase>
```

Le code détecte automatiquement la région `auto` de Filebase si elle n'est pas définie et que l'endpoint Filebase est utilisé.

## 3. CORS du bucket

Dans la configuration CORS du bucket, autoriser uniquement les origines réellement utilisées par l'application. Pour l'origine de production actuellement connue et le développement local :

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": [
        "https://school-haiti-git.pages.dev",
        "http://localhost:3000"
      ],
      "AllowedMethods": ["GET", "PUT", "HEAD"],
      "AllowedHeaders": ["*"],
      "ExposeHeaders": ["ETag"],
      "MaxAgeSeconds": 3000
    }
  ]
}
```

Si une autre URL de production ou de prévisualisation est utilisée, l'ajouter explicitement. Ne pas utiliser `*` pour un bucket privé de l'application.

## 4. Vérification avant mise en service

- Vérifier que le bucket reste privé.
- Vérifier que le backend démarre avec les cinq variables définies.
- Effectuer un upload et une lecture vidéo authentifiés dans un environnement de préproduction.
- Vérifier les requêtes HTTP Range/lecture vidéo sur navigateur mobile.
- Contrôler les quotas Filebase (stockage et bande passante).

## Limites connues

La configuration du compte, du bucket, des clés et du CORS doit être effectuée dans le compte Filebase. Ce dépôt ne contient et ne doit contenir aucun secret. Aucun compte, bucket, secret, test d'upload ni déploiement n'est créé par ce guide.
