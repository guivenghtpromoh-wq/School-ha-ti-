# CampusLink — plan des 10 phases restantes
Date : 2026-12-15
Dépôt : `guivenghtpromoh-wq/School-ha-ti-`
Branche de travail : `feat/campuslink-phases-9-10-dec-2026`
Référence de départ : `d6cc87ba5fe748986332bdc6bba2dd7cff06db72`

## Règle d'exécution
Le travail restant est réparti en dix phases, exécutées par groupes de deux phases à chaque GO : GO 1 = phases 1–2, GO 2 = phases 3–4, GO 3 = phases 5–6, GO 4 = phases 7–8 et GO 5 = phases 9–10. Chaque GO doit clôturer ses deux phases, effectuer les tests complets et corriger les échecs avant de s'arrêter. Le GO suivant ne commence qu'après clôture du groupe courant. La phase n'est close que lorsque son périmètre, ses corrections, ses tests et ses preuves sont enregistrés. Aucun résultat ancien ne certifie un nouveau SHA. À chaque clôture de phase, exécuter les tests pertinents puis la suite complète disponible, typecheck, build frontend, build Docker et scan de secrets sur le SHA exact. Si une vérification échoue, corriger et recommencer jusqu'à obtenir un résultat vérifiable ou documenter précisément un blocage externe impossible à lever dans le dépôt.

Aucune fusion de PR, migration de production, modification de secrets, ni aucun déploiement n'est autorisé sans demande explicite du propriétaire.

## État initial vérifié
- PR #64, #65, #66, #67 et #68 sont ouvertes et en brouillon ; aucune n'est fusionnée.
- Les HEAD vérifiés des PR #64 à #67 ont une CI et un scan de secrets réussis sur leurs SHA respectifs.
- PR #68 est au SHA `d6cc87ba5fe748986332bdc6bba2dd7cff06db72`.
- Sur ce SHA, le scan de secrets est réussi. Le job CI `verify` échoue pendant les tests automatisés : 241 réussis, 9 échoués sur 250, dans `tests/integration/campuslink_core_social.test.ts`. Le hook `afterAll` de ce fichier dépasse également son délai. TypeScript réussit ; le build frontend et le build Docker sont ignorés après l'échec des tests.
- Le changement précédent du test de quota a réduit la concurrence HTTP de 35 à 6 requêtes, mais n'a pas suffi : le run sur le SHA courant montre encore neuf tests en dépassement de 5 secondes. Il ne faut pas augmenter arbitrairement tous les délais pour masquer la cause.
- Le test de nettoyage FK de `campuslink_groups_polls.test.ts` a été corrigé pour supprimer les journaux d'audit avant les utilisateurs ; la CI courante n'atteint toutefois pas une conclusion verte de bout en bout.
- Le document de release existant reconnaît des validations non exécutées : appareil Android physique, comparaison visuelle avec les maquettes, test de charge, coûts et expiration réelle du stockage, revue cryptographique indépendante, politique de confidentialité des mineurs, sauvegarde/restauration et rollback.
- E2EE ne doit pas être présenté comme certifié : forward secrecy, preuve indépendante d'identité et audit cryptographique externe manquent.
- Les fonctionnalités avancées de collaboration éducative ne sont pas toutes livrées ; elles ne doivent pas être annoncées comme disponibles sans preuve dans le code et les tests.

## Progression vérifiée au 2026-12-16

- GO 1 (phases 1–2) : clôturé sur le commit `3f54f8ff16a569a11135aa0449380b643fa24755`. TypeScript, 250 tests, build frontend, build Docker et scan de secrets réussis sur le SHA exact.
- GO 2 (phases 3–4) : clôturé sur le commit final `7f1a44bffa966f29636d4879635311e5eb4c63f5`. TypeScript, 251 tests, build frontend, build Docker et scan de secrets réussis sur le commit de code `3a5a6ed7de43bea76b40757fbd4100d7d33a86de`, puis CI complète et scan de secrets réussis sur le commit documentaire `7f1a44bffa966f29636d4879635311e5eb4c63f5`. Rapport : `docs/CAMPUSLINK_GO2_PHASES_3_4_2026-12-16.md`.
- Aucun merge et aucun déploiement ne sont autorisés sans instruction explicite.
- La comparaison pixel/visuelle avec les références et les essais sur appareil Android réel restent des validations externes non réalisées ; elles ne sont pas déclarées réussies.

