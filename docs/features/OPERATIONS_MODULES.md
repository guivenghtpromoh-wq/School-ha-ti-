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
Les sous-flux disposent de routes API et de parcours d'interface dédiés à mesure de leur livraison. Chaque domaine doit conserver des permissions explicites, des tests métier, une isolation par établissement et des contrôles de cycle de vie avant d'être considéré comme terminé.\n\n## Inventaire — règles métier (Phase 5 N03)\n\n- Les articles sont isolés par établissement et leur code est normalisé en majuscules à la création.\n- La quantité initiale est enregistrée dans le journal comme mouvement `ENTRY` avec la référence `STOCK_INITIAL`; un article créé à zéro ne génère pas de mouvement artificiel.\n- `ENTRY` augmente le stock et `EXIT` le diminue; une sortie qui ferait passer le stock sous zéro est refusée.\n- `ADJUSTMENT` définit la quantité physique constatée et accepte zéro.\n- Chaque mouvement est traité dans une transaction SQL avec verrouillage de la ligne article; le journal et le stock sont donc mis à jour ensemble.\n- Les dates, quantités, seuils et valeurs unitaires sont validés côté serveur. Le seuil déclenche un indicateur `lowStock` lorsque la quantité disponible est inférieure ou égale au seuil minimum.\n- La lecture et la gestion sont soumises aux permissions `inventory.read` et `inventory.manage`; les écritures sont auditées.\n- L'interface présente le niveau de stock et l'alerte sur ordinateur et mobile, ainsi que le formulaire dédié aux mouvements.\n- Les tests couvrent les quantités invalides, le mouvement initial, les entrées/sorties, l'ajustement à zéro, les sorties insuffisantes, les dates invalides, l'isolation multi-établissement et deux sorties simultanées sur le même article.


## Santé scolaire — règles métier (Phase 5 N06)

