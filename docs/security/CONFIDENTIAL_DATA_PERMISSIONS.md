# Permissions des données confidentielles

Les routes RH, paie, santé et discipline ne doivent plus considérer le seul rôle `DIRECTION` comme une autorisation suffisante.

## Permissions serveur

| Domaine | Lecture | Modification |
|---|---|---|
| Dossiers RH, contrats et congés | `hr.records.read` | `hr.records.manage` |
| Paie | `hr.payroll.read` | `hr.payroll.manage` |
| Dossiers médicaux élèves | `student.health.read` | `student.health.manage` |
| Incidents disciplinaires | `student.discipline.read` | `student.discipline.manage` |

Le middleware vérifie simultanément :
1. une session authentifiée ;
2. le périmètre SCHOOL ;
3. le rôle DIRECTION ;
4. un dossier personnel actif relié au compte utilisateur dans le même établissement ;
5. une permission explicitement attribuée à ce dossier dans le même établissement.

Aucune permission n'est accordée implicitement à tous les comptes DIRECTION. L'absence de lien personnel actif ou de permission produit un refus 403. Les identifiants de l'établissement viennent de la session serveur, jamais du corps de la requête.

## Interface d'administration

Le module Gestion du personnel permet désormais de lier une fiche à un compte scolaire existant par son adresse email, puis d'ouvrir un éditeur de permissions groupées. Le serveur vérifie que le compte est actif et appartient au même établissement ; un compte ne peut pas être lié à deux fiches du même établissement. Les permissions enregistrées sont relues depuis le serveur avant modification.

Les API générales de personnel ne renvoient plus les champs salaire, CIN/NIF, adresse et notes administratives. La création et la modification des fiches générales ne modifient plus le salaire. La liste des employés RH omet le salaire ; la création d'un employé RH exige aussi la permission de gestion de paie.

## Attribution et démarrage

Un administrateur de l'établissement doit relier le compte de la personne autorisée à une fiche de personnel active, puis attribuer les permissions depuis la gestion du personnel. Les droits de paie doivent être attribués séparément des droits RH généraux.

Avant l'activation en production, vérifier que les comptes responsables disposent des fiches et permissions attendues. Ne pas attribuer automatiquement ces droits par migration : cela élargirait les accès sans décision explicite de l'établissement.

## Journalisation et confidentialité

Les consultations et modifications de dossiers médicaux, disciplinaires, RH et de paie doivent être auditées. Ne pas écrire les notes médicales, motifs disciplinaires, numéros d'identification ou montants de paie dans les journaux techniques.