## Inventaire du travail restant et découpage

### Phase 1 — Audit global et plan de clôture
- Inventorier les PR, branches, HEAD, changements et résultats CI exacts.
- Distinguer les fonctionnalités réellement présentes, partiellement présentes, absentes et non vérifiées.
- Recenser les blocages techniques, sécurité, UX, mobile, accessibilité, exploitation et conformité.
- Établir les critères de clôture et l'ordre de travail des neuf phases suivantes.
- Livrable : ce document, qui sert de référence et interdit de confondre code présent, test passé et fonctionnalité certifiée.

### Phase 2 — Fiabilité CI et qualité de code
- Diagnostiquer les neuf timeouts et le timeout de nettoyage du fichier core social ; mesurer les étapes, requêtes, setup/teardown et connexions.
- Corriger la cause racine sans désactiver les assertions ni augmenter globalement les délais sans justification.
- Exécuter les deux suites d'intégration isolément, puis toute la suite.
- Vérifier le nettoyage complet des données de test et l'absence de pollution entre suites.
- Obtenir sur le SHA final : typecheck, tests, build frontend, build Docker et scan de secrets réussis.

### Phase 3 — Audit fonctionnel exhaustif du réseau social
- Parcourir chaque écran et chaque route : fil, publications texte/média/sondage, réactions, commentaires, partages, favoris/collections, hashtags, recherche, profils, abonnements, blocages, signalements et notifications.
- Vérifier pagination, états vide/chargement/erreur, validation, doublons, actions annulées et retours utilisateur.
- Supprimer ou compléter tout bouton mort, lien fictif, compteur inventé ou action qui ne persiste pas.
- Vérifier les parcours réels sur mobile et web.

### Phase 4 — Identité visuelle, responsive et accessibilité
- Comparer l'interface réelle aux références visuelles fournies ; obtenir des captures réelles des vues mobile et desktop.
- Appliquer la palette CampusLink validée : vert #078C69, jaune #F1D000, noir #080C0D, or #D5A600 et blanc cassé #F5F3E9 ; thèmes clair et sombre cohérents.
- Corriger navigation, hiérarchie, densité, typographie, formulaires, composants et états.
- Vérifier WCAG 2.2 AA, clavier, focus, lecteurs d'écran, contraste et tailles d'écran.
- Ne pas remplacer les références par un template générique.

### Phase 5 — Messagerie et relations
- Valider recherche de membres autorisés, demande de contact, acceptation/refus, blocage, conversation directe et groupes.
- Vérifier les courses concurrentes, l'idempotence, l'appartenance à une conversation, les pièces jointes et les notifications.
- Tester les limites d'établissement et l'absence d'accès avant acceptation.
- Réviser les promesses E2EE ; ne revendiquer aucune certification sans audit spécialisé.

### Phase 6 — Communautés, événements et collaboration éducative
- Finaliser communautés publiques/privées, demandes d'adhésion, membres, rôles, événements, invitations, calendrier et fichiers.
- Vérifier droits de création, modification, suppression, téléchargement et révocation après départ.
- Définir et tester les fonctions de collaboration éducative manquantes : projets, tâches, ressources et travail de groupe, uniquement si validées par le périmètre produit.
- Confirmer explicitement la règle inter-établissements des communautés publiques ; toutes les ressources privées restent protégées.

