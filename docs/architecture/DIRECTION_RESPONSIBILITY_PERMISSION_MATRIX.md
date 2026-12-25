# Matrice cible — Espace Direction

**Statut :** matrice de référence et suivi de mise en œuvre  
**Branche de travail :** `feat/direction-permissions-governance`  
**Périmètre :** rôle scolaire `DIRECTION` uniquement.  
**Règle :** aucun droit supplémentaire n'est activé automatiquement. Les droits effectifs doivent être contrôlés par l'API et reflétés dans l'interface.

## 1. Principes non négociables

1. La Direction pilote l'établissement, suit les indicateurs et prend les décisions qui relèvent de sa fonction.
2. Les opérations quotidiennes restent chez leur service métier : enseignement, administration, comptabilité, RH ou services scolaires.
3. Un droit de consultation ne donne jamais un droit de création, modification, suppression, approbation ou publication.
4. Un droit supplémentaire est attribué explicitement à un compte lié à une fiche du personnel, pour un établissement précis, avec auteur, date et motif d'attribution.
5. Les habilitations supplémentaires sont révocables et ne sont jamais héritées implicitement du rôle `DIRECTION`.
6. Les contrôles s'appliquent côté serveur, objet par objet et établissement par établissement. Masquer un bouton ne constitue pas une autorisation.
7. Les informations médicales, disciplinaires, RH, salariales et les dossiers de soutien restent protégés par des permissions dédiées.

## 2. Accès standards proposés au Directeur

Ces accès décrivent le socle de pilotage. Ils ne constituent pas une permission universelle de gestion.

| Domaine | Accès standard | Limites |
|---|---|---|
| Tableau de bord Direction | Lire les indicateurs de l'établissement et les alertes agrégées | Données réelles de l'établissement ; pas de données fictives |
| Profil et sécurité | Lire/modifier son profil et ses paramètres de sécurité | Uniquement son propre compte |
| Personnel | Consulter l'annuaire et les fonctions nécessaires au pilotage | Pas d'accès automatique aux pièces RH, contrats confidentiels ou paie |
| Élèves et familles | Consulter les informations scolaires générales nécessaires aux décisions | Pas d'accès automatique aux dossiers médicaux, disciplinaires ou pièces privées |
| Organisation scolaire | Consulter classes, matières, calendrier et emploi du temps | La configuration et les modifications sont attribuées au responsable autorisé |
| Présences | Consulter les synthèses et tendances | La saisie quotidienne revient aux enseignants ou au personnel habilité |
| Résultats et bulletins | Consulter les résultats préparés ; contrôler/valider ou publier uniquement via une permission explicite dédiée | Ne pas créer les évaluations ni saisir les notes à la place des enseignants |
| Devoirs et cours | Consulter l'activité pédagogique et les éléments publiés | Aucun droit standard de création de devoir, de cours ou de leçon |
| Finances | Consulter des synthèses et états financiers non sensibles au niveau de détail autorisé | Pas d'encaissement, remboursement, caisse, facture ou versement par défaut |
| Opérations scolaires | Consulter des états de suivi non sensibles | Pas de gestion opérationnelle par défaut |
| Audit | Consulter les événements d'audit autorisés de son établissement | Journal en lecture seule ; aucune altération |
| Assistance | Créer et suivre une demande d'assistance pour son établissement | Pas d'accès à l'administration plateforme |

**Point de prudence :** les droits de lecture ci-dessus devront être traduits en permissions explicites et filtrés selon la sensibilité des champs. Ils ne doivent pas être implémentés comme un contournement global du rôle.

## 3. Opérations qui ne sont pas accordées par défaut

