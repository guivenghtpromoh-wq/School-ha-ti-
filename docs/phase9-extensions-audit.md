# Phase 9 — Lot 9 : Extensions

## Branche et règles de travail

- Branche dédiée : `feat/school-haiti-phase9-extensions`.
- Base : branche `feat/school-haiti-phase8-mobile-accessibility`.
- Aucun merge, aucune pull request et aucun déploiement sans autorisation explicite.
- Chaque extension doit être intégrée aux espaces et aux permissions existants, sans données fictives en production.
- Les données sont toujours limitées à l'établissement issu de la session serveur; un identifiant d'organisation fourni par le client n'est jamais une autorité.
- Chaque mutation sensible doit être auditée et les états/erreurs doivent être explicites.

## Périmètre du Lot 9

1. **Analytique** : indicateurs scolaires et opérationnels fiables, filtres par période/classe/matière, agrégations côté serveur, droits par rôle, export contrôlé et protection contre les fuites inter-établissements.
2. **Alertes précoces** : règles configurables et désactivées par défaut, signaux explicables (absences, retards, baisse des résultats, devoirs manqués), déduplication, suivi/prise en charge et historique. Les alertes ne constituent pas un diagnostic et ne doivent pas être exposées publiquement.
3. **Compétences** : compléter et fiabiliser le référentiel existant, les évaluations, preuves, consultation par rôle et suivi longitudinal. Ne pas dupliquer le module déjà présent.
4. **Rendez-vous** : demandes et réservations entre familles/élèves et personnel autorisé, disponibilité, fuseaux/horaires explicites, prévention des doubles réservations, annulation et historique.
5. **Certificats** : génération de documents officiels à partir de données vérifiées, numérotation par établissement, statut/émission/révocation, vérification d'authenticité sans exposer de données personnelles, journal d'audit.
6. **Achats** : demandes d'achat, lignes, fournisseurs, approbations, réception et rapprochement avec inventaire/finance; séparation des rôles et prévention des validations par leur propre demandeur.

## Audit initial — éléments déjà présents

- Référentiel de compétences : migration `0047_competency_frameworks.sql`, API et interface `CompetencyFrameworkManager`, documentation `docs/phase4/PHASE_4_COMPETENCY_FRAMEWORK.md`. Cette brique doit être auditée et étendue, pas recréée.
- Alertes précoces : migration `0045_early_warning_rules.sql` crée `student_risk_rules` pour absences, retards, baisse des notes et devoirs manqués. Les règles sont désactivées par défaut. Il faut vérifier moteur de calcul, endpoints, suivi et permissions avant d'affirmer que le module est opérationnel.
- Inventaire et transactions : présents dans le schéma et les routes opérationnelles. Ils ne remplacent pas un cycle d'achat avec demandes, fournisseurs, approbations et réception.
- Documents et séquences : infrastructure documentaire et séquences existantes; elles ne prouvent pas l'existence d'un registre de certificats avec révocation et vérification.
- Analytique et rendez-vous : aucune implémentation dédiée n'a été confirmée par l'audit initial.

## Séquence d'exécution

A. Cartographier les tables, migrations, routes, interfaces et permissions déjà présentes pour les six axes.
B. Corriger les lacunes des briques existantes (compétences et alertes) avant d'ajouter de nouveaux modules.
C. Implémenter les extensions manquantes avec migrations réversibles/compatibles, validations, isolation multi-tenant, journalisation et tests.
D. Intégrer les interfaces dans les espaces existants, en français et créole haïtien.
E. Exécuter TypeScript, tests ciblés, tests d'intégration, migrations PostgreSQL, audits de sécurité et build.
F. Corriger les échecs et répéter les validations sur le commit final.

## Critères de sortie

- Les six axes sont réellement utilisables, pas seulement des écrans ou des endpoints factices.
- Permissions, isolation par établissement, validations, audit et états d'erreur sont testés.
- Aucun jeu de données fictives ou identifiant sensible codé en dur.
- Les migrations passent sur une base PostgreSQL isolée.
- CI complète et scan de secrets réussis sur le SHA final.
- Les limites restantes sont documentées; aucun déploiement ou merge implicite.

## État vérifié de l'implémentation — 18 décembre 2026

