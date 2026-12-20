# School Haïti Messages — refonte UI/UX

Refonte complète de la messagerie de School Haïti : identité hybride WhatsApp iPhone / School Haïti, navigation flottante inspirée de Liquid Glass, trois thèmes (clair, sombre, noir pur AMOLED), mobile d’abord, français et créole haïtien.

La refonte est **exclusivement visuelle et ergonomique**. Elle réutilise sans les modifier : l’authentification et la session School Haïti (`AuthContext`), les comptes, les API `/api/conversations`, `/api/users/search`, `/api/documents`, `/api/social/posts`, `/api/classes`, les permissions serveur, le chiffrement de bout en bout (`src/api/client.ts` : ECDH P-256 + AES-GCM), la signalisation WebSocket et WebRTC (`CallProvider`). Aucune base, route ou règle de sécurité n’a été modifiée. Toute fonction sans service réel est affichée comme **dépendance** (« Service requis ») — voir [DEPENDENCIES.md](./DEPENDENCIES.md).

## Documents

| Document | Contenu |
|---|---|
| [AUDIT.md](./AUDIT.md) | Phase 0 — audit de l’existant, anomalies relevées |
| [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) | Tokens, couleurs, typographie, dimensions, matériaux Liquid Glass, animations, responsive |
| [ICONS.md](./ICONS.md) | Inventaire des 130 icônes SVG personnalisées |
| [ACCESSIBILITY.md](./ACCESSIBILITY.md) | WCAG 2.2 AA : contrastes mesurés, clavier, lecteurs d’écran, mouvements |
| [DEPENDENCIES.md](./DEPENDENCIES.md) | Fonctions affichées mais dépendantes d’un service à créer |
| [PHASES.md](./PHASES.md) | Phases 0 à 14 : livrables et vérifications |

## Architecture (`src/features/messages/`)

```
MessagesApp.tsx        Shell : thème, layout, providers, pile de navigation, panneaux
theme/                 tokens.ts (source unique des valeurs) · messages.css (styles scopés .shm-root)
icons/                 library.ts (130 SVG) · Icon.tsx
motion/                transitions.ts (durées, courbes, réduction des animations, haptique)
i18n/                  strings.ts (fr + ht, liés à la langue School Haïti)
hooks/                 usePrefs (préférences par compte) · useNavigation (5 piles indépendantes)
                       useMessagesData (conversations, déchiffrement, envoi chiffré, temps réel)
                       useConversation (pagination, envoi optimiste, réessai) · useEnvironment
lib/                   envelope (format de message chiffré) · format · unread · callLog
components/            primitives (Avatar, StatusRing, Cell, Switch, Segmented, Sheet, StateView…)
                       Navigation (barre Liquid Glass + rail latéral) · ConversationRow · Bubble
                       Composer · Pickers · overlays (Toast, ContextMenu, appui long) · CallOverlay
screens/               un fichier par famille d’écrans (27 pages, voir PHASES.md)
```

Intégration : `src/components/dashboard/DashboardLayout.tsx` charge `MessagesApp` (lazy) à la place de l’ancien `MessagingCenter` pour l’onglet MESSAGES ; `onExit` ramène au tableau de bord. `src/components/CallModal.tsx` expose en plus l’état de signalisation, les erreurs et l’identité du correspondant, et délègue l’affichage à `CallOverlay`.

## Données

Aucune donnée fictive en production. Le **Design Lab** (`screens/DesignLab.tsx`), qui montre des exemples illustratifs (photo, vidéo, vocal, réactions, supprimé, modifié), n’existe qu’en développement (`import.meta.env.DEV`) et est absent du bundle de production (vérifié par recherche dans `dist/`).

## Vérifications

- `npm run typecheck` : 0 erreur
- `npm test` : 19 fichiers, 181 tests (dont `tests/unit/messages_ui.test.ts` : enveloppe, pièces jointes sûres, formats, non-lus, contrastes WCAG des 3 thèmes, palettes imposées, points de rupture, inventaire d’icônes)
- `npm run build` : OK, module chargé à la demande (`MessagesApp` ≈ 116 Ko, 30 Ko gzip)
- Revue visuelle sur base PGlite locale : 390 px, 900 px, 1568 px ; thèmes clair, sombre, AMOLED ; envoi réel de messages chiffrés (contrôle : le serveur ne stocke que le texte chiffré)