| Domaine | Responsable métier principal | Direction sans habilitation supplémentaire |
|---|---|---|
| Devoirs, cours, leçons, évaluations, saisie des notes | Professeur | Consultation/supervision uniquement |
| Présence quotidienne en classe | Professeur | Consultation des synthèses |
| Dossiers d'inscription et traitement administratif | Administration | Suivi global ; décision seulement si le workflow le prévoit |
| Factures, paiements, encaissements, remboursements, caisse, versements | Comptabilité | Synthèses et contrôle autorisé |
| Contrats, congés, dossiers RH, paie | RH | Indicateurs agrégés ; accès nominatif seulement avec habilitation |
| Bibliothèque, transport, cantine, inventaire, maintenance, internat | Services scolaires | Suivi et consultation autorisés, sans exécution opérationnelle |
| Dossiers médicaux | Personnel expressément habilité | Aucun accès automatique |
| Incidents disciplinaires détaillés | Personnel expressément habilité | Aucun accès automatique aux détails |
| Plans et comptes-rendus de soutien individuel | Responsable désigné et professionnels habilités | Supervision limitée au périmètre autorisé ; pas de rédaction à la place du responsable |

## 4. Catalogue des habilitations supplémentaires

Les permissions existantes constituent un point de départ, mais leur utilisation réelle par les routes doit être vérifiée avant activation.

| Famille | Permissions existantes à raccorder ou revoir |
|---|---|
| Personnel | `personnel.read`, `personnel.create`, `personnel.update`, `personnel.archive`, `personnel.permissions.read`, `personnel.permissions.manage`, `personnel.documents.read`, `personnel.documents.manage`, `personnel.history.read`, `personnel.invitations.manage` |
| Élèves/familles | `students.read`, `students.manage`, `guardians.read`, `guardians.manage`, `admissions.read`, `admissions.manage`, `documents.read`, `documents.manage` |
| Pédagogie | `academic.grades.manage`, `academic.attendance.take`, `academic.courses.manage`, `academic.timetables.manage`, `academic.report_cards.manage` |
| Finances | `finance.cash.read`, `finance.cash.manage`, `finance.invoices.read`, `finance.invoices.manage`, `finance.payments.manage`, `finance.accounting.read` |
| Services | `library.read/manage`, `transport.read/manage`, `canteen.read/manage`, `inventory.read/manage`, `maintenance.read/manage`, `boarding.read/manage` |
| RH | `hr.records.read/manage`, `hr.payroll.read/manage` |
| Données sensibles | `student.health.read/manage`, `student.discipline.read/manage` |

Les permissions `*.manage` sont trop larges si une route regroupe plusieurs actions. Les opérations sensibles devront être subdivisées si nécessaire : lire, créer, modifier, archiver/supprimer, approuver, publier, rembourser, ouvrir/fermer une caisse, etc. Une permission inconnue ou non raccordée à une route ne doit pas être présentée comme fonctionnelle.

## 5. Processus d'habilitation supplémentaire

1. Le Directeur consulte le catalogue des droits disponibles dans son profil.
2. Il soumet une demande avec le module, les actions demandées, la justification et, si pertinent, une durée.
3. Un administrateur autorisé de l'établissement examine la demande.
4. L'administrateur accorde ou refuse chaque droit demandé ; l'attribution enregistre l'identité du décideur, la date, le motif et l'éventuelle échéance.
5. Le serveur vérifie l'état actif, l'établissement, le compte lié, la permission et son éventuelle expiration à chaque action.
6. L'administrateur peut révoquer le droit ; la révocation prend effet immédiatement.
7. Le Directeur peut consulter l'historique des demandes, décisions, attributions et révocations.

**Séparation de fonctions :** le Directeur ne peut pas s'accorder lui-même une habilitation supplémentaire. Le compte qui accorde les droits doit être un administrateur distinct et explicitement autorisé à gérer les habilitations. Si un établissement ne dispose pas de cet administrateur, un mécanisme de délégation contrôlé devra être défini ; aucun auto-octroi implicite ne sera ajouté.

## 6. Constats techniques confirmés dans la branche examinée