### Analytique — socle initial intégré, lot non terminé
- La route `GET /dashboard/stats` agrège des données de l'établissement côté serveur et refuse les sessions hors périmètre scolaire.
- Les nombres d'élèves, d'enseignants et de classes sont limités à l'organisation de la session.
- Les données financières (factures, paiements, solde et état des caisses) sont réservées à `DIRECTION` et `COMPTABILITE`; les réponses sont privées et non mises en cache.
- Les tableaux de bord Direction et Comptabilité affichent leurs indicateurs autorisés en français et en créole haïtien.
- Le test d'intégration `tests/integration/phase9-dashboard-analytics.test.ts` couvre notamment les rôles Direction, Comptabilité et Professeur.
- Ce socle correspond à des indicateurs numériques. Les graphiques visuels et animés sont explicitement reportés à la Phase 9.1; aucune donnée synthétique ne devra être utilisée.

### Alertes précoces — moteur de signaux présent, cycle de prise en charge incomplet
- Les routes de lecture et de configuration des règles existent; les règles restent désactivées tant que l'établissement ne les active pas.
- Le calcul des signaux exploite les présences terminées, les devoirs publiés échus non remis et les évaluations publiées/verrouillées.
- L'accès est réservé à la Direction avec la permission de lecture des dossiers élèves; les résultats sont limités à l'établissement et les consultations sont journalisées.
- Une première couche de dossiers persistants est maintenant présente via la migration `0060_student_risk_alert_cases.sql` : dossiers tenant-scoped, unicité des dossiers actifs par élève et indicateur, attribution à un utilisateur actif, états de traitement, notes et événements d'historique.
- Les routes Direction permettent de consulter les dossiers, filtrer par état/élève, attribuer un responsable, changer l'état et consulter/ajouter l'historique. Les lectures sont privées sans cache, les mutations sont journalisées et les dossiers clôturés ne peuvent pas être réactivés.
- Le moteur de calcul est maintenant exposé par une action explicite `POST /api/students/at-risk/evaluate` : il crée les dossiers détectés, actualise les dossiers actifs correspondants sans doublon, incrémente leur nombre d'occurrences et ajoute un événement `DETECTED`. La lecture `GET /api/students/at-risk` reste sans effet de bord.
- Les tests couvrent une première détection, une seconde évaluation dédupliquée, l'incrément d'occurrence, l'attribution, les transitions d'état, les notes et l'isolation tenant. La concurrence réelle en base, les migrations PostgreSQL et la CI sur le SHA final doivent encore être validées.

### Compétences — brique existante renforcée, axe encore à valider
- La migration `0047_competency_frameworks.sql`, l'API et `CompetencyFrameworkManager` existent.
- Les mutations des référentiels, statuts, domaines, niveaux, compétences, évaluations et preuves produisent maintenant des événements d'audit liés à l'établissement et à l'utilisateur initiateur.
- Le test `tests/academic/competency_frameworks.test.ts` vérifie la création tenant-scoped, le refus de lecture inter-établissements et la présence de la trace d'audit.
- Les parcours fonctionnels complets et les permissions par rôle doivent encore être couverts avant de déclarer cet axe terminé.

### Rendez-vous — socle backend intégré, interface et validation en attente
- Migration `0061_appointment_scheduling.sql` et tables Drizzle `appointmentSlots`, `appointments`, `appointmentEvents`.
- API sous `/api/appointments` : création de créneaux par le membre du personnel concerné, consultation des créneaux ouverts, demande parent/élève, liste tenant-scoped, réponse du personnel, proposition d'un autre créneau, acceptation, annulation et historique.
- Les demandes parentales vérifient le lien `guardians` / `studentGuardians`; un élève ne peut demander que pour son propre dossier actif.
- Les créneaux sont stockés comme instants `timestamptz` et l'API exige un ISO-8601 avec offset explicite. La migration `0062_organization_timezone.sql` ajoute le fuseau de l'établissement (défaut `America/Port-au-Prince`); l'interface convertit les heures saisies et affichées avec ce fuseau.
- Les transactions verrouillent le créneau lors de la réservation; la création de disponibilités verrouille la ligne du membre du personnel et refuse les chevauchements. Les transitions sont auditées et les événements sont conservés.
- Test d'intégration `tests/operations/appointments.test.ts` ajouté pour les créneaux, les chevauchements, les liens familiaux, les propositions alternatives et l'accès aux listes.
- `src/components/appointments/AppointmentManager.tsx` est intégré à la navigation des espaces Direction, Administration, RH, Services scolaires, Professeur, Élève et Parent; les familles voient leurs enfants liés et le personnel gère ses propres créneaux et rendez-vous.
- La CI complète du commit `f492f2245be4d894266dcf9563cfe7669ff3a769` a réussi : migrations PostgreSQL, audits de dépendances/licences, TypeScript, tests, build frontend et conteneur de production. Le scan historique des secrets a également réussi. L'acceptation physique sur Android reste à effectuer.

