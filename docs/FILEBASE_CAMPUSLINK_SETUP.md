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

Le code détecte automatiquement la région `auto` de Filebase si elle n'est pas définie et que l'endpoint Filebase est utilisé. En production, le serveur exige maintenant les quatre variables S3 et ne doit pas démarrer avec un bucket de remplacement implicite.

## 3. CORS du bucket

Le navigateur envoie les vidéos directement vers Filebase avec une requête `PUT` et le type MIME `video/mp4` ou `video/webm`. Le bucket doit donc autoriser l'origine exacte de la page CampusLink utilisée sur le téléphone.

Remplacer les deux valeurs d'exemple ci-dessous par :
- le domaine exact de production de l'application ;
- le domaine exact du déploiement Cloudflare Pages utilisé pour les essais. Les URL de prévisualisation Cloudflare peuvent contenir un identifiant de déploiement : chaque hôte réellement utilisé doit être autorisé explicitement.

```json
{
  "CORSRules": [
    {
      "AllowedOrigins": [
        "https://<domaine-production-exact>",
        "https://<hote-preview-cloudflare-exact>",
        "http://localhost:3000"
      ],
      "AllowedMethods": ["GET", "PUT", "HEAD"],
      "AllowedHeaders": ["Content-Type", "Range"],
      "ExposeHeaders": ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
      "MaxAgeSeconds": 3000
    }
  ]
}
```

Ne pas copier les chevrons : remplacer chaque valeur par une origine complète, sans chemin ni barre oblique finale. Ne pas ajouter `*` pour autoriser toutes les origines. Si l'application est testée depuis une autre URL, ajouter cette URL exacte.

Le téléchargement déclenché par le lien passe par l'API authentifiée, puis par une URL S3 temporaire avec un nom de fichier en pièce jointe. La lecture vidéo utilise également une URL temporaire. Les requêtes `Range` doivent rester prises en charge par le stockage pour permettre la lecture et le déplacement dans la vidéo.

## 4. Vérification avant mise en service

- Vérifier que le bucket reste privé.
- Vérifier que le backend démarre avec les quatre variables obligatoires définies (`S3_BUCKET`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`). `S3_REGION` est facultative pour Filebase (`auto` est détecté).
- Effectuer un upload et une lecture vidéo authentifiés dans un environnement de préproduction.
- Vérifier les requêtes HTTP Range/lecture vidéo sur navigateur mobile.
- Contrôler les quotas Filebase (stockage et bande passante).

## Limites connues

La configuration du compte, du bucket, des clés et du CORS doit être effectuée dans le compte Filebase. Ce dépôt ne contient et ne doit contenir aucun secret. Aucun compte, bucket, secret, test d'upload ni déploiement n'est créé par ce guide.


## 4. Téléversement CampusLink via le backend

Le téléversement des vidéos CampusLink passe désormais par l'API authentifiée School Haïti (POST /api/social/videos/upload). Le navigateur n'envoie plus de requête PUT directe vers Filebase : la vidéo est reçue par le backend, validée (format réel MP4/WebM et taille maximale de 100 Mo), puis enregistrée avec les identifiants S3 côté serveur.

Conséquence : la règle CORS du bucket Filebase n'est plus nécessaire pour l'envoi des vidéos CampusLink. Les clés S3 ne doivent jamais être exposées au navigateur. La lecture et le téléchargement des vidéos utilisent toujours les URL temporaires privées générées par le backend.

Le backend doit disposer de S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID et S3_SECRET_ACCESS_KEY. Le service backend doit accepter des corps de requête vidéo jusqu'à 100 Mo. Aucun test réel de téléversement n'est considéré réussi tant qu'une vidéo n'a pas été publiée puis relue depuis un compte membre autorisé.