- `personnelPermissions` stocke l'établissement, la fiche du personnel, la permission et l'auteur de l'attribution, mais ne stocke actuellement ni état de demande, ni approbateur distinct, ni motif structuré, ni expiration/révocation.
- `POST /direction/personnel/:id/permissions` remplace directement toute la liste des permissions d'une fiche de personnel ; il ne représente pas un workflow de demande/approbation.
- **Constat initial résolu :** `requireOperationalPermission` n’accorde plus de passage général au rôle Direction ; seules les lectures standards explicitement listées et les habilitations actives ouvrent l’accès.
- **Constat initial résolu :** les modules opérationnels, pédagogiques, financiers et RH sont conditionnés par les habilitations actives dans la navigation Direction.
- **Constat initial à surveiller :** les routes de création de devoirs ont été raccordées à `academic.assignments.manage` pour Direction, tout en conservant le flux professeur ; les tests doivent confirmer le refus sans habilitation.
- Les composants de cours et d'évaluations doivent être examinés action par action ; la présence d'un rôle dans un écran ne prouve pas à elle seule l'autorisation serveur.
- **Constat initial résolu sur les routes identifiées :** les actions pédagogiques Direction sont désormais raccordées à des permissions dédiées ; les tests d’intégration et l’audit final doivent confirmer l’absence de route non protégée.
- Les routes de personnel et plusieurs écrans de gestion utilisent `requireRole(['DIRECTION'])` ; elles nécessitent une analyse distincte pour séparer supervision, administration du personnel et accès aux documents sensibles.

## 7. Plan d'implémentation après validation de la matrice

1. Définir le catalogue canonique des permissions avec description, actions, sensibilité et propriétaire métier.
2. Définir le socle Direction et le fournir à la création du compte sans lui attribuer de droits opérationnels supplémentaires.
3. Créer un modèle de demandes et décisions d'habilitation, ou faire évoluer le modèle existant avec migration réversible et contraintes tenant.
4. Ajouter l'écran Administration du profil du Directeur pour les demandes, décisions, attributions actives et révocations.
5. Remplacer les exceptions automatiques Direction par des vérifications de permissions serveur.
6. Raccorder chaque permission à la bonne route et à la bonne action ; refuser par défaut les droits absents, expirés ou révoqués.
7. Filtrer le menu et protéger aussi le dispatch des écrans.
8. Ajouter les tests positifs et négatifs : Directeur sans droit, Directeur avec droit accordé, droit révoqué/expiré, compte non lié, administrateur non autorisé, et isolation entre deux établissements.
9. Vérifier les journaux d'audit, les données sensibles et les régressions pour les autres rôles.

## 8. Garde-fous de livraison

- Ne pas fusionner la branche du portail public.
- Ne pas modifier la production ni déclencher de déploiement.
- Ne pas élargir les accès des autres rôles par effet de bord.
- Ne pas supprimer les contrôles tenant, session, propriété d'objet et permissions existants.
- Ne pas considérer cette matrice comme une validation métier finale : elle sert de base d'implémentation et les droits standards exacts devront être confirmés avec les responsabilités réelles de l'établissement.

## 9. État de mise en œuvre — 23 décembre 2026

La branche de travail isolée `feat/direction-permissions-governance` contient maintenant les changements suivants :

- Le menu standard de la Direction comprend le tableau de bord, le profil, la sécurité, les habilitations supplémentaires, l’annuaire du personnel, les dossiers élèves et familles en lecture, les documents scolaires, les alertes, l’assistance et l’audit.
- Les actions opérationnelles contrôlées par `requireOperationalPermission` ne bénéficient plus d'un contournement général du rôle `DIRECTION`.
- La consultation standard des élèves et des parents est conservée pour les permissions de lecture dédiées.
- Les plans de soutien individuel utilisent désormais des permissions distinctes `student.support.read` et `student.support.manage`.
- Les routes financières exigent une habilitation explicite pour la Direction.
- Des tests d'intégration ont été ajoutés pour vérifier la séparation entre lecture de supervision et opérations.