### Certificats et achats — implémentations dédiées non confirmées
- Aucun registre complet de certificats avec révocation/vérification ni cycle d'achats fournisseurs/approbations/réception n'a encore été confirmé.
- Les documents, séquences, stocks et transactions existants sont des fondations réutilisables, pas des implémentations complètes de ces domaines.

## Ordre de réalisation restant

1. Compléter l'audit et les tests du module Compétences existant.
2. Compléter les alertes précoces avec suivi de cas, déduplication et historique sans automatiser de sanction ni de décision concernant un élève.
3. Terminer l'interface, les tests et la validation du cycle de rendez-vous avec gestion des disponibilités et protection contre les doubles réservations.
4. Construire le registre de certificats, l'émission, la révocation et la vérification publique minimale sans divulgation de données personnelles.
5. Construire le cycle d'achats, les approbations séparées du demandeur, la réception et le rapprochement avec l'inventaire.
6. Reprendre l'analytique du lot 9 avec les agrégations et filtres réellement nécessaires, puis valider les six axes ensemble.
7. Réserver à la Phase 9.1 la couche de visualisation : graphiques colorés, interactifs et animés, branchés exclusivement sur les agrégations réelles validées en Phase 9.
8. Exécuter la validation complète sur le SHA final de chaque étape; corriger les échecs avant de poursuivre.


### Validation intermédiaire du socle Compétences — 18 décembre 2026
- CI du commit `3b0b88984c5b5df007fa78e2dd669d72ccffb257`: job `verify` terminé avec succès (migrations PostgreSQL isolées, audits de dépendances/licences, TypeScript, tests automatisés, build frontend et conteneur de production).
- Scan historique des secrets sur le même commit: succès.
- Une exécution antérieure avait échoué pendant le nettoyage du test à cause de la référence étrangère `audit_logs.user_id`; le nettoyage du fixture a été corrigé et la validation du commit suivant est passée.
- Cette validation est intermédiaire: elle ne signifie ni fin de la Phase 9, ni acceptation Android physique, ni déploiement.


### Complément de contrôle des alertes — 18 décembre 2026
- La route de consultation journalise maintenant aussi les résultats vides et les cas où aucune règle n'est activée, afin qu'une absence de signal ou de configuration ne contourne pas la traçabilité des accès.
- Le test N03 couvre la configuration d'une règle, sa mise à jour, sa trace d'audit, le filtrage des élèves non inscrits, la journalisation d'une évaluation sans résultat et la consultation sans règle active.
- La persistance des alertes comme dossiers de suivi avec déduplication et événements de prise en charge n'est pas encore implémentée; elle reste une exigence de sortie.


### Certificats — premier socle du registre en cours
- Migration `0063_certificate_register.sql` : séquence de numérotation isolée par établissement et registre tenant-scoped avec numéro unique, élève, document officiel, type, année scolaire, émetteur, statut et données de révocation.
- L'émission vérifie que l'élève est inscrit dans l'établissement; si un document est joint, il doit appartenir au même établissement et au même élève, avec la catégorie `CERTIFICAT` ou `CERTIFICATE`. Les certificats de transfert sont réservés aux élèves dont le statut scolaire est `TRANSFERRED`; les autres types exigent un élève `ENROLLED`.
- La numérotation est atomique via un upsert transactionnel; chaque certificat reçoit un jeton aléatoire de vérification dont seul le SHA-256 est conservé en base.
- La vérification publique ne retourne pas l'identité de l'élève; elle indique seulement l'état valide/révoqué, le numéro, le type, l'établissement et la date d'émission. Les réponses sont sans cache. Une page publique bilingue `/verify/certificate/:token` présente le résultat sans exiger de connexion.
- La révocation est réservée à la Direction, exige une réauthentification récente, un motif et conserve l'état dans le registre; une seconde révocation est refusée.
- API ajoutée dans `src/server/schoolOperationsRoutes.ts`; modèle Drizzle ajouté dans `src/db/schema.ts`; tests ciblés dans `tests/operations/certificates.test.ts`.
- L'interface bilingue Direction/Administration permet d'émettre depuis les données d'un élève inscrit, de produire un QR code pointant vers la page publique de vérification et d'imprimer un modèle de certificat avec l'option d'enregistrement PDF du navigateur. Un document déjà téléversé peut aussi être rattaché, mais n'est plus obligatoire.
- **Limites avant validation :** le PDF créé par impression navigateur n'est pas automatiquement stocké dans l'archive documentaire; l'acceptation Android physique, les tests et la CI sur le SHA final restent à effectuer.

