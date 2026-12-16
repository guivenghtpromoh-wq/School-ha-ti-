# CampusLink — GO 5 : phases 9 et 10
Date : 16 décembre 2026
Branche : `feat/campuslink-phases-9-10-dec-2026`
PR : #68 (ouverte, brouillon)

## Phase 9 — Performance, résilience et exploitation

### Corrections réalisées dans ce GO

1. **Vérification des vidéos stockées**
   - `verifyCampusLinkVideo` effectuait deux lectures S3 avec plages qui se chevauchaient (`bytes=0-15` puis `bytes=0-63`).
   - La vérification utilise maintenant une seule lecture bornée `bytes=0-63`, suffisante pour contrôler les signatures MP4 et WebM via `isCampusLinkVideoHeaderValid`.
   - Cela supprime une requête de lecture redondante par finalisation de vidéo. La validation du type, de la taille, de l'organisation et du propriétaire reste en place.

2. **Libération des ressources d'export vidéo**
   - Le montage local conserve la fermeture de l'AudioContext dans le bloc `finally`.
   - Les pistes de la MediaStream de sortie sont maintenant explicitement arrêtées dans ce même bloc, y compris après une erreur d'export.
   - Objectif : éviter de laisser actives les pistes de capture du canvas et audio après la fin du montage.

3. **Validation des chemins de stockage**
   - Des tests unitaires supplémentaires rejettent les clés vidéo qui contiennent des segments de traversée `..`, y compris lorsqu'ils apparaissent après un nom de fichier.
   - Les tests existants vérifient aussi le rattachement de l'objet au bon établissement et au bon utilisateur.

### Contrôles statiques et limites d'exploitation observés

- En production, le stockage S3 compatible est obligatoire ; le repli local n'est permis qu'en développement/test.
- Les liens de lecture S3 sont signés pour 300 secondes.
- Les tickets d'upload direct vidéo sont signés pour 600 secondes ; les tickets d'upload génériques utilisent 900 secondes.
- Les vidéos CampusLink sont limitées à 100 Mo et leur publication est précédée d'une vérification serveur HEAD et de signature de conteneur.
- Les Stories expirent après 24 heures. Le nettoyage des objets expirés est opportuniste, lors de la lecture du fil, par lots de 50 par établissement ; aucun job planifié de purge n'a été confirmé dans le dépôt.
- Les limiteurs de connexion/récupération et Story sont en mémoire et basés sur IP. Le code indique lui-même qu'un stockage partagé est nécessaire en déploiement multi-instance. La configuration d'un magasin partagé n'est pas confirmée ici.
- Le limiteur Story est de 12 publications par fenêtre de 15 minutes. Les limites de connexion, récupération et réinitialisation sont respectivement 10, 5 et 10 par fenêtre de 15 minutes.
- Les tests de charge, la mesure réelle du coût de stockage/bande passante, la vérification du cycle de vie du bucket et l'expiration effective des URL auprès du fournisseur ne sont pas exécutés dans cette phase.

## Phase 10 — Validation finale et préparation de release

### Matrice vérifiée dans le dépôt

- Les suites automatisées couvrent les parcours sociaux, les demandes de contact, les conversations, les communautés privées, les événements, les fichiers, les sondages, les Stories, les brouillons, les permissions et plusieurs scénarios inter-établissements.
- Les tests Stories incluent désormais les accès non authentifiés, les comptes plateforme, les comptes scolaires inactifs, l'accès média expiré et les rôles élève, parent, professeur et direction.
- Les tests de stockage vérifient les signatures MP4/WebM, les limites de taille, le propriétaire de l'objet et les chemins de stockage.
- Le workflow CI vérifie installation, génération de migration de test, TypeScript, tests, build frontend et build Docker.
- Le scan historique des secrets est exécuté séparément sur les branches et l'historique.

### Statut CI au moment de ce rapport

Le commit de code `d4826ba6aac2718c4f4e9ee07c985992f10acdff` est le HEAD examiné au moment de la rédaction :
- TypeScript : réussi sur le run `49708614185` ; les tests automatisés étaient encore en cours au dernier contrôle.
- Scan historique des secrets : réussi sur le run `49708614118`.
- La CI doit être vérifiée à nouveau sur le HEAD final après ajout de ce rapport. Aucun statut d'un SHA antérieur ne certifie un commit plus récent.

### Validations externes restant obligatoires avant une release publique

- Test sur appareil Android physique, y compris appareil à mémoire limitée, capture caméra, lecture, montage et upload.
- Captures réelles mobile/desktop et comparaison aux maquettes approuvées.
- Test automatisé et manuel d'accessibilité WCAG 2.2 AA.
- Test de charge API/base de données et mesure des performances avec volumes représentatifs.
- Vérification des URL signées, des permissions du bucket, des suppressions et de la rétention sur le fournisseur de stockage réel.
- Configuration d'un rate limiter partagé avant un déploiement multi-instance.
- Vérification des sauvegardes, restauration et procédure de rollback.
- Revue cryptographique indépendante : le mécanisme E2EE ne possède pas de forward secrecy ni de signature d'identité indépendante et ne doit pas être présenté comme certifié.
- Validation des règles de confidentialité et de protection des mineurs par les responsables compétents.
- Revue indépendante du code et des risques résiduels.

## Décision de release

**CampusLink n'est pas déclaré prêt pour une mise en production certifiée.** Les validations externes listées ci-dessus restent bloquantes. La réussite de la CI ne les remplace pas.

Aucun merge, aucune migration de production, aucun changement de secrets/environnement et aucun déploiement n'ont été effectués. La PR #68 reste ouverte en brouillon.

## Critère de clôture du GO 5

Les corrections de code et le rapport des phases 9/10 sont poussés. Le GO 5 ne peut être déclaré validé côté dépôt qu'après réussite de TypeScript, de la suite de tests, du build frontend, du build Docker et du scan de secrets sur le SHA exact qui contient ce rapport. Les validations externes restent explicitement non réalisées et empêchent une certification de release.
