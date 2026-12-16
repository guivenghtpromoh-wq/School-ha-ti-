# CampusLink — GO 2 : phases 3 et 4

Date : 2026-12-16  
Dépôt : `guivenghtpromoh-wq/School-ha-ti-`  
Branche : `feat/campuslink-phases-9-10-dec-2026`  
Commit de code validé : `3a5a6ed7de43bea76b40757fbd4100d7d33a86de`

## Périmètre du GO 2

- Phase 3 : audit fonctionnel du réseau social, des parcours de publication, interactions, profils, recherche, collections, notifications et communautés.
- Phase 4 : identité visuelle CampusLink, thèmes clair/sombre, adaptation responsive et accessibilité de l'interface.

## Phase 3 — audit fonctionnel et corrections

### Inventaire vérifié

- L'interface réellement montée par l'application est `/campuslink/*`, rendue par `CampusLinkApp`.
- Le routeur serveur contient 92 déclarations de routes liées à CampusLink et aux fonctions sociales.
- La suite d'intégration couvre notamment : accès membre actif, création/lecture du fil, signalements, confidentialité des brouillons, quota Studio, abonnements, réactions, commentaires, collections, demandes de contact, conversations, communautés privées, fichiers de groupes et sondages.
- Les suites existantes contiennent des tests d'intégration pour les parcours sociaux de base et les communautés/sondages.

### Corrections réalisées

1. **Partage des publications et des Clips**
   - Ajout d'une action « Partager » dans le menu des publications et dans Campus Clips.
   - Utilisation de la feuille de partage native du navigateur lorsqu'elle existe.
   - Repli vers la copie du lien dans le presse-papiers ; si ce mécanisme n'est pas disponible, le lien est présenté pour copie manuelle.
   - Le partage est un lien direct vers la publication ; il ne crée pas de republication sociale ni de compteur de partages.

2. **Liens directs protégés**
   - Le lien utilise `/campuslink?post=<id>`.
   - Le fil accepte désormais `postId` et renvoie uniquement une publication active visible dans le périmètre de l'établissement du membre connecté.
   - Le filtrage du fil continue d'appliquer l'établissement, l'état actif et les règles de blocage.
   - Un test vérifie qu'un membre du même établissement ouvre le lien et qu'un compte d'un autre établissement ne reçoit aucune publication.

3. **Fiabilité des interactions**
   - Les réactions sont verrouillées pendant la requête pour éviter les clics concurrents qui désynchronisent les compteurs locaux.
   - Une erreur de pagination du calendrier ne supprime plus les événements déjà chargés.
   - Une recherche en échec efface les anciens résultats pour ne pas présenter des résultats périmés comme s'ils correspondaient à la nouvelle requête.

4. **Tests de contrôle des publications**
   - Ajout d'un test d'édition et de suppression : seul l'auteur peut modifier ou retirer sa publication.
   - Nettoyage physique du post temporaire dans le teardown du test, car la suppression applicative est une suppression logique et conserve la ligne pour l'historique.

### Limites fonctionnelles consignées

- Le partage ajouté est un partage de lien, pas une fonction de republication avec attribution, compteur ou fil de republications.
- Les Stories ne sont pas présentes dans l'interface active inspectée ; leur audit et leur éventuelle livraison restent dans la phase 7 (médias, Stories, Clips et Studio).
- La recherche de découverte présente des résultats multi-établissements dans certaines catégories. La politique précise de visibilité inter-établissements doit être confirmée et testée pendant la phase 8 sécurité/confidentialité ; aucune extension de visibilité n'est déclarée certifiée ici.
- Les tests d'intégration vérifient les API et les permissions simulées ; ils ne remplacent pas un essai complet avec des comptes réels de chaque rôle scolaire.

## Phase 4 — identité visuelle, responsive et accessibilité

### Corrections réalisées

1. Palette centralisée dans `CampusLinkDesignSystem.css` :
   - vert `#078C69` ;
   - jaune `#F1D000` ;
   - noir `#080C0D` ;
   - or `#D5A600` ;
   - blanc cassé `#F5F3E9`.
2. Logo SVG CampusLink aligné sur le vert, le jaune et l'or retenus.
3. Thème sombre complété pour davantage de surfaces, bordures, textes secondaires, champs et états d'avertissement ; les surfaces de lecture ne reposent plus uniquement sur quelques substitutions de couleurs.
4. Contraste amélioré pour plusieurs couleurs secondaires qui étaient insuffisantes sur fond clair ; les textes de marque et d'avertissement utilisent des tons plus lisibles.
5. Focus clavier visible renforcé pour boutons, liens et éléments `summary`.
6. Cibles de boutons portées à une hauteur minimale de 32 px.
7. Libellés accessibles ajoutés aux champs de recherche, publication, sondage, commentaire, événement, collection, mot de passe, récupération de clé et messagerie.
8. La feuille de style conserve la règle `prefers-reduced-motion` et les adaptations responsive déjà présentes dans les vues.

### Mesures statiques après corrections

- `CampusLinkApp.tsx` : environ 251 Ko de source.
- 161 éléments bouton dans l'interface active.
- 49 attributs `aria-label` dans le composant, contre 22 avant ce travail.
- Les boutons de navigation mobile, les vues en colonnes desktop et les contrôles de formulaire conservent les classes responsive existantes.

### Validations externes non réalisées

- Aucun screenshot navigateur réel mobile/desktop n'a été capturé dans ce travail GitHub ; la comparaison pixel par pixel avec les maquettes antérieures n'est donc pas certifiée.
- Aucun essai sur un appareil Android physique n'a été exécuté.
- Aucun audit automatisé axe/WCAG 2.2 AA n'a été exécuté. Les améliorations de contraste, focus et libellés sont des corrections ciblées, pas une certification d'accessibilité.
- Les tailles d'écran et le comportement tactile sont couverts par les règles CSS et classes responsive présentes, mais doivent encore être vérifiés sur appareils réels.

## Tests et CI

Sur le commit de code `3a5a6ed7de43bea76b40757fbd4100d7d33a86de` :

- TypeScript : réussi.
- Tests automatisés : réussis, 251 tests.
- Build frontend : réussi.
- Build Docker de production : réussi.
- Scan historique des secrets : réussi.
- Workflow CI push : [run 49698332014](https://github.com/guivenghtpromoh-wq/School-ha-ti-/actions/runs/49698332014).
- Workflow CI PR : [run 49698340102](https://github.com/guivenghtpromoh-wq/School-ha-ti-/actions/runs/49698340102).
- Scan de secrets : [run 49698332001](https://github.com/guivenghtpromoh-wq/School-ha-ti-/actions/runs/49698332001).

Un échec transitoire a été corrigé pendant le GO : le test d'édition/suppression laissait une publication logiquement supprimée référencer encore l'auteur. Le teardown supprime maintenant la ligne temporaire avant la suppression des utilisateurs. Les tests et les builds ont ensuite réussi sur le commit indiqué ci-dessus.

## État du GO 2

- Phase 3 : corrections fonctionnelles et tests ciblés réalisés.
- Phase 4 : corrections de thème, contraste, focus, cibles et libellés réalisées.
- Les validations externes listées ci-dessus restent explicitement en attente et ne sont pas marquées réussies.
- PR #68 reste ouverte en brouillon ; aucun merge et aucun déploiement n'ont été effectués.