- L'écran bilingue `CertificateManager` est maintenant intégré aux espaces Direction et Administration; il permet de sélectionner un élève, de joindre éventuellement un document déjà téléversé, d'émettre un certificat, d'imprimer le certificat avec son QR code, d'afficher/copier le lien de vérification, de consulter le registre et de demander une révocation avec mot de passe.


### Achats — cycle fournisseurs et rapprochement en cours
- L'audit initial ne trouvait que `inventory_items` et `inventory_transactions`; aucune table fournisseur, demande d'achat, approbation, réception ou facture fournisseur n'était présente.
- Migration `0064_procurement_workflow.sql` : fournisseurs tenant-scoped, séquence de demandes, demandes et lignes, décisions d'approbation, réceptions, lignes de réception, factures fournisseurs et événements de paiement.
- API sous `/api/operations/purchases` : création/soumission, décision distincte, détail et historique, réception partielle ou totale. La réception est transactionnelle : elle met à jour les quantités demandées/reçues, le stock et les mouvements `ENTRY` de l'inventaire dans la même transaction.
- La règle anti-auto-approbation est appliquée côté serveur : le demandeur ne peut pas approuver ou refuser sa propre demande. Les rôles d'approbation sont Direction et Comptabilité; la réception est réservée à Direction, Administration et Services scolaires.
- Le registre fournisseur suit les factures, paiements partiels et soldes; les paiements exigent une réauthentification récente et une référence de paiement. Les opérations sont auditées et les lectures privées sans cache.
- Interface bilingue `PurchaseManager` intégrée aux espaces Direction, Administration, Services scolaires et Comptabilité, avec raccourcis mobiles pour les rôles opérationnels concernés.
- Test d'intégration `tests/operations/purchases.test.ts` : séparation demandeur/approbateur, approbation, réception partielle et complète, mise à jour du stock, facture, réauthentification des paiements et solde payé.
- **Limites avant validation :** le formulaire d'interface crée actuellement une ligne d'article par demande; les articles doivent déjà exister dans l'inventaire. Le registre de factures fournisseurs est un suivi des dettes et paiements, pas encore une écriture dans le grand livre ni un mouvement automatique de caisse. Les validations CI et l'acceptation Android physique doivent passer sur le SHA final.


### Alertes précoces — cycle de dossier et accompagnement relié à l’interface
- Le dépôt contient déjà un moteur explicable de signaux et des dossiers persistants `student_risk_alert_cases`, avec déduplication des dossiers actifs par établissement/élève/indicateur, compteur d'occurrences, affectation, statuts et journal d'événements.
- Les endpoints Direction permettent l'évaluation explicite, la consultation filtrée, l'affectation à un membre actif du personnel autorisé du même établissement (Direction, Administration, RH, Services scolaires ou Professeur), les changements de statut, l'ajout de notes et la consultation de l'historique. Les dossiers clôturés ne peuvent pas être réactivés; les signaux ne déclenchent aucune sanction automatique.
- Les plans d'accompagnement existants couvrent responsables, objectifs, actions, revues et clôture. L'écran `EarlyWarningManager` présentait les signaux et les plans, mais n'exposait pas encore le cycle des dossiers persistants.
- Le nouveau panneau bilingue `StudentRiskCasesPanel` est relié à l'évaluation, l'affectation, aux statuts et à l'historique. Le test `tests/academic/risk_alert_cases.test.ts` couvre l'affectation, les événements, les notes et la clôture irréversible.
- La clôture ou le classement sans suite exige désormais un motif détaillé, enregistré dans l'historique; un dossier clôturé est verrouillé et ne peut pas être réaffecté ou réactivé.
- **Limites avant validation :** les validations CI et l'acceptation Android restent à effectuer sur le SHA final.

