# Modules opérationnels ajoutés

La section Direction « Services scolaires » regroupe dix domaines de gestion. Les tables métier correspondantes existaient déjà dans le modèle de données; cette passe ajoute des routes serveur et un écran d'accès unifié dans le style existant.

1. **Admissions** — dossiers de candidats, classe visée et statut du dossier.
2. **Bibliothèque** — catalogue, exemplaires, prêts et retours.
3. **Transport scolaire** — véhicules, itinéraires et affectations.
4. **Cantine** — menus par jour et abonnements.
5. **Inventaire** — articles, quantités et mouvements de stock.
6. **Maintenance** — tickets, priorité et état d'intervention.
7. **Ressources humaines** — employés, contrats, congés et paie.
8. **Santé** — dossiers médicaux confidentiels des élèves.
9. **Discipline** — signalements et incidents scolaires.
10. **Notifications** — annonces et messages institutionnels.

Les routes sont sous `/api/operations/*`. Les opérations d'écriture sont journalisées. Les nouveaux endpoints de gestion sont réservés à la Direction; les notifications reçues sont limitées au compte connecté. Les dossiers de santé et de discipline ne sont pas accessibles aux parents ou aux enseignants.

## À compléter
Les sous-flux de contrats, congés, paie, abonnements de cantine, prêts, itinéraires et mouvements de stock disposent de routes API mais ne sont pas tous encore présentés comme formulaires dédiés dans l'interface. Ils doivent recevoir des parcours UI complets et des tests métier avant d'être considérés comme finis.
