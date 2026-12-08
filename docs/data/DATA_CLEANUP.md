# Nettoyage des données de démonstration

## Principe de sécurité
L'application ne doit jamais décider qu'un vrai élève, parent, paiement, note ou présence est faux à partir d'un nom ou d'une adresse. Les enregistrements supprimables doivent être identifiés explicitement comme données de démonstration.

## Fonctionnement ajouté
- Registre `demo_data_registry`.
- Écran Direction pour enregistrer une table, un identifiant exact et une justification.
- Prévisualisation de la liste marquée.
- Suppression après confirmation exacte `SUPPRIMER DONNEES TEST`.
- Transaction SQL; si une relation bloque la suppression, l'opération est annulée.
- Liste blanche limitée aux admissions, livres, véhicules, itinéraires, menus, inventaire et tickets de maintenance.

## Exclusions délibérées
Comptes, établissements, élèves, parents, notes, présences, factures, paiements, reçus, écritures comptables et journaux d'audit ne peuvent pas être supprimés par cet outil.

Un artefact PDF de test qui était commité sous `data/uploads/` a été retiré de la branche d'audit. Cela ne réécrit pas les anciennes révisions de Git.