- Ajustement de cohérence des rendez-vous : les actions de réponse ne sont visibles que pour le membre du personnel affecté au rendez-vous; l'API refuse aussi la création d'un rendez-vous parental pour un élève qui n'est plus inscrit.


### N.O.0 / Phase 9.1 — graphiques et motion design
- `N.O.0` est une autre désignation de la Phase 9.1, et non un module indépendant ni un blocage distinct.
- La Phase 9.1 porte sur des graphiques statistiques réels, alimentés par les données de scolarité de la base de données, avec couleurs, animations et motion design.
- Elle sera abordée après la finalisation et la validation de la Phase 9. Les graphiques ne doivent pas utiliser de données fictives.

## Synthèse de l'état courant — commit `6c064e8c301b71f4fd6704812a6a83ebef7859d8`

Cette synthèse prévaut sur les mentions intermédiaires antérieures qui indiquaient que certains cycles étaient encore absents ou en cours. Les sections historiques ci-dessus sont conservées comme journal de progression; elles ne décrivent pas toutes l'état le plus récent.

| Axe | État du code sur la branche | Validation / réserve |
|---|---|---|
| Analytique | Indicateurs numériques issus des agrégations réelles et contrôles de rôle/établissement. | Graphiques et animations réservés à la Phase 9.1. Les filtres/exports avancés doivent être vérifiés avant de déclarer l'axe pleinement clos. |
| Alertes précoces | Moteur de signaux, règles configurables, dossiers persistants, déduplication, attribution, statuts, notes, historique et clôture motivée. Interface Direction reliée au cycle. | Tests ciblés présents; vérifier couverture complète des permissions et des scénarios concurrents. Aucun automatisme punitif. |
| Compétences | Référentiel existant renforcé, évaluations/preuves et événements d'audit. | Couverture fonctionnelle et permissions par rôle à terminer/valider avant clôture. |
| Rendez-vous | Créneaux, demandes, réservation transactionnelle, alternatives, acceptation, annulation, finalisation, historique et fuseau d'établissement. Interface intégrée aux espaces concernés. | Tests d'intégration présents; acceptation physique sur Android non effectuée. |
| Certificats | Registre, séquence par établissement, émission, révocation réauthentifiée, jeton de vérification haché, page publique sans identité de l'élève, QR et impression. | L'impression navigateur ne constitue pas encore une archive PDF automatiquement stockée dans les documents. |
| Achats | Fournisseurs, demandes/lignes, approbations séparées du demandeur, réceptions partielles/totales, stock, factures fournisseurs et paiements avec réauthentification. Interface intégrée. | Une demande UI est actuellement limitée à une ligne; le rapprochement n'écrit pas encore automatiquement au grand livre ni à la caisse. |

### Validation CI observée

- Commit vérifié : `6c064e8c301b71f4fd6704812a6a83ebef7859d8`.
- Workflow `School Haiti CI`, exécution `50410402904` : succès.
- Étapes réussies : migrations PostgreSQL isolées et chaîne de migrations commise, audits de vulnérabilités/dépendances/licences, TypeScript, tests automatisés, build frontend et image persistante de production.
- Scan historique des secrets associé : succès.
- Cette CI verte valide le commit et les contrôles automatisés exécutés; elle ne remplace pas les tests physiques Android, une revue fonctionnelle complète ni la validation finale de chacun des six axes.

### Conditions restantes avant fermeture de la Phase 9

1. Terminer la revue des permissions et parcours du module Compétences, puis ajouter les tests manquants identifiés.
2. Compléter les scénarios de concurrence et d'isolation pour les alertes et rendez-vous, si la revue de code en révèle.
3. Décider et traiter les limites documentées des certificats (archivage PDF) et achats (plusieurs lignes par demande, intégration comptable/caisse) ou les accepter explicitement comme limites hors périmètre.
4. Effectuer l'acceptation tactile et responsive sur un appareil Android réel, pour les six axes.
5. Relancer toute la CI sur le dernier commit après les éventuelles corrections et consigner le SHA final.

