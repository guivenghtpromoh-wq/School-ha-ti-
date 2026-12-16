# CampusLink — Phase 5 : communication et messagerie

Date : 15 décembre 2026  
Branche : `feat/campuslink-phases-5-6-dec-2026`

## Périmètre livré dans cette branche

- Persistance des demandes de contact dans `campuslink_friend_requests`.
- Statuts explicites : `PENDING`, `ACCEPTED`, `DECLINED`, `CANCELLED`.
- Annuaire de messagerie limité aux membres actifs du même établissement.
- Exclusion des personnes bloquées dans les deux sens.
- Demandes reçues et envoyées, acceptation, refus et annulation.
- Création d'une conversation individuelle interceptée avant l'ancien gestionnaire : une relation acceptée est obligatoire.
- Journalisation des actions principales.
- Migration additive `9999_campuslink_friend_requests.sql`, exécutée par le mécanisme versionné déjà utilisé au démarrage.

## Contrats API ajoutés

| Méthode | Route | Fonction |
|---|---|---|
| GET | `/api/social/messages/members?q=` | Annuaire du même établissement |
| GET | `/api/social/friend-requests?direction=received` | Demandes reçues |
| GET | `/api/social/friend-requests?direction=sent` | Demandes envoyées |
| POST | `/api/social/friend-requests/:userId` | Envoyer une demande |
| PATCH | `/api/social/friend-requests/:requestId` | `ACCEPT`, `DECLINE` ou `CANCEL` |
| POST | `/api/conversations` | Créer/récupérer une conversation après acceptation |

## Invariants de sécurité

1. L'organisation est toujours prise depuis la session serveur, jamais depuis le corps de requête.
2. Un destinataire doit être actif et appartenir au même établissement.
3. Les identifiants ne remplacent jamais une vérification de relation.
4. Les utilisateurs bloqués ne peuvent ni être recherchés dans l'annuaire ni démarrer une conversation.
5. Seul le destinataire accepte/refuse ; seul l'expéditeur annule.
6. Une conversation directe ne peut pas être créée avant acceptation.
7. Aucun email, téléphone ou identifiant scolaire n'est exposé par l'annuaire.

## État restant à valider

- Le client CampusLink est maintenant raccordé aux nouveaux contrats : annuaire du même établissement, demandes reçues/envoyées, envoi, acceptation, refus, annulation et ouverture d'un chat individuel après acceptation. Les conversations de groupe existantes continuent d'utiliser leur parcours historique.
- Les appels et la signalisation WebRTC existants doivent être testés sur deux appareils réels ; aucune disponibilité d'appel n'est affirmée sur la seule base du code.
- La CI a réussi sur le premier lot serveur de cette branche (typecheck, tests, build frontend et conteneur). Les derniers raccordements UI et la protection du chemin historique viennent d'être ajoutés après cette exécution ; ils doivent repasser dans la CI avant validation finale.
- La migration n'a pas été appliquée à la base de production ; aucun déploiement n'a été lancé.

## Critères d'acceptation

- Un utilisateur d'un autre établissement est absent de l'annuaire et reçoit un refus sur les endpoints de création.
- Une personne bloquée est absente de l'annuaire et ne peut pas être contactée.
- Une demande reçue peut être acceptée ou refusée uniquement par son destinataire.
- Une demande envoyée peut être annulée uniquement par son expéditeur.
- Une conversation directe avant acceptation retourne HTTP 403.
- Une conversation directe après acceptation retourne une conversation existante ou en crée une seule.
- Les messages restent chiffrés côté client selon le mécanisme E2EE existant.
