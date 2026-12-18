# Phase 8 — Mobile et accessibilité

## Branche et point de départ

- Branche : `feat/school-haiti-phase8-mobile-accessibility`
- Base : commit phase 7 `528e76f48bb30f6165a042fa3dbb9cb5282e58a5`
- Périmètre de référence : Lot 8 du document Audit Ultime V0 à V8.

## Audit initial — constats confirmés

1. L'application possède déjà des règles responsive, des zones de navigation mobile et des styles de focus visibles, mais leur couverture réelle doit être vérifiée écran par écran.
2. La classe partagée `.mobile-action` avait une hauteur minimale de 46 px ; elle doit atteindre 48 px pour la cible tactile interne.
3. Le fournisseur de langue lisait et écrivait directement dans `localStorage` sans gérer les environnements où le stockage est indisponible. Une valeur persistée non reconnue pouvait aussi être acceptée.
4. Le document HTML déclare la langue française, mais la préférence d'interface est dynamique. Le document doit suivre la langue choisie.
5. Un service worker dédié à CampusLink existe. Aucun service worker global de l'application n'a été trouvé dans les fichiers publics consultés. Ne pas mettre en cache les réponses API privées, les données scolaires, les documents, les messages ou les données E2EE.
6. La recette Android réelle, les essais sur réseau instable, l'accessibilité WCAG 2.2 AA et les parcours PDF/fichiers doivent être documentés avec preuves. La CI seule ne suffit pas à les valider.

## Travaux de cette première livraison

- Afficher un état réseau global, accessible aux lecteurs d'écran, en français et en créole haïtien.
- Ajouter un lien d'évitement clavier vers le contenu principal dans les espaces Direction/école et Super Admin.
- Porter les contrôles mobiles partagés et la navigation principale à 48 px minimum, avec prise en compte des zones de sécurité Android.
- Ne pas prétendre qu'une action hors ligne est sauvegardée ou mise en file d'attente.
- Rendre la lecture de la préférence linguistique tolérante aux restrictions du navigateur.
- Valider localement le type et la taille des documents avant conversion base64 ; la route JSON actuelle limite le corps à 3 Mio, donc le parcours d'upload standard est limité côté client à 2 Mio pour éviter un rejet HTTP après lecture du fichier. Un upload direct signé devra être validé séparément avant d'augmenter cette limite.
- Ajouter des tests unitaires pour les cas de stockage absent, invalide et inaccessible.

## Critères de sortie du lot

- Recette sur téléphone Android et réseau instable, avec résultats datés et commit associé.
- Parcours réseau interrompu/rétabli sans faux message de succès ni perte silencieuse d'une action.
- Français et créole vérifiés dans les écrans concernés, y compris les messages d'erreur.
- Contraste, zoom, taille du texte, focus, labels, navigation clavier et lecteur d'écran évalués selon WCAG 2.2 AA.
- PDF, téléchargement, aperçu, upload, interruption et reprise vérifiés sur appareil.
- Aucun cache hors ligne de données sensibles par défaut.
- Typecheck, tests, migrations, audits et builds réussis.

## Limites de l'audit initial

Cet audit initial n'est pas une certification WCAG, ni une recette Android. Les écrans et composants métier doivent être examinés et testés progressivement ; toute conformité doit être prouvée par des résultats reproductibles.