Aucun merge, pull request ou déploiement n'est autorisé implicitement.

### Phase 9.1 / N.O.0

`N.O.0` désigne la Phase 9.1. Elle vient après la fermeture de la Phase 9 et doit produire de vrais graphiques colorés, interactifs et animés à partir des agrégations réelles validées, sans données fictives.

### Point de contrôle ciblé — permissions Compétences

La revue de `src/server/routes.ts` confirme que les routes d'évaluation appliquent côté serveur l'affectation enseignant + classe + matière, et que la consultation des référentiels actifs est filtrée selon les matières attribuées. L'ajout de preuves vérifie également l'affectation de l'enseignant à la classe et à la matière de l'élève.

Cependant, le fichier `tests/academic/competency_frameworks.test.ts` ne contient actuellement que trois scénarios principaux et ne couvre pas explicitement ces parcours enseignant. Avant de fermer cet axe, ajouter des tests d'intégration qui démontrent :
- un professeur affecté peut consulter le référentiel actif de sa matière et évaluer un élève de sa classe;
- un professeur non affecté à la matière ou à la classe reçoit un refus;
- un professeur ne peut pas ajouter une preuve à une évaluation hors de ses affectations;
- un référentiel brouillon/archivé n'est pas accessible au professeur;
- les évaluations et preuves restent isolées par établissement.

Il s'agit d'un manque de couverture de tests identifié, pas d'une vulnérabilité démontrée par la revue statique.

### Mise à jour après validation du commit 427b2d2 — 18 décembre 2026

- Le test des permissions Compétences a été renforcé : professeur affecté/non affecté, consultation d'un référentiel actif, évaluation, ajout de preuves, refus d'accès au référentiel brouillon. Le nettoyage des fixtures respecte désormais les dépendances étrangères entre évaluations, référentiels, matières, classes et élèves.
- La CI School Haiti CI sur le commit 427b2d26bf6cc05ce45c05c09c9d8bc20fccb896 est terminée avec succès : migrations PostgreSQL, audits des dépendances et licences, TypeScript, tests automatisés, build frontend et conteneur de production.
- Le scan historique des secrets sur ce même commit est également réussi.
- La concurrence de réservation d'un même créneau est couverte par un test d'intégration qui exige exactement une réservation acceptée et une refusée.
- Les limites de sortie demeurent : vérification Android physique; décision sur l'archivage PDF des certificats; demandes d'achat multi-lignes dans l'interface; intégration des paiements fournisseurs au grand livre et à la caisse; approfondissement des filtres/exports analytiques; vérification supplémentaire des permissions et de l'isolation tenant pour les six axes.
- Cette validation confirme un jalon technique, pas la fermeture de la Phase 9. La Phase 9.1 / N.O.0 reste différée jusqu'à la clôture explicite de la Phase 9.


## Mise à jour de travail — extensions Phase 9

Cette section remplace les réserves historiques lorsque le code ci-dessous les a corrigées. Elle ne vaut pas validation finale tant que la CI du SHA courant et l'acceptation Android ne sont pas terminées.

### Analytique — filtres et export ajoutés
- Nouvelle route `GET /dashboard/analytics` : agrégations réelles des présences terminées et des notes publiées/verrouillées.
- Filtres serveur par dates, classe et matière; intervalle maximal contrôlé; identifiants de classe/matière vérifiés dans le même établissement.
- Pour les professeurs, les données et les options de filtre sont restreintes aux couples classe/matière réellement attribués.
- Export CSV agrégé, sans identité d'élève, avec journalisation de la consultation et de l'export.
- Nouvel écran Direction bilingue `AcademicAnalyticsManager`; les graphiques et animations restent réservés à la Phase 9.1.

### Rendez-vous — notifications ajoutées
- Les demandes, confirmations/refus, propositions alternatives, acceptations, annulations et finalisations produisent des notifications internes destinées à l'autre participant.
- Les préférences individuelles de type `APPOINTMENT` sont respectées; les notifications sont créées dans la transaction du changement de statut.
- Tests ajoutés pour la notification du personnel, la notification de proposition au parent, l'acceptation et la désactivation par préférence.

