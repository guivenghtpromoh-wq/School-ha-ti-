> **Référence actuelle :** les règles d'accès et de messagerie de ce plan sont définies dans [l'architecture cible Phase 2](CAMPUSLINK_PHASE_2_TARGET_ARCHITECTURE_2026-12-15.md). Les tests ci-dessous sont des scénarios à exécuter ; leur présence dans ce document ne signifie pas qu'ils ont déjà réussi.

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
- Un élève ne peut rechercher dans l'annuaire de messagerie que les membres actifs de son propre établissement.
- Un élève ne reçoit aucun résultat de recherche provenant d'un autre établissement, même si cet établissement est actif.
- Une tentative d'envoyer une demande de contact à un identifiant d'un autre établissement est refusée côté serveur.
- Un compte désactivé ou rattaché à un établissement suspendu ne peut ni rechercher, ni publier, ni suivre, ni lire les notifications.
- Un membre ne peut pas se suivre lui-même.
- Un blocage est unique, interdit l'auto-blocage et masque les contenus dans les deux sens.
- Un membre bloqué n'apparaît pas dans l'annuaire ni la recherche de messagerie.
- Suivre un membre ne donne pas le droit de lui envoyer un message privé.
- Une conversation directe ne peut être créée que si une demande de contact entre les deux membres a été acceptée par le destinataire.
- Seul le destinataire peut accepter ou refuser une demande reçue ; l'initiateur peut annuler une demande encore en attente.
- Une demande refusée ou en attente ne permet pas d'ouvrir une conversation directe.
- Les deux membres ne peuvent plus ouvrir ou envoyer de messages dans une conversation directe existante après blocage.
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


## Scénarios complémentaires — phases 8 à 10
- Un membre actif peut lire et modifier uniquement ses préférences CampusLink dans son établissement.
- Les types désactivés (SOCIAL_FOLLOW, SOCIAL_EVENT, SOCIAL_EVENT_RSVP) sont exclus du flux et du compteur non lu; les types non désactivés restent visibles.
- Une valeur de préférence inconnue, un tableau mal formé ou une tentative d'accès à un autre membre est rejeté ou retombe sur le comportement sûr (notifications visibles).
- Un membre peut renommer un brouillon dont il est propriétaire; un autre membre ou un autre établissement ne peut ni le lire ni le modifier.
- Le renommage refuse un titre vide ou supérieur à 80 caractères.
- Un utilisateur peut lister ses sessions, mais ne peut révoquer que ses autres sessions actives; sa session courante et celles d'un autre compte restent protégées.
- Le changement de mot de passe vérifie l'ancien secret et révoque les sessions précédentes.

## Statut d'exécution
Ces scénarios sont ajoutés au plan, mais ne sont pas déclarés exécutés. Les tests restent à lancer avec autorisation explicite.


## Scénarios de sécurité — demandes de contact et périmètre établissement
- Recherche élève : deux membres du même établissement actif sont visibles selon les règles de profil ; un membre d'un autre établissement n'est jamais retourné par l'annuaire de messagerie.
- API directe : fournir l'ID d'un utilisateur d'un autre établissement ne contourne pas la restriction d'annuaire.
- Demande : création, déduplication, refus, annulation, acceptation par le seul destinataire et protection contre les transitions invalides.
- Messagerie : aucune nouvelle conversation directe avant acceptation ; après acceptation, les deux membres autorisés peuvent accéder à l'historique.
- Conversations : un ID de conversation ne donne jamais accès à un non-membre ; un utilisateur sorti du groupe ne peut plus lire les messages postérieurs à son départ.
- Groupe de messagerie : les participants sont contrôlés par organisation et rôle ; les ajouts interétablissements sont refusés selon la règle élève.
- Cloisonnement scolaire : un élève ne peut ni rechercher ni lire le bulletin, les notes, le classement ou le dossier d'un autre élève en changeant un identifiant d'URL ou de requête.
- Ces scénarios doivent être implémentés et exécutés dans un environnement de test isolé avant toute mise en production.