### Phase 7 — Médias, Stories, Clips et Studio
- Vérifier photos, vidéos, Stories, Clips, éditeur, brouillons, bibliothèque, publication, suppression et lecture.
- Tester les formats, signatures réelles, tailles, quotas, stockage, URL signées, reprise/échec d'upload et suppression des objets.
- Tester MediaRecorder, ObjectURL, mémoire et performances sur plusieurs appareils Android réels.
- Afficher clairement les limites des navigateurs et appareils.

### Phase 8 — Sécurité, confidentialité et administration
- Tester toutes les routes avec comptes non connectés, inactifs, élève, parent, professeur, directeur, responsable autorisé, membre d'un autre établissement et administrateur plateforme.
- Vérifier que le serveur déduit identité, rôle et organisation de la session fiable ; aucune autorité issue du client.
- Vérifier isolation des données scolaires et sociales, absence de fuite de notes, matricules, coordonnées, dossiers et documents.
- Finaliser modération, audit logs, rate limits, révocation de sessions, export/suppression/rétention et traitement des abus.
- Faire valider les règles concernant les mineurs par les responsables compétents.

### Phase 9 — Performance, résilience et exploitation
- Mesurer API, base, pagination, index, temps de réponse, charge concurrente, mémoire et bande passante avec volumes documentés.
- Vérifier stockage réel, limites et coût, sauvegardes, restauration, journaux, alertes et gestion des erreurs.
- Vérifier migrations réversibles, compatibilité des schémas, variables d'environnement et secrets côté serveur.
- Tester panne réseau, reprise, timeout, données partielles et indisponibilité d'un fournisseur.

### Phase 10 — Validation finale et préparation de release
- Rejouer la matrice complète des parcours et des rôles sur un environnement de test contrôlé avec données synthétiques clairement identifiées.
- Obtenir captures, résultats CI, rapports de sécurité, mesures de performance et preuves d'accessibilité.
- Faire une revue indépendante du code et des risques résiduels.
- Publier un rapport final séparant réussi, échoué, non testé et bloqué.
- Ne fusionner ou déployer qu'après autorisation explicite du propriétaire.

## Critères de clôture communs à chaque phase
1. Tous les éléments du périmètre sont examinés ; aucun élément n'est déclaré terminé sans preuve.
2. Les changements sont commis sur la branche de travail appropriée et liés à un SHA exact.
3. Les tests ciblés puis la suite complète sont exécutés ; les échecs sont corrigés et rejoués.
4. TypeScript, build frontend, build Docker et scan de secrets sont vérifiés sur le SHA final lorsque le workflow les prévoit.
5. Les limites externes (appareil physique, comptes, accès fournisseur, revue tierce, validation juridique) sont explicitement notées comme bloquantes et jamais marquées réussies.
6. Le rapport de phase contient fichiers concernés, changements, commandes/jobs, résultats et liens GitHub.

## Clôture de la phase 1
La phase 1 est terminée lorsque cet inventaire et ce plan sont enregistrés sur la branche de travail, que les PR et statuts CI des commits de départ sont vérifiés, et que les blocages initiaux sont explicitement consignés. La phase 2 ne commence qu'au GO suivant.


- GO 3 (phases 5–6) : clôturé au niveau des parcours automatisés couverts. Le commit de code `6e072159ed35f1f8d3429a95d3be6eb47459783a` passe TypeScript, 254 tests sur 30 fichiers, build frontend, build Docker et scan de secrets. CI push : run `49704817383` ; CI PR : run `49704825256` ; scans de secrets push/PR réussis : runs `49704817386` et `49704825078`. Rapport : `docs/CAMPUSLINK_GO3_PHASES_5_6_2026-12-16.md`. Les tests nouveaux couvrent le cycle de contact, l'ouverture des conversations, les rôles des groupes de messagerie, l'adhésion privée, les événements et les RSVP. Les appels sur appareils réels, l'audit cryptographique indépendant, la règle de visibilité inter-établissements et les fonctions avancées de projets/tâches restent non certifiés.
