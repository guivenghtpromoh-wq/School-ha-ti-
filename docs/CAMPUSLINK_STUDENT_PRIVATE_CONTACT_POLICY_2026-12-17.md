# CampusLink — garde-fou des contacts privés entre élèves et adultes

Date : 17 décembre 2026

## Règle technique appliquée

CampusLink applique désormais une règle restrictive aux contacts individuels :

- un compte `ELEVE` peut envoyer une demande de contact privée uniquement à un autre compte `ELEVE` ;
- un compte non-`ELEVE` peut envoyer une demande de contact privée uniquement à un autre compte non-`ELEVE` ;
- les rôles absents ou inconnus sont refusés ;
- une demande ancienne ou créée hors du parcours normal ne peut pas être acceptée si les deux rôles se trouvent de part et d'autre de cette frontière.

Cette règle est appliquée côté serveur dans l'annuaire, la création et l'acceptation des demandes, la création de conversations directes, l'affichage de la liste des conversations, l'accès à l'historique, l'envoi de messages, les appels et les pièces jointes. Les conversations directes historiques qui ne respectent pas la règle sont masquées et refusées.

## Limites importantes

- `ELEVE` est un rôle scolaire, pas une preuve d'âge. Ce contrôle ne détermine pas si une personne a moins de 18 ans.
- Aucun contournement n'est prévu pour un parent/tuteur et son enfant. Une exception nécessiterait une politique formelle, un lien parent-élève vérifié, des règles de consentement et des contrôles de sécurité supplémentaires.
- Les groupes peuvent encore réunir plusieurs rôles selon les contrôles existants. Ce changement ne certifie pas la sécurité des groupes mixtes ; leur création, leur supervision, les invitations, les signalements et les règles de conservation doivent faire l'objet d'une politique distincte de l'établissement.
- La politique doit être validée par les responsables de l'établissement et adaptée au droit applicable avant toute activation générale. Ce correctif est un garde-fou technique conservateur, pas une validation juridique ou une certification de protection des mineurs.

## Tests ajoutés

- matrice unitaire des rôles autorisés/refusés et refus des rôles inconnus ;
- annuaire élève limité aux autres élèves ;
- demande élève-adulte et parent-élève refusée ;
- création d'une conversation directe élève-adulte refusée ;
- accès à l'historique et envoi dans une ancienne conversation directe mixte refusés ;
- le parcours normal élève-élève reste fonctionnel ;
- les règles de refus des demandes dont un membre a été désactivé restent couvertes.