**Workflow :** le processus de demande, décision par un administrateur distinct, attribution limitée dans le temps, révocation et historique est implémenté. Les écrans Direction et Administration sont raccordés aux API correspondantes.

**Validation en cours :** les migrations et contrôles de dépendances/licences ont passé une exécution CI précédente. Le typecheck, les tests et les builds du dernier commit doivent encore être confirmés dans GitHub Actions. Aucun merge ni déploiement n'a été effectué dans le cadre de cette branche de travail.

## 10. Workflow d’habilitation supplémentaire — implémentation

La branche contient maintenant une première implémentation serveur du cycle de vie :

- `POST /api/direction/permission-requests` : le Directeur connecté demande une permission pour sa propre fiche de personnel active, avec un motif obligatoire.
- `GET /api/direction/permission-requests` : le Directeur consulte uniquement ses propres demandes.
- `GET /api/administration/direction-permission-requests` : le rôle Administration consulte les demandes de son établissement.
- `POST /api/administration/direction-permission-requests/:requestId/decision` : un compte Administration distinct approuve ou refuse. L’approbation crée une attribution datée, par défaut pour 90 jours, avec une limite de 365 jours.
- `POST /api/administration/direction-permission-requests/:requestId/revoke` : l’Administration révoque l’attribution exacte créée par la demande.
- L’attribution directe historique reste disponible pour les autres fiches de personnel, mais elle refuse toute modification des habilitations du compte Direction lui-même.
- Les contrôles serveur ignorent désormais les permissions révoquées ou expirées.
- Le téléversement de documents par la Direction exige une habilitation explicite ; la lecture des répertoires scolaires de base reste distincte des opérations d’écriture.

Les migrations additives `0040_direction_permission_requests.sql`, `0041_backfill_direction_personnel_profiles.sql` et `0042_revoke_unapproved_director_grants.sql` ajoutent le workflow, garantissent une fiche liée aux comptes Direction actifs et révoquent les anciens droits directs non approuvés.

### Tests ajoutés

Le test d’intégration couvre la demande par le Directeur, le refus de l’auto-attribution, l’approbation par un autre compte Administration, l’accès après approbation et le refus après révocation.

**À valider avant toute intégration :** les migrations 0040 et 0041 ont passé la validation de chaîne PostgreSQL 16 isolée ; le typecheck complet est réussi. Les tests d’intégration et les builds sont encore en cours. Aucun merge ni déploiement de production n’est autorisé par ces changements.

## 11. Séparation supervision / exécution pédagogique

Les contrôles d’écriture pédagogiques ont été raccordés à des habilitations explicites pour la Direction :

- Structure scolaire (classes et matières) : `academic.structure.manage`.
- Création de personnel enseignant par l’API dédiée : `personnel.create`.
- Référentiels de compétences : `academic.competencies.manage`.
- Évaluations de compétences : `academic.competencies.evaluate`.
- Saisie de présence : `academic.attendance.take`.
- Emploi du temps : `academic.timetables.manage`.
- Évaluations : `academic.assessments.manage`.
- Notes : `academic.grades.manage`.
- Cours, séances virtuelles et leçons : `academic.courses.manage`.
- Devoirs et travaux : `academic.assignments.manage`.
- Génération des bulletins : `academic.report_cards.manage`.

Les professeurs conservent leur flux pédagogique actuel. La Direction ne reçoit aucune de ces habilitations par défaut. Le contexte financier et le téléversement de documents exigent également une permission explicite.

Des tests de refus ont été ajoutés pour la création de devoirs, la saisie des présences, la création de cours et la consultation du contexte financier sans habilitation.

## 12. Données RH confidentielles

Le répertoire du personnel est disponible en lecture de supervision. Les relations confidentielles ne sont plus renvoyées par défaut dans le détail d’un dossier :

