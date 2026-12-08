# Vérification manuelle Android et ordinateur

Cette grille complète les tests API automatisés. Elle ne remplace pas les tests Vitest/Supertest ni les vérifications d'accessibilité.

## Préparation

- Déployer une version de test avec données fictives explicitement identifiées ; ne jamais utiliser de vrais dossiers d'élèves.
- Créer deux établissements de test isolés, chacun avec Direction, professeur, parent et élève.
- Créer des comptes de personnel liés et attribuer les permissions confidentielles uniquement aux comptes prévus.
- Utiliser HTTPS, le stockage privé et un service Node persistant prenant en charge WebSocket.

## Matrice de parcours

| Parcours | Android téléphone | Ordinateur | Résultat attendu |
|---|---|---|---|
| Connexion, déconnexion, récupération | À exécuter | À exécuter | Session sécurisée, erreurs lisibles, aucune fuite de jeton |
| Navigation selon le rôle | À exécuter | À exécuter | Menus et routes cohérents avec le rôle |
| Création/édition d'élève | À exécuter | À exécuter | Validation, aucun champ inventé |
| Notes, présences, bulletins | À exécuter | À exécuter | Données du bon établissement et du bon cours |
| Paiement comptant et reçu | À exécuter | À exécuter | Totaux cohérents, aucune passerelle de paiement fictive |
| Dossiers médicaux | À exécuter | À exécuter | 403 sans permission ; accès uniquement au personnel habilité |
| Discipline | À exécuter | À exécuter | 403 sans permission ; historique audité |
| RH et paie | À exécuter | À exécuter | Salaire invisible sans droit de paie |
| Documents et pièces jointes | À exécuter | À exécuter | Liens protégés, refus inter-établissements |
| Messagerie | À exécuter | À exécuter | Historique paginé, anciennes URL brutes masquées |
| Appel audio/vidéo | À exécuter | À exécuter | Connexion WebSocket persistante, refus d'origine/session invalide |
| Responsive, clavier et zoom | À exécuter | À exécuter | Aucun débordement bloquant, focus visible, contrôles utilisables |

## Preuves à conserver

Pour chaque parcours : appareil/navigateur et version, rôle, établissement, résultat attendu, résultat observé, capture sans donnée personnelle, identifiant du test automatisé si disponible et anomalie ouverte.

**Statut actuel :** cette grille est préparée ; aucun test sur appareil Android physique ou ordinateur réel n'est déclaré exécuté dans le cadre de cette Pull Request.
