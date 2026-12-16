# CampusLink — Phase 10 : validation finale et préparation de mise en production
Date : 2026-12-16
Branche : `feat/campuslink-phases-9-10-dec-2026`

## État du produit par phase
| Phase | Périmètre | État démontrable |
|---|---|---|
| 1 | Audit UX et recherche | Audit et registre de recherche documentés |
| 2 | Architecture fonctionnelle et technique | Architecture cible documentée |
| 3 | Identité visuelle et design system | Implémentation à comparer au mockup de référence ; contrôle visuel manuel requis |
| 4 | Réseau social de base | Fil, profils, découverte, publications et interactions existants ; tests visuels et fonctionnels complets requis |
| 5 | Communication | Demandes de contact et règles de conversation directe implémentées ; CI sur le lot précédent réussie |
| 6 | Communautés et événements | Fonctions existantes auditées et conservées ; parcours inter-tenant à tester |
| 7 | Multimédia et Studio | Studio et éditeur existants ; réorganisation des clips ajoutée ; test Android physique requis |
| 8 | Collaboration éducative | Groupes, fichiers et événements conservés ; fonctions de projet avancées non livrées |
| 9 | Sécurité, confidentialité et performances | Audit statique et matrice de contrôle documentés ; pentest/charge/revue crypto non réalisés |
| 10 | Validation et release readiness | Checklist de release définie ; aucune autorisation de déploiement ni release finale |

## Vérifications CI disponibles
Le workflow `.github/workflows/ci.yml` exécute :
- installation reproductible `npm ci`,
- génération du schéma de migration de test,
- vérification TypeScript `npm run typecheck`,
- tests automatisés `npm test`,
- build frontend `npm run build`,
- build Docker du conteneur persistant.

Vérifications observées sur les commits exacts :
- Phases 5/6 (`444e85553332e19ede0491e19c96e8ea7b6f2a1d`) : run `49682596844`, toutes les étapes du job `verify` terminées avec succès.
- Phases 7/8 (`be818ba6e4e3709f0e4bf805e6267387ddfef1f9`) : run `49683413656`, toutes les étapes du job `verify` terminées avec succès.
- Phases 9/10 (`76ec2fc4383bf5414d67a26c36f617fa513f5725`) : run `49683487770`, toutes les étapes du job `verify` terminées avec succès.

Le contrôle séparé `Historical secret scan (read-only)` du commit phases 9/10 (`49683487726`) est encore indiqué `pending` et ne possède pas de job retourné au moment de cette vérification. Les succès CI ne remplacent pas les tests Android, l'audit cryptographique, les tests de charge ni la validation de confidentialité.

## Checklist avant ouverture publique
- [ ] CI verte sur le commit exact proposé.
- [ ] Revue de code par une autre personne ; aucune fusion automatique.
- [ ] Tests d'accès inter-établissements et des rôles élève/parent/professeur/direction.
- [ ] Tests de blocage, signalement, suppression, export et rétention des données.
- [ ] Revue cryptographique indépendante avant toute revendication E2EE.
- [ ] Test des médias et téléversements sur Android bas/moyen/haut de gamme.
- [ ] Vérification du rendu du design par comparaison au mockup approuvé.
- [ ] Test clavier, lecteur d'écran, contraste et tailles d'écran.
- [ ] Test charge/API/DB et coûts stockage/bande passante.
- [ ] Vérification des variables d'environnement et secrets côté serveur uniquement.
- [ ] Vérification des sauvegardes et procédure de restauration.
- [ ] Plan de migration réversible, sauvegarde préalable et procédure de rollback.
- [ ] Validation des règles de confidentialité et de protection des mineurs par l'établissement.
- [ ] Démonstration en environnement de préproduction avec données synthétiques explicitement marquées, jamais sur les données réelles.
- [ ] Autorisation explicite du propriétaire avant merge et déploiement.


## Contrôles globaux complémentaires — HEAD courant
Les corrections de sécurité et tests suivants ont été ajoutés après les entrées historiques ci-dessus :
- Fil, annuaire, profils, abonnements, blocages, réactions, commentaires, sondages, signalements et lecture vidéo limités à l'établissement de l'utilisateur.
- Communautés privées, demandes d'adhésion et fichiers privés protégés par organisation et adhésion ; les groupes publics demeurent explicitement inter-établissements.
- Groupes de messagerie chiffrée limités à des membres du même établissement, y compris lors de l'ajout de participants.
- Demandes réciproques et conversations directes simultanées couvertes par contraintes/transactions ; traitement concurrent des signalements protégé.
- Quota de 30 brouillons sauvegardés sérialisé en transaction ; annuaire optimisé pour réduire les requêtes répétées.
- Tests ajoutés pour l'isolation inter-établissements, fichiers privés et révocation après départ, vidéos, modération, quotas de brouillons, chiffrement client et création de groupes mixtes refusée.
- Empreintes E2EE SHA-256 complètes et acceptation explicite de première clé. Le protocole reste non certifié : pas de forward secrecy ni de signature d'identité indépendante, et aucune revue crypto tierce.
- Le PDF de charte graphique est disponible, mais aucune maquette écran de référence ni capture réelle de l'application Android n'est présente dans les fichiers accessibles. Le test visuel sur appareil et la comparaison pixel à pixel restent non exécutés.
- Aucun test de charge, de coût réel de stockage, de durée effective des URL signées, ni de test physique Android n'a été exécuté.

Le workflow de sécurité et la CI doivent être vérifiés sur le HEAD exact après le dernier commit documentaire. Les statuts de commits antérieurs ne certifient pas ce HEAD.

## Décision de release
**NON PRÊT POUR UNE MISE EN PRODUCTION CERTIFIÉE à ce stade.**
La base fonctionnelle est présente, mais plusieurs validations exigent des environnements, des comptes de test et des appareils physiques non disponibles dans cet audit. Les fonctions avancées listées comme non livrées ne doivent pas être présentées comme disponibles.

Aucune migration de production, aucun merge, aucune modification de secrets ou variable d'environnement, et aucun déploiement n'a été effectué dans cette phase.

## Suivi après corrections de l'audit global
- Commit de correction des contrôles de demandes de contact : `57b12bee71d35d7ee19210f638dd0060c8ba67d7`. La vérification TypeScript a réussi sur ce commit ; le workflow CI `49684600006` était encore en cours d'exécution au dernier contrôle. Le scan historique des secrets `49684600000` a réussi sur ce commit.
- Un test d'intégration couvrant l'envoi/réception/acceptation d'une demande et la création répétée d'une conversation directe a ensuite été ajouté au commit `cc0935919741debb7fe6679c6edbc501b51321fb`.
- Le présent suivi documentaire est au commit `ad9111e10f9cb215c686906708a654ca68c889ce`. Au moment du contrôle, aucun résultat CI n'était encore associé à ce HEAD exact. Les résultats du commit précédent ne certifient donc ni ce test ajouté ensuite, ni le HEAD actuel.
- Conséquence : la validation CI finale et le scan des secrets doivent être relancés ou observés sur le HEAD exact avant de considérer cette phase validée.
- Le test inter-établissements a été ajouté ensuite dans le commit `5b66e3c20029bc26c8c57f3ba43562a7fde1516b`. Le HEAD de la branche évolue encore ; ne pas réutiliser les statuts CI des commits antérieurs comme preuve de validation de ce test.
