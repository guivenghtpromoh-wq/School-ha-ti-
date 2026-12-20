# Système de design — School Haïti Messages

Source unique : `src/features/messages/theme/tokens.ts`, injecté en variables CSS `--shm-*` sur `.shm-root`. Les styles (`theme/messages.css`) sont scopés à `.shm-root` (reset `:where()` à spécificité nulle) et n’affectent pas le reste de School Haïti.

## Couleurs

| Rôle | Clair | Sombre | Noir pur (AMOLED) |
|---|---|---|---|
| Fond | #F7F7F5 | #0B141A | #000000 |
| Surface | #FFFFFF | #111B21 | #080808 |
| Surface élevée | #FFFFFF | #202C33 | #121212 |
| Séparateurs | #E9EDE9 | #2A3942 | #252525 |
| Marque / en-tête | #075E54 | #00A884 | #00A884 |
| Accent secondaire | #128C7E | #00A884 | #00A884 |
| Vert d’action | #25D366 | #25D366 | #25D366 |
| Texte | #111B21 | #E9EDEF | #FFFFFF |
| Texte secondaire | #667781 (sur fond gris : #54656F) | #8696A0 | #A0A0A0 |
| Bulle entrante | #FFFFFF | #202C33 | #1A1A1A |
| Bulle sortante | #D9FDD3 | #005C4B | #005C4B |
| Danger | #D93A3A | #F15C6D | #F15C6D |

Le vert #25D366 n’est jamais utilisé pour du texte sur fond clair (contraste insuffisant) : le texte d’action utilise #0E7A6E en clair. Mode « contraste renforcé » et mode « transparence réduite » disponibles (Accessibilité).

## Typographie

Inter puis pile système (`-apple-system`, SF Pro, Segoe UI, Roboto, Noto Sans). Grand titre 32/700 · titre de section 24/650 · en-tête 17/600 · nom 16/600 · message 16/400 · aperçu 14 · secondaire 13 · heure 12 · heure de bulle 11 · légende 12/500. Taille de texte réglable (85 % → 140 %) via `--shm-text-scale`, enregistrée par compte.

## Dimensions (grille de 4 px)

Marge mobile 16 · avatar de liste 52 · avatar d’en-tête 38 · avatar de statut 56 · profil 96 · appel 112 · boutons-icônes 44 (48 large) · recherche 44 · bouton principal 48 · ligne de conversation ≥ 76 · ligne de réglage ≥ 52 · en-tête 56 · barre de navigation 64 (largeur max 520) · rail 76 · panneau liste 380 · panneau infos 360 · contrôles d’appel 60.

Rayons : 6 · 10 · 14 · bulle 18 · champ de saisie 22 · modale 24 · navigation 32 · pilule.

## Liquid Glass

| Matériau | Flou | Opacité | Usage |
|---|---|---|---|
| Primary | 28 px | 0,82 | Barre de navigation flottante, en-têtes de conversation |
| Secondary | 18 px | 0,88 | Barres d’outils, compositeur, segmentés |
| Overlay | 24 px | 0,90 | Menus contextuels, feuilles, toasts |

Bordure fine + reflet supérieur (`--shm-glass-highlight`) + ombre douce. Repli automatique si `backdrop-filter` n’est pas supporté ou si « Réduire la transparence » est actif (opacité 0,97–0,98). Le verre est réservé aux commandes, menus, panneaux flottants et à la navigation — jamais aux listes ni aux bulles.

## Mouvement

Pression 100 ms · onglet 200 · menu 220 · ouverture de conversation 260 · nouveau message 180 · réaction 250 · modale 260. Courbes `standard`, `decelerate`, `accelerate`, ressort léger (≈ 4 % de dépassement). `prefers-reduced-motion` ou réglage « Réduire les animations » → fondus courts uniquement. Pas de halos, pulsations ni effets décoratifs. Vibration légère (si disponible et non désactivée) sur appui long.

## Responsive

| Plage | Mode | Mise en page |
|---|---|---|
| 320–479 | `compact` | Une page, barre Liquid Glass flottante, pile par onglet |
| 480–767 | `wide-compact` | Idem, contenus centrés plus larges |
| 768–1023 | `split` | Liste (380) + détail ; barre flottante |
| 1024–1279 | `desktop` | Rail latéral + liste + détail |
| 1280+ | `desktop-wide` | Rail + liste + conversation + panneau infos (360) |

Zones sûres iOS (`env(safe-area-inset-*)`) respectées ; hauteur `100dvh`.

## Navigation

Cinq onglets (Actualités, Appels, Communautés, Discussions, Vous), chacun avec sa propre pile ; retour à School Haïti par la pastille « School Haïti » des en-têtes (mobile/tablette), l’entrée du rail (ordinateur) et la ligne en tête de « Vous ». Échap ferme la couche supérieure.

## Composants

Avatar (initiales colorées déterministes), StatusRing, Cell (icône carrée colorée, valeur, chevron, interrupteur, danger, étiquette de dépendance), Switch, Segmented, Sheet, StateView (chargement squelette, vide, erreur + réessayer, hors ligne, permission insuffisante, dépendance), ScreenHeader, SearchField, GlassTabBar, SideRail, ConversationRow, Bubble (queue, heure, coches, réponse citée, document, aperçu de lien, supprimé, modifié), Composer (rayon 22, croissance automatique 40→140, envoyer / micro), Pickers (pièce jointe, document), ContextMenu (Répondre, Réagir, Transférer, Copier, Épingler, Modifier, Supprimer, Sélectionner), Toast, CallOverlay.