### Certificats — archive documentaire PDF ajoutée
- Chaque nouveau certificat conserve son jeton de vérification sous forme chiffrée AES-256-GCM, en plus du hash utilisé par la vérification publique.
- L'émission crée aussi une entrée documentaire `CERTIFICAT` liée au certificat. Le PDF A4 est généré à la demande depuis les données vérifiées, avec QR de vérification et filigrane si le certificat est révoqué.
- Le téléchargement PDF exige une session authentifiée et une autorisation Direction/Administration, élève propriétaire ou parent lié. Le registre Direction/Administration expose le PDF archivé.
- Le PDF est régénéré à la demande, mais son contenu repose sur un instantané immuable des données de l'élève, de l'établissement et du certificat au moment de l'émission; le jeton de vérification est chiffré. Le binaire n'est pas stocké séparément dans un stockage objet. Les certificats historiques sans instantané ni jeton chiffré ne sont pas rétroconvertis automatiquement.

### Achats — demandes multi-lignes et comptabilisation ajoutées
- Le formulaire permet plusieurs articles par demande, jusqu'à 30 lignes, avec contrôles de quantité/coût et prévention des doublons.
- Les tests couvrent une demande multi-lignes et des réceptions partielles sur plusieurs articles.
- Nouvelle migration `0065_procurement_accounting_posting.sql` : lien entre factures fournisseurs, paiements, écritures comptables et sessions de caisse.
- L'enregistrement d'une facture génère une écriture équilibrée débit 601 / crédit 401. Le paiement génère débit 401 / crédit 531, exige une session de caisse ouverte appartenant au caissier, vérifie la devise et le solde disponible, puis diminue le solde théorique de la session et le solde de la caisse.
- Les comptes 601, 401 et 531 doivent exister avec les types comptables attendus. Les paiements restent en espèces; aucune méthode bancaire, MonCash ou NatCash n'est introduite.
- Les références de paiement sont uniques par établissement et les événements gardent les identifiants de session et d'écriture.

### Validation à terminer
- Le workflow CI du commit antérieur `fca5a95` a détecté des erreurs TypeScript sur les filtres analytiques et l'import de documents; elles ont été corrigées dans les commits suivants. Le QR du PDF utilise désormais une origine publique configurée (`PUBLIC_APP_URL` ou `APP_URL`), jamais l'en-tête Host fourni par le client.
- Les notifications de rendez-vous, l'archive PDF et les nouveaux tests analytiques/comptables ont été ajoutés après cette exécution; ils doivent tous passer la CI complète sur le SHA final.
- Vérifier les tests de concurrence et d'isolation inter-établissements des six axes, puis faire l'acceptation tactile/réactive sur un appareil Android réel.
- Ne pas commencer la Phase 9.1 / N.O.0 avant la réussite de ces validations et la clôture explicite de la Phase 9.

- L'archive PDF conserve désormais un instantané des données d'émission; un test vérifie que la modification ultérieure du nom de l'élève ne change pas le certificat régénéré. Un test supplémentaire refuse le téléchargement à un compte élève non lié.

- La migration `0067_appointment_notification_preferences.sql` ajoute `APPOINTMENT` aux types autorisés dans `notification_preferences`; sans cette évolution, la préférence de notification de rendez-vous était rejetée par la contrainte SQL.
- Les tests PDF de certificats configurent explicitement `PUBLIC_APP_URL`, requis pour générer un QR de vérification sur une origine publique de confiance.

## Phase 9.1 — extension des indicateurs à l'ensemble des espaces

Cette section actualise les mentions historiques de report de la Phase 9.1 / N.O.0 ci-dessus. N.O.0 désigne bien la Phase 9.1 et n'est pas un lot distinct.