- Un élève ne possède qu'un seul dossier de santé par établissement; l'unicité est garantie par PostgreSQL et les créations concurrentes sont sérialisées.
- Les dossiers de santé restent strictement confidentiels : les routes sont réservées aux comptes Direction disposant des permissions explicites `student.health.read` ou `student.health.manage`. Les comptes parents, élèves et enseignants ne sont pas autorisés.
- La liste des dossiers renvoie uniquement un résumé (élève, matricule, groupe sanguin, indicateur de présence d'allergies et dates de suivi). Les allergies détaillées, consignes d'urgence et notes médicales ne sont disponibles que dans la consultation individuelle autorisée.
- Toutes les réponses de santé utilisent les en-têtes `Cache-Control: private, no-store` et `Pragma: no-cache`.
- Les groupes sanguins sont validés parmi les valeurs reconnues; les textes sont validés par type et longueur maximale. Le serveur refuse les valeurs trop longues au lieu de les tronquer silencieusement.
- Chaque création et modification produit un événement horodaté avec l'auteur et les seuls noms de champs modifiés. Aucun contenu médical n'est copié dans l'historique ou les détails d'audit.
- Une modification invalide la dernière vérification; une vérification explicite enregistre l'utilisateur et la date. Les opérations sont journalisées.
- L'historique et les détails restent isolés par établissement. Les tests couvrent les permissions, la redaction de la liste, la consultation détaillée, les validations, l'historique, les vérifications, l'isolation multi-établissement et les écritures simultanées.

## Ressources humaines — règles métier (Phase 5 N05)

- Un dossier RH ne peut être créé que pour un compte utilisateur actif appartenant au même établissement; un compte ne peut posséder qu'un seul dossier RH par établissement.
- Le matricule est normalisé en majuscules et son unicité est vérifiée sans tenir compte de la casse dans l'établissement.
- Cycle de vie d'un dossier employé : ACTIVE → SUSPENDED ou ENDED; SUSPENDED → ACTIVE ou ENDED. ENDED est terminal.
- Un contrat ne peut être créé que pour un employé actif. Deux contrats actifs d'un même employé ne peuvent pas se chevaucher; les opérations concurrentes sont sérialisées par employé.
- Un contrat actif peut être clôturé comme TERMINATED ou EXPIRED; une clôture ne peut pas être annulée.
- Les congés sont limités aux employés actifs. Les périodes qui chevauchent une demande PENDING ou APPROVED sont refusées; l'approbation vérifie à nouveau les chevauchements sous verrou transactionnel.
- Une fiche de paie ne peut être créée que pour un employé actif. Le créateur ne peut pas approuver sa propre fiche (séparation des tâches).
- Une fiche de paie ne peut être marquée PAID qu'après approbation; la date de paiement est validée et conservée.
- Toutes les transitions sont limitées à l'organisation de la session et journalisées. Les données salariales restent soumises aux permissions RH/paie dédiées.
- L'interface expose les actions de suspension, réactivation, clôture de contrat, approbation et paiement sur les vues desktop et mobile.
- Les tests couvrent les doublons de compte/matricule, les transitions terminales, les contrats et congés qui se chevauchent, l'approbation indépendante de la paie et l'enregistrement du paiement.

## Maintenance scolaire — règles métier (Phase 5 N04)

- Chaque signalement distingue un équipement, un local, un bâtiment ou un autre bien; les données restent rattachées à l'établissement.
- Le responsable est un compte actif du personnel de l'établissement. Une affectation vers un compte d'une autre école est refusée.
- Une échéance est validée au format calendrier ISO. La priorité est limitée à LOW, MEDIUM, HIGH ou URGENT.
- Le coût estimé et le coût réel sont enregistrés séparément, avec montants non négatifs et précision monétaire.
- Cycle de vie autorisé : PENDING → IN_PROGRESS ou CANCELLED; IN_PROGRESS → SUSPENDED, COMPLETED ou CANCELLED; SUSPENDED → IN_PROGRESS ou CANCELLED. COMPLETED et CANCELLED sont terminaux.
- Les changements d'état, la création et les mises à jour du coût réel produisent des événements horodatés attribués à l'utilisateur connecté.
- Les lectures d'interventions, de personnel et d'historique sont limitées à l'organisation de la session. Les opérations d'écriture exigent maintenance.manage; les lectures exigent maintenance.read.
- Les actions d'interface incluent l'affectation, les transitions de statut, la saisie du coût réel et la consultation de l'historique sur les vues desktop et mobile.
- Les tests API couvrent l'affectation inter-établissements, la liste du personnel, l'historique, les transitions terminales, la validation des coûts, l'isolation multi-établissement et les changements concurrents.

## Discipline scolaire — règles métier (Phase 5 N07)

- Les incidents sont rattachés à un élève inscrit et à l'établissement de la session; un élève d'une autre école ou non inscrit ne peut pas être signalé.
- Les catégories sont contrôlées : comportement, assiduité, sécurité/protection, dégradation matérielle, vie académique ou autre. La gravité est limitée à MINOR, MODERATE, MAJOR ou CRITICAL.
- Le responsable de suivi, lorsqu'il est défini, doit être un compte actif de la même école avec un rôle autorisé (Direction, Services scolaires ou Administration).
- Les permissions `student.discipline.read` et `student.discipline.manage` sont obligatoires, avec rôle Direction ou Services scolaires. Les parents, élèves et enseignants n'accèdent pas à ces routes.
- La liste ne renvoie que les métadonnées nécessaires au suivi; les descriptions, mesures et notes de clôture ne sont accessibles que dans la consultation détaillée autorisée. Les réponses utilisent `Cache-Control: private, no-store` et `Pragma: no-cache`.
- Cycle de vie : RECORDED → UNDER_REVIEW ou DISMISSED; UNDER_REVIEW → RESOLVED ou DISMISSED. RESOLVED et DISMISSED sont terminaux.
- Une clôture RESOLVED ou DISMISSED exige une note de clôture. L'auteur et la date de clôture sont enregistrés.
- Chaque création et transition produit un événement horodaté avec l'auteur, les statuts concernés et les noms de champs modifiés, sans recopier les descriptions ou notes confidentielles.
- Les transitions sont exécutées sous verrou de ligne PostgreSQL et dans une transaction qui conserve ensemble l'état, l'événement et les métadonnées de clôture.
- Les tests couvrent les permissions, les accès interdits, la validation des élèves et responsables, la confidentialité de la liste, les détails et événements, le cycle de vie, la clôture obligatoire et les états terminaux.


## Notifications scolaires — règles métier (Phase 5 N08)

- La boîte de réception est personnelle : chaque lecture est limitée au compte connecté et à l'établissement de sa session.
- Les notifications sont filtrables par catégorie et par état non lu; le compteur ne compte que les notifications non lues du compte connecté.
- Une lecture individuelle ou globale enregistre `readAt`; les réponses personnelles sont privées et non mises en cache.
- Les préférences sont configurables par catégorie (`GRADE`, `ATTENDANCE`, `MESSAGE`, `ASSIGNMENT`, `PAYMENT`, `ANNOUNCEMENT`). Sans préférence enregistrée, la catégorie est activée par défaut.
- La Direction peut envoyer des annonces à tout l'établissement ou à un rôle autorisé. Les destinataires doivent appartenir au même établissement.
- Les préférences désactivées sont respectées à l'envoi; les notifications déjà reçues ne sont pas supprimées rétroactivement.
- Les liens sont limités aux chemins internes; les URL externes et les schémas exécutables sont refusés.
- L'historique d'envoi expose les destinataires du même établissement, leur rôle et l'état de lecture.
- Les écritures sont journalisées sans copier le contenu du message dans le journal d'audit.
- Les tests couvrent l'isolation multi-établissement, le ciblage par rôle, les préférences, les compteurs et les lectures individuelles et globales.
