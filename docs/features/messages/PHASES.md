# Phases 0 à 14 — état et vérifications

| Phase | Livrable | État | Vérification |
|---|---|---|---|
| 0 | Audit de l’existant | Terminé | [AUDIT.md](./AUDIT.md) |
| 1 | Tokens, palettes, typographie, dimensions | Terminé | Tests palettes imposées + contrastes 3 thèmes |
| 2 | Bibliothèque de 130 icônes SVG (11 catégories) | Terminé | Test ≥ 90 icônes, 11 catégories ; [ICONS.md](./ICONS.md) |
| 3 | Matériaux Liquid Glass + repli | Terminé | Revue visuelle ; mode transparence réduite |
| 4 | Navigation (barre flottante, rail, piles par onglet, retour School Haïti) | Terminé | Revue 390 / 900 / 1568 px |
| 5 | Composants (cellules, bulles, compositeur, menus, feuilles, états) | Terminé | Revue visuelle + typecheck |
| 6 | Discussions, Nouvelle discussion, Archivées, Recherche globale | Terminé | Conversation réelle chiffrée en local |
| 7 | Conversation, Infos, Médias, Documents, Liens | Terminé | Envoi réel ; menu contextuel ; aperçu de lien |
| 8 | Groupes, Gestion des groupes, Communautés | Terminé (actions serveur en dépendance) | Permissions School Haïti respectées |
| 9 | Actualités / statuts + visionneuse | Terminé (statuts en dépendance) | Visionneuse sur annonces réelles |
| 10 | Historique d’appels, appel audio, appel vidéo | Terminé | Branché sur WebRTC existant, aucune simulation |
| 11 | Contacts, Profil (Vous) | Terminé | Annuaire réel (`/api/users/search`) |
| 12 | Paramètres, Confidentialité, Sécurité, Notifications, Apparence, Stockage, Accessibilité, Appareils | Terminé | Préférences par compte ; persistance vérifiée après rechargement |
| 13 | Responsive, accessibilité, mouvement, fr/ht | Terminé | [ACCESSIBILITY.md](./ACCESSIBILITY.md) ; 5 modes de mise en page |
| 14 | Intégration, tests, build, documentation | Terminé | typecheck 0 erreur ; 181 tests ; build OK ; Design Lab absent du bundle |

Chaque page gère ses états : normal, chargement (squelettes), vide, erreur (avec « Réessayer »), hors ligne (bandeau + envoi désactivé), permission insuffisante et dépendance.

## Les 27 pages

Discussions · Nouvelle discussion · Conversation · Infos conversation · Groupes · Gestion des groupes · Communautés · Actualités / statuts · Visionneuse de statuts · Historique des appels · Appel audio · Appel vidéo · Contacts · Profil · Médias · Documents · Liens partagés · Recherche globale · Archivées · Paramètres · Confidentialité · Sécurité · Notifications · Apparence · Stockage · Accessibilité · Appareils.