- Documents RH : `personnel.documents.read` / `personnel.documents.manage`.
- Historique administratif : `personnel.history.read`.
- Habilitations attribuées : `personnel.permissions.read`.

Les routes de consultation, téléchargement et téléversement correspondantes vérifient ces permissions côté serveur. Le Directeur peut demander les habilitations concernées, mais elles ne sont pas incluses dans son accès initial.

Les documents scolaires suivent également cette séparation : les listes et téléchargements masquent les documents médicaux et disciplinaires sans l’habilitation correspondante ; le téléversement de ces catégories exige le droit de gestion correspondant. L’Administration ne reçoit pas d’accès global à ces catégories sensibles. Les annonces scolaires exigent `notifications.manage` pour leur publication.

La participation d’un Directeur à une classe virtuelle (entrée/sortie de séance) exige désormais `academic.courses.manage` ; les élèves et professeurs conservent leur flux habituel.

Les lectures académiques de supervision sont séparées des opérations pédagogiques : la Direction conserve par défaut la consultation des cours, devoirs publiés, évaluations, notes, bulletins et du planning général. La consultation des référentiels de compétences, des présences détaillées et des présences de classes virtuelles demande une habilitation de lecture distincte. La création, la notation, la publication, la prise de présence et la gestion des cours restent soumises aux permissions de gestion correspondantes.

## 13. Interface et navigation selon les habilitations

L’interface Direction est maintenant raccordée aux droits actifs :

- Le Directeur voit par défaut les dossiers des élèves, les parents/tuteurs et les documents scolaires en consultation ; les actions d’écriture sont masquées sans permission de gestion.
- L’espace Personnel reste disponible en consultation pour la supervision. La création, la suspension/réactivation, la liaison de comptes, les invitations et la gestion des habilitations exigent chacune un droit explicite ; les actions non autorisées sont masquées dans l’interface et bloquées par l’API.
- Les modules opérationnels, financiers, RH et pédagogiques apparaissent dans la navigation après attribution de leur permission de lecture.
- Les contrôles de création, modification, saisie et publication sont conditionnés par les permissions de gestion correspondantes.
- Dans l’annuaire du personnel, la création (`personnel.create`), la suspension/réactivation (`personnel.archive`), les invitations/liaisons (`personnel.invitations.manage`) et l’édition des habilitations (`personnel.permissions.read` + `personnel.permissions.manage`) sont masquées sans les droits correspondants ; les endpoints appliquent les mêmes contrôles.
- Les permissions expirées ou révoquées ne sont plus renvoyées par l’API utilisée par les interfaces.
- Après changement d’habilitation, la navigation recharge les droits lorsque l’utilisateur change d’espace.

L’Administration dispose de l’écran de revue des demandes ; la Direction dispose de l’écran de demande et de suivi.

## 14. Profil de personnel du Directeur

La demande d’habilitations supplémentaires dépend d’une fiche de personnel active liée au compte Direction.

- Lors de l’activation, le système rattache une fiche existante correspondant au matricule ou en crée une minimale dans la même transaction.
- Toute attribution directe préexistante sur cette fiche est révoquée lors de l’activation ; un Directeur doit soumettre une nouvelle demande et obtenir l’approbation de l’Administration.
- La migration `0042_revoke_unapproved_director_grants.sql` révoque aussi les anciens droits directs non approuvés des comptes Direction déjà actifs.
- Le lien d’un compte Direction ne peut pas être effectué par l’endpoint générique de liaison de personnel : il passe par son invitation d’activation.
- Une fiche suspendue ou archivée n’est pas remplacée par une nouvelle fiche active.
- La migration `0041_backfill_direction_personnel_profiles.sql` rattache les fiches existantes lorsque possible et crée les profils manquants pour les comptes Direction actifs.
- Aucun droit supplémentaire n’est attribué par cette création ; seuls les accès standards du rôle Direction s’appliquent.
