# Sécurité — SCHOOL HAÏT

## Contrôles présents ou renforcés
- Cookie de session HttpOnly, Secure en production et SameSite Lax.
- Jeton HMAC avec comparaison en temps constant; liaison stricte à l'utilisateur, au périmètre et à la ligne de session en base.
- Révocation et expiration des sessions.
- Vérification de certificat TLS PostgreSQL activée.
- CSRF, Helmet et limitation de débit sur les routes.
- Contrôle d'accès par établissement pour les nouveaux modules.
- Dossiers de santé et incidents disciplinaires limités au rôle Direction.
- URL S3 pré-signée limitée aux extensions/MIME autorisés et à 15 Mo; la longueur est incluse dans la signature.
- Aucun lien de bootstrap brut ne doit être imprimé dans les logs de production.
- Le bootstrap de l'administrateur plateforme exige maintenant une correspondance exacte avec `PLATFORM_ADMIN_EMAIL`; les adresses codées en dur et les variantes de domaine tolérées ont été supprimées.

## Actions obligatoires côté opérateur
1. Révoquer/renouveler les secrets qui figuraient auparavant dans `.env.example`: base PostgreSQL, session, bootstrap/chiffrement, Redis, S3 et TURN.
2. Vérifier les journaux des fournisseurs depuis la période d'exposition.
3. Ne jamais commiter de fichier `.env`, clé, jeton ou lien de bootstrap.
4. Garder le bucket S3 privé et limiter CORS/permissions au strict nécessaire.
5. Garder Redis privé et protégé par TLS/identifiants.
6. Configurer `trust proxy` selon le nombre exact de proxies réellement fiables.

## Limites
Cet audit de code ne remplace pas un test d'intrusion, une revue de configuration de l'hébergeur, une vérification des journaux fournisseurs ni un audit de la base de production.
