# CampusLink — livraison GO 1

Date : 16 décembre 2026
Branche : `feat/campuslink-social-rebuild`

**État : implémentation des phases 1 et 2 livrée sur la branche.** La validation de bout en bout reste planifiée dans GO 4, phase 8; aucun test ni déploiement n'est revendiqué ici.

## Phase 1 — Refonte complète du design et de l'UX

- Système visuel CampusLink vert profond, jaune, noir, blanc et surfaces neutres, avec thèmes clair et sombre.
- Titres Poppins, corps Inter, états de focus, contrastes et adaptations responsives.
- Navigation bureau complète et navigation mobile à cinq destinations exactes : Accueil, Groupes, Créer, Messages, Profil.
- Accès mobile aux destinations secondaires : Découvrir par la recherche, Clips et Événements depuis Découvrir, Notifications depuis l'en-tête, Sécurité et thème depuis Profil.
- Expérience contextualisée par le rôle School Haïti, sans créer de rôle ou de compte social indépendant.
- Composants de présentation séparés : en-tête, navigation bureau/mobile, titre d'écran, compositeur, filtres de communautés et états vides.
- Écrans et parcours documentés : fil, découverte, clips, événements, studio, groupes, messagerie, profil, notifications et sécurité.
- Quatre planches SVG vectorielles 1600 × 1200 dans `docs/campuslink-reference/`.
- Recherche de communautés insensible aux accents, formulaire de création replié par défaut, états vides cohérents, cibles tactiles renforcées et annonces accessibles.
- Le fil Clips dispose d'un filtre vidéo dédié côté serveur et d'une pagination cohérente.
- Les stories ne sont pas simulées : elles restent dans GO 2, phase 3, avec persistance et règles de visibilité à réaliser avant activation.

## Phase 2 — Fondations techniques

- Audit statique de l'application hôte, du routage, de l'authentification, des permissions, des routes API, du schéma Drizzle et des migrations.
- Réutilisation de l'identité School Haïti, de Firebase Authentication et de la session serveur existante.
- Séparation stricte des membres scolaires dans `/campuslink/*` et des identités plateforme dans `/platform-admin/*`.
- Cartographie des tables, migrations et routes sociales existantes.
- Façade TypeScript `campuslink-api.ts` pour fil, groupes, événements, découverte et annuaire; réponses alignées sur les payloads observés.
- Contrôles d'accès, d'établissement, d'adhésion, de visibilité et de blocage maintenus côté serveur.
- Modération centrale existante documentée dans `PlatformAdminLayout.tsx` et protégée par les routes plateforme.
- Aucune nouvelle base, aucun deuxième système d'identité et aucune migration de production ajoutés.

## Vérifications statiques effectuées

- Présence des dix branches d'écran et des composants extraits vérifiée dans le code.
- Correspondance des routes et contrats de fil vidéo vérifiée.
- Cohérence des entrées mobiles secondaires, du contexte de rôle et des états de chargement vérifiée.
- Équilibre des accolades et parenthèses vérifié dans les principaux fichiers modifiés.
- Présence et structure racine des quatre planches SVG vérifiées.

## Non exécuté — volontairement

- Aucun test automatisé.
- Aucun build de validation.
- Aucun test réel sur téléphone Android, tablette ou bureau.
- Aucune migration de base.
- Aucun déploiement.

Ces validations appartiennent à GO 4, phase 8, et doivent être réalisées dans un environnement de test contrôlé avant toute mise en production. Les risques non démontrés (CORS du stockage, analyse/transcodage média, compatibilité WebSocket/WebRTC sur l'hôte cible et tests négatifs d'autorisation) sont détaillés dans `CAMPUSLINK_FOUNDATIONS_AUDIT.md`.
