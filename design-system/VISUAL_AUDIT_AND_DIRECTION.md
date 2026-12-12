# Audit visuel et direction artistique — SCHOOL HAÏTI

## Constat du dépôt (12 décembre 2026)

- Les espaces scolaires partagent un même shell de navigation dans `src/components/dashboard/DashboardLayout.tsx`.
- L'espace Super Admin utilise un shell séparé dans `src/components/platform/PlatformAdminLayout.tsx`.
- Les deux shells utilisaient déjà un vert institutionnel, mais une présentation assez plate : surfaces uniformes, hiérarchie typographique limitée et peu de distinction entre navigation, contexte et contenu.
- Les menus sont différenciés selon les rôles. Cette séparation fonctionnelle doit être préservée.
- Le composant `ProfileSettings` existe et appelle les routes authentifiées `GET/PUT /auth/profile`. Le Super Admin affichait ce composant, mais le DashboardLayout scolaire ne le rendait pas lorsque `activeTab === 'PROFILE'`. Le menu exposait donc une rubrique qui ne menait pas au formulaire.
- Le serveur enregistrait les champs personnels dans `users`; les dossiers élèves étaient synchronisés, mais les copies de nom/contact des dossiers du personnel n'étaient pas mises à jour après une modification de profil.

## Direction visuelle retenue

Créer une interface de logiciel institutionnel scolaire, dense mais lisible, sobre et identifiable. La référence est celle d'un outil métier de gestion, pas d'un tableau de bord promotionnel.

### Palette de base

| Rôle | Valeur |
|---|---|
| Vert institutionnel profond | `#123D32` |
| Vert action | `#075448` |
| Accent discret | `#D5A84B` |
| Fond général | `#F2F5F3` |
| Surface | `#FCFDFC` |
| Texte principal | `#17211C` |
| Texte secondaire | `#69736D` |
| Bordures | `#E0E7E2` |

### Principes d'interface

1. Navigation latérale sombre et stable, avec groupes de rubriques, recherche, état actif clairement identifiable et déconnexion en bas.
2. Contenu sur fond clair, surfaces blanches, bordures fines et ombres rares.
3. Typographie hiérarchisée par taille, graisse et espacement, sans titres surdimensionnés.
4. Tableaux, filtres, formulaires et listes métier privilégiés aux grandes cartes décoratives.
5. Rayon modéré (4 à 8 px en général), pas de halos, glassmorphism, gradients décoratifs ou animations gratuites.
6. Icônes cohérentes et discrètes ; aucun emoji dans l'interface.
7. Responsive mobile en priorité pour les tâches quotidiennes, sans supprimer de fonctions desktop.
8. Les espaces Direction, Professeur, Élève, Parent, Administration, Comptabilité, RH, Services scolaires et Super Admin gardent leurs fonctions et menus propres. L'identité commune ne doit pas uniformiser leurs flux métier.

## Correctifs inclus dans cette branche

- Affichage du composant de profil dans le shell scolaire pour tous les rôles disposant de la rubrique Mon profil.
- Synchronisation des noms, du genre, du téléphone et de l'adresse vers le dossier personnel lié à l'utilisateur, en plus de l'enregistrement du compte utilisateur.
- Ajustement visuel des deux shells : vert plus profond, accent limité à l'état actif, surfaces plus neutres, largeur et respiration de contenu harmonisées.

## Vérifications encore nécessaires

- Exécuter le build frontend et le typecheck.
- Exécuter les tests d'intégration du profil pour Direction, Professeur, Élève, Parent, Administration, Comptabilité, RH et Services scolaires.
- Vérifier le déploiement backend qui sert les routes `/auth/profile` ; le déploiement Cloudflare du frontend ne déploie pas à lui seul le serveur Express.
- Tester réellement la persistance et le rechargement du profil pour chaque rôle, avec des comptes de test autorisés, sans modifier les comptes réels.
- Poursuivre l'audit écran par écran avant d'appliquer une refonte globale aux modules métier.
