# CampusLink — Plan de validation

## Périmètre
Les tests couvrent l'application sociale privée, les API, les migrations PostgreSQL et les parcours mobile. Aucun compte de démonstration ne doit être ajouté aux données de production.

## Contrôles automatisés obligatoires
La commande de build Cloudflare Pages est configurée pour exécuter d'abord le contrôle TypeScript, puis Vitest avec un environnement de test isolé, et enfin le build frontend. Le script npm prebuild exécute ces contrôles automatiquement avant npm run build, ce qui garde une commande de build simple et identique en prévisualisation et en production. Les prévisualisations échouent volontairement si l'une de ces étapes échoue.
1. TypeScript : npm run typecheck.
2. Tests unitaires et intégration : npm test.
3. Build frontend : npm run build.
4. Construction du conteneur : docker build.
5. Migration : appliquer 0023 sur une base de test vierge et sur une copie représentative de la base existante ; vérifier les contraintes et les index.
6. Sécurité : requêtes sans session, comptes inactifs, établissement suspendu, identifiants d'objets d'un autre utilisateur, double soumission, accès inter-établissements non autorisé.

## Scénarios CampusLink
- Un membre actif peut rechercher d'autres membres actifs de tous les établissements actifs.
- Un compte désactivé ou rattaché à un établissement suspendu ne peut ni rechercher, ni publier, ni suivre, ni lire les notifications.
- Un membre ne peut pas se suivre lui-même.
- Un blocage est unique, interdit l'auto-blocage et masque les contenus dans les deux sens.
- Un membre bloqué n'apparaît pas dans l'annuaire ni la recherche de messagerie.
- Les deux membres ne peuvent plus ouvrir ou envoyer de messages dans une conversation directe existante.
- Le déblocage retire uniquement la restriction ; les abonnements précédents ne sont pas restaurés.
- Une paire d'abonnements identique ne peut pas être créée deux fois.
- Un abonnement et sa notification sont validés dans une même transaction.
- Un membre ne peut marquer comme lue qu'une notification qui lui appartient.
- Les publications, commentaires, réactions et groupes sont filtrés par statut actif et droits réels.
- Les fonctions de blocage doivent être testées sur le fil, les profils, les commentaires, la recherche, les groupes, les messages et les notifications avant leur activation générale.
- Les médias doivent être rejetés tant que le contrôle de type, taille, stockage et analyse n'est pas terminé.

## Vérifications manuelles sur téléphone
- Connexion avec un compte élève réel et un compte enseignant réel appartenant à deux établissements actifs.
- Découverte, abonnement, désabonnement et notification reçue.
- Retour arrière, rafraîchissement, reconnexion et persistance des données.
- Affichage sur écran étroit, clavier ouvert, rotation et zones sûres.
- Messages : comparaison indépendante des empreintes avant confiance d'une nouvelle clé ; récupération sur un autre appareil avec sauvegarde chiffrée.

## Règles de publication
- Un build frontend réussi ne prouve pas le fonctionnement de l'API.
- Un test qui n'a pas été exécuté n'est pas un test réussi.
- Aucun déploiement de production ni migration réelle sans sauvegarde vérifiée et autorisation explicite.
- Conserver les logs, le commit testé, le résultat de chaque étape et la version de la base.
