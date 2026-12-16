# CampusLink — système de design (Phase 3)

Date : 15 décembre 2026  
Portée : interface CampusLink uniquement. Les styles de School Haïti hors CampusLink ne sont pas modifiés.

## 1. Identité et principes

CampusLink reprend l'identité demandée : vert, jaune, noir et blanc cassé. L'interface privilégie la lecture, les actions directes, la densité maîtrisée et les surfaces simples. Les pages ne doivent pas être des variantes d'une carte générique.

Principes :
- mobile-first, navigation tactile fixe et respect des safe areas ;
- thème clair et sombre réellement distincts, choix conservé localement sur l'appareil ;
- jaune réservé aux accents et à l'action centrale, pas aux grands fonds de page ;
- vert pour les actions et états actifs ;
- noir et blanc cassé pour la structure et la hiérarchie ;
- bordures fines, ombres limitées, pas de glassmorphism ni d'auréoles décoratives ;
- chargement, vide, erreur et accès refusé doivent rester explicites ;
- focus clavier visible, commandes accessibles et prise en charge de la réduction des animations.

## 2. Tokens de couleur

### Thème clair

| Token CSS | Valeur | Usage |
|---|---|---|
| `--cl-green` | `#078C69` | identité et actions principales |
| `--cl-green-strong` | `#066B52` | texte/action à contraste renforcé |
| `--cl-green-soft` | `#E8F4EE` | sélection et surfaces de soutien |
| `--cl-yellow` | `#F1D000` | action centrale et accent |
| `--cl-gold` | `#D5A600` | bordure/repère d'accent |
| `--cl-ink` | `#080C0D` | texte principal |
| `--cl-muted` | `#58645E` | texte secondaire |
| `--cl-paper` | `#F5F3E9` | fond général |
| `--cl-surface` | `#FFFFFF` | surface principale |
| `--cl-surface-raised` | `#FBFAF5` | surface secondaire |
| `--cl-border` | `#E2E4DA` | séparateurs |
| `--cl-danger` | `#A3333D` | erreurs et actions destructrices |
| `--cl-focus` | `#D5A600` | anneau de focus |

### Thème sombre

Le thème sombre ne renverse pas mécaniquement les couleurs : fond `#101512`, surface `#171F1A`, surface élevée `#1D2821`, bordure `#344139`, texte `#F2F3EC`, secondaire `#AAB4AC`, vert d'action `#36B68D`. Le jaune conserve son rôle d'accent.

## 3. Typographie et densité

- Police système sans-serif pour limiter le téléchargement et garder un rendu stable sur Android.
- Titres courts, poids fort et interlignage confortable.
- Métadonnées secondaires compactes mais lisibles.
- Chiffres de compteurs alignés et non mis en avant sans raison.
- Longs contenus et commentaires utilisent des retours à la ligne conservés.
- Aucun texte fonctionnel ne doit dépendre uniquement de la couleur.

## 4. Navigation

### Mobile — cinq destinations fixes

1. Accueil
2. Explorer
3. Créer (action centrale)
4. Messages
5. Profil

Les Clips, communautés, événements, notifications, enregistrements et paramètres restent accessibles depuis les destinations et parcours contextuels ; ils ne deviennent pas des onglets mobiles supplémentaires.

### Web — navigation latérale

Accueil, Explorer, Communautés, Événements, Messages, Notifications, Enregistrements, Profil, Studio, Paramètres.

## 5. Composants et règles

| Composant | Règle |
|---|---|
| En-tête | identité, contexte, raccourcis et changement de thème |
| Navigation mobile | cinq destinations, action centrale visuellement distincte, zone tactile confortable |
| Navigation web | libellés explicites, état actif exposé à l'accessibilité |
| Surface de contenu | fond de surface, bordure discrète, pas d'ombre lourde |
| Bouton principal | vert, texte contrasté, état désactivé explicite |
| Action centrale Créer | jaune, contraste noir, position centrale |
| Champs | libellé visible, focus net, erreur explicite |
| Publication | auteur, contexte, date, contenu, médias, interactions et options |
| Collection | privée par défaut, visibilité affichée, actions de gestion |
| État vide | expliquer ce qui apparaîtra et la prochaine action possible |
| État de chargement | message de chargement et désactivation des actions concurrentes |
| Signalement | motif requis et confirmation après réponse serveur |

## 6. Responsive et accessibilité

- Barre de navigation mobile fixe avec padding inférieur basé sur `env(safe-area-inset-bottom)`.
- Colonnes latérales uniquement sur écrans larges.
- Contrôles de formulaire utilisables au clavier virtuel.
- Anneau de focus de 3 px et décalage de 2 px.
- Les contrôles ont un nom accessible, et la destination active utilise `aria-current="page"`.
- Les animations sont réduites lorsque `prefers-reduced-motion` est actif.
- Les états ne sont pas distingués uniquement par une couleur.
- Contraste WCAG 2.2 AA à vérifier avec les couleurs effectivement rendues, notamment sur les boutons et petits textes.

## 7. Mise en œuvre dans le dépôt

- `src/components/social/CampusLinkDesignSystem.css` contient les tokens et règles scoped.
- `CampusLinkApp.tsx` importe la feuille et porte `data-theme="light|dark"`.
- Le choix de thème est conservé sous la clé locale `campuslink:theme`.
- Le composant CampusLink utilise son propre scope CSS ; les pages School Haïti hors CampusLink ne sont pas ciblées.
- Le menu desktop est aligné sur les dix destinations demandées.
- La barre mobile est alignée sur les cinq destinations demandées.

## 8. Limites de validation

Le système est intégré au code source, mais la vérification visuelle sur navigateurs Android/iOS et écrans desktop n'a pas été exécutée dans cette phase. Le contrôle WCAG doit être confirmé par mesures automatisées et revue manuelle sur les écrans réels. Les composants sociaux existants contiennent encore des classes couleur historiques ; la feuille scoped les harmonise progressivement, mais une revue visuelle reste nécessaire avant de figer tous les écrans.
