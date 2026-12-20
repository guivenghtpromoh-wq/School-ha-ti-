# Accessibilité — objectif WCAG 2.2 AA

## Contrastes mesurés (testés automatiquement dans `tests/unit/messages_ui.test.ts`, seuil 4,5:1)

| Paire | Clair | Sombre | AMOLED |
|---|---|---|---|
| Texte secondaire / surface | #667781 sur #FFF : 4,65 | 5,72 | ≥ 4,72 |
| Texte secondaire / fond groupé | #54656F sur #F7F7F5 : ≥ 4,5 | 6,10 | ≥ 4,72 |
| Texte d’action | #0E7A6E : 5,21 | #00A884 : 5,77 | ≥ 4,72 |
| Heure bulle entrante | #54656F : 6,06 | 4,68 | ≥ 4,72 |
| Heure bulle sortante | #54656F sur #D9FDD3 : 5,46 | #B5CCC7 sur #005C4B : 4,72 | ≥ 4,72 |

## Clavier et focus

- Lien d’évitement « Aller au contenu », ordre de tabulation logique, anneau de focus visible (`:focus-visible`) sur toutes les commandes.
- Échap ferme menus, feuilles, panneaux et revient en arrière.
- Menu contextuel des messages accessible au clavier (touche Menu / Maj+F10) en plus de l’appui long.
- Pendant un appel, le reste de l’interface est rendu `inert`.

## Lecteurs d’écran

- Rôles et libellés : `navigation`, `tablist`/`tab` avec `aria-selected`, `log` + `aria-live="polite"` pour les nouveaux messages, `dialog` + `aria-modal` pour feuilles et appels, `switch` avec `aria-checked`.
- Lignes de conversation annoncées en une phrase (nom, aperçu, heure, nombre de non-lus, épinglé, sourdine).
- Icônes décoratives masquées ; icônes porteuses de sens libellées en français ou créole.
- Titre du document mis à jour avec le nombre de non-lus.

## Cibles et lisibilité

Cibles ≥ 44 × 44 px (WCAG 2.5.8) ; taille du texte 85–140 % ; mode contraste renforcé ; réduction de transparence ; réduction des animations (réglage et `prefers-reduced-motion`) ; aucune information transmise par la couleur seule (coches + libellés, étiquettes texte des dépendances).