### État du travail sur la branche
- Les graphiques académiques sont affichés dans les vues d'accueil Direction, Administration, Professeur, Élève et Parent. Les séries viennent de `GET /dashboard/analytics` et restent soumises aux filtres et autorisations du serveur.
- Les profils Élève et Parent reçoivent uniquement leurs propres données ou celles des enfants liés. Les filtres de classe/matière sont indisponibles dans ces vues personnelles.
- Les vues Comptabilité, RH et Services scolaires reçoivent des indicateurs et répartitions opérationnelles dédiés depuis `GET /dashboard/stats` : factures, paie/congés, maintenance/stocks, transport et prêts bibliothèque.
- Les indicateurs globaux établissement (effectifs, enseignants, classes) sont désormais limités aux rôles Direction et Administration. Les agrégats financiers restent limités à Direction et Comptabilité. Les réponses sont privées et non mises en cache.
- Le Super Administrateur dispose déjà d'une vue générale et de rapports avec répartitions des établissements, utilisateurs et demandes, issus des données de plateforme.
- Le code actuel ne contient pas encore de page d'accueil générale du Portail public : seules la vérification publique des certificats et la demande publique d'ouverture d'établissement existent. Aucun indicateur nominatif ou privé ne doit être exposé publiquement. La page publique et ses éventuelles statistiques agrégées autorisées restent à concevoir séparément.

### Validation
- Les tests couvrent les accès analytiques personnels Élève/Parent, le refus d'accès financier aux rôles non autorisés et la confidentialité des indicateurs globaux établissement.
- Le nettoyage des données de test supprime les journaux d'audit avant les comptes utilisateurs afin de respecter les clés étrangères.
- La CI complète du SHA courant doit encore confirmer les tests, le build frontend et le conteneur de production. L'acceptation Android physique reste à effectuer.
- Aucun déploiement ni aucune fusion n'est autorisé par cette mise à jour.


### Portail public — page d’accueil et formulaire d’adhésion raccordés
- Une page d’accueil publique bilingue français/créole haïtien est intégrée à la route racine pour les visiteurs non authentifiés.
- Elle présente les fonctions de la plateforme, les accès aux comptes et le processus de demande d’adhésion d’un établissement, sans afficher de statistiques inventées ni de données d’établissements.
- Le formulaire d’adhésion utilise maintenant l’endpoint réellement exposé par l’API (`/school-requests`) et les valeurs de type d’établissement acceptées par la validation serveur (`FONDAMENTALE`, `SECONDAIRE`, `COLLEGE`, `UNIVERSITE`, `AUTRE`). Les valeurs précédentes `/public/school-request`, `COMPLET` et `PROFESSIONNEL` ne correspondaient pas au contrat backend.
- La page décrit la vérification publique des certificats et renvoie les visiteurs vers leur lien ou QR de vérification; elle ne permet pas de rechercher des certificats par numéro.
- Aucun tableau statistique public n’est activé. Avant toute publication d’indicateurs d’un établissement, il faut un mécanisme explicite et révocable de consentement/publication, des agrégats minimaux anti-réidentification et des tests dédiés. Les données internes des dix espaces restent privées.
- La CI complète du commit précédent `ad1deb04e0bfcd758054b26ddacbb3e21923b183` a réussi, y compris les tests, le build frontend et le conteneur de production. Cette réussite ne valide pas les nouveaux changements du portail public : une nouvelle CI doit passer sur le SHA qui les contient.
- Aucun merge ni déploiement n’a été effectué.


## État consolidé — Phase 9.1 / N.O.0

- La page d'accueil publique bilingue est en place. Le Portail public est une surface de consultation et d'adhésion, pas un tableau de bord scolaire authentifié. Il ne reçoit donc aucun chiffre interne par défaut. Les statistiques publiques ne seront ajoutées qu'après consentement explicite, publication révocable et protection contre la réidentification.
- Le tableau de bord du Super Administrateur comporte des indicateurs de plateforme et trois répartitions réelles : établissements par statut, utilisateurs par rôle et demandes par département. Ces données sont produites par les routes réservées à la permission `platform.reports.read`.
- Les réponses des routes de statistiques globales du Super Administrateur sont désormais marquées `private, no-store`. Un test d'intégration vérifie la présence des trois séries, la date de génération et les en-têtes anti-cache.
- La CI complète du commit `4d52364a7802a2348a1f53d6e1f426aa90a0abbd` a réussi : TypeScript, tests automatisés, migrations PostgreSQL, audits de dépendances/licences, build frontend et conteneur de production.
- Les nouveaux tests et en-têtes de cache de cette mise à jour doivent encore passer une nouvelle CI avant validation finale.
- L'acceptation tactile et responsive sur un appareil Android réel reste à faire. Aucun merge ni déploiement n'est effectué.
