# Phase 3 — Finance et ressources humaines

## Référence fonctionnelle

Cette phase exécute le LOT 3 « Finance/RH » du cahier directeur School Haïti v2. Elle s'appuie sur les modules et tables déjà présents : factures, versements, paiements en espèces, reçus, caisses, sessions, journaux comptables, employés, contrats, congés et paie.

La présence d'une table ou d'une route ne vaut pas validation du parcours métier.

## Périmètre finance

1. Cycle facture → échéance → paiement partiel ou total → reçu vérifiable.
2. Ouverture et clôture de caisse avec solde initial, solde théorique, comptage réel et écart.
3. Rapprochement de caisse et consultation des écritures comptables.
4. Annulation et remboursement autorisés, avec motif, approbation, traçabilité et écritures inverses.
5. Bourses, réductions, exonérations et échéanciers versionnés, selon les règles approuvées par chaque établissement.
6. Séparation des responsabilités : création des frais, encaissement, annulation, remboursement, clôture et rapprochement.

**Contrainte de paiement :** conserver les paiements en espèces uniquement. Aucun fournisseur de paiement numérique ou portefeuille électronique n'est introduit dans cette phase.

## Périmètre RH

1. Dossier salarié unifié et confidentiel, lié à un compte de personnel existant.
2. Contrats : type, dates, renouvellement, échéances et historique.
3. Congés : demande, validation/refus, calendrier et historique.
4. Paie par période : éléments fixes/variables, indemnités, retenues, calcul vérifié et statut.
5. Bulletin de paie privé, accessible uniquement aux personnes autorisées.
6. Séparation saisie/validation/paiement et journalisation des accès et changements sensibles.

## Constat initial du dépôt

- Les factures, paiements, reçus, sessions de caisse et écritures comptables existent déjà.
- Le paiement en espèces possède un mécanisme d'idempotence et un test de concurrence.
- Les routes d'ouverture/clôture de caisse existent, mais l'ouverture n'était pas suffisamment protégée contre deux ouvertures concurrentes.
- Les demandes de congé conservent maintenant l’auteur de la demande, le décideur, la date de décision et l’état exact de la décision (approbation ou refus). Les anciennes demandes restent sans auteur inventé. L’index organisation/statut/date accélère les listes de suivi.
- L'interface RH utilise encore certains champs d'identifiants techniques et des formulaires génériques.
- Les remboursements/annulations et leur traitement comptable complet restent à construire ou à valider.

## Travail réalisé dans le premier lot technique

- Migration `0040_finance_hr_integrity.sql` : préflight bloquant en présence de doublons historiques, index unique partiel garantissant une seule session ouverte par caisse et index unique garantissant une ligne de paie par employé/période.
- Modèle Drizzle aligné sur ces deux contraintes.
- Ouverture de caisse sérialisée par verrouillage de la ligne de caisse, contrôle d'appartenance à l'établissement et refus explicite si une session est déjà ouverte.
- Test d'intégration de schéma vérifiant les index d'intégrité et les colonnes d'audit de la paie.
- Paie : chaque nouvelle fiche conserve l'identifiant du créateur ; l'approbation verrouille la fiche, exige un statut DRAFT et interdit au créateur de l'approuver lui-même.
- Migration `0041_hr_payroll_approval_audit.sql` : ajoute les métadonnées de création et d'approbation sans attribuer artificiellement un auteur aux anciennes fiches.
- Les fiches historiques sans créateur vérifiable sont bloquées pour approbation automatique et nécessitent une régularisation contrôlée.
- Remboursements espèces : table dédiée immuable, référence de remboursement, motif obligatoire, auteur, session de sortie, paiement et facture d'origine, écriture d'origine et écriture inverse.
- Le remboursement est atomique : verrouillage du paiement, de la facture et de la session ; limite au montant non encore remboursé ; contrôle du solde de caisse ; restauration du solde de facture et diminution du solde théorique de caisse.
- L'écriture inverse reprend les deux comptes exacts de l'écriture d'origine et inverse débit/crédit. Si l'écriture d'origine est absente, ambiguë ou non équilibrée, l'opération est bloquée ; aucun compte comptable n'est inventé.
- Les paiements et quittances initiaux ne sont jamais modifiés ni supprimés. Les remboursements partiels sont pris en charge et protégés par une clé d'idempotence.
- L'interface Finance permet de choisir le paiement, la session de caisse de sortie, le montant et le motif, puis consulte l'historique des remboursements.
- Aucun seuil d'approbation, motif autorisé, délai ou règle de remboursement n'est présumé ; ces règles restent à confirmer par l'établissement.
- Les caisses portent une devise explicite ; les paiements avec session et les remboursements sont refusés si la devise du document ne correspond pas à celle de la caisse. Aucun taux de change ni conversion automatique n'est appliqué.
- Le statut PAID reste réservé à un futur flux de décaissement traçable ; cette étape ne marque aucune paie comme payée.

## Conditions de sortie de Phase 3

- Cycle financier testé de bout en bout, y compris paiement partiel, idempotence, concurrence, reçu, clôture, rapprochement, annulation et remboursement.
- Écritures comptables équilibrées ; toute annulation/réversion conserve les écritures d'origine.
- Tests positifs et négatifs des permissions, y compris tentative inter-établissements.
- Séparation des tâches vérifiée par rôle et permission effective.
- RH : contrat, demande/approbation de congé, paie, validation, bulletin privé et historique testés.
- Tests des doublons et des soumissions concurrentes ; aucune donnée financière ou salariale supprimée automatiquement.
- Parcours Android, erreurs intégrées à l'écran, états vides et formats monétaires vérifiés.
- CI complète verte sur le commit final.

## Décisions métier à ne pas inventer

Les règles de remboursement, barèmes de bourses, retenues salariales, indemnités, calendriers de paie, politique de conservation et seuils de double approbation doivent être configurables ou confirmés par l'établissement. Aucun montant, taux ou droit légal n'est présumé par le code.

Aucune migration sur une base réelle, fusion ou mise en production n'est déclenchée par cette phase de développement.