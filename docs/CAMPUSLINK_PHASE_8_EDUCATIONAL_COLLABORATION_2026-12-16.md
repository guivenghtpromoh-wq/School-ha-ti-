# CampusLink — Phase 8 : collaboration éducative
Date : 2026-12-16
Branche : `feat/campuslink-phases-7-8-dec-2026`

## Capacités déjà présentes et conservées
- Communautés/groupes avec visibilité publique ou privée, adhésions, demandes d'accès et rôles.
- Publications et discussions de groupe.
- Fichiers partagés avec contrôle d'accès, stockage objet, validation du type MIME, limite d'envoi de 15 Mo et téléchargement via route autorisée.
- Événements de groupe, calendrier, modification/annulation par organisateur ou administrateur et RSVP.
- Infrastructure scolaire déjà présente pour cours, leçons, sessions de classe virtuelle et présence.

## Intégration CampusLink
Les communautés constituent les espaces de collaboration entre élèves et membres autorisés. Les fichiers servent de ressources communes ; les événements organisent les séances, ateliers et travaux collectifs. Les cours et sessions pédagogiques demeurent les sources de vérité académiques de School Haïti : CampusLink ne duplique ni les classes, ni les notes, ni les listes d'élèves.

## Règles d'accès à appliquer
- Toute lecture/téléchargement doit vérifier l'appartenance active au groupe côté serveur.
- Une communauté privée exige une demande acceptée.
- Les opérations d'administration de groupe sont réservées aux rôles autorisés.
- Les ressources académiques restent filtrées par établissement, classe, cours et affectation réelle.
- Aucun identifiant d'élève, résultat scolaire ou document administratif ne doit être exposé dans le profil social public.
- Ne jamais utiliser l'identifiant d'organisation envoyé par le navigateur comme autorité ; dériver le tenant de la session authentifiée.

## Validation à effectuer
- Deux comptes du même établissement, un compte d'un autre établissement et un compte sans adhésion.
- Accès lecture/téléchargement autorisé uniquement pour les membres actifs.
- Demandes d'accès privées, révocation d'adhésion et retrait d'un fichier.
- Création/édition/annulation d'événement et RSVP.
- Vérifier qu'un groupe CampusLink ne donne pas accès aux notes, dossiers ou cours non attribués.

## Limites restantes clairement identifiées
- Pas encore de tableau Kanban de projet, tâches assignées, échéances et livrables versionnés.
- Pas de coédition documentaire temps réel.
- Pas de remise de devoirs et correction collaborative CampusLink dédiée ; ces parcours doivent rester dans les modules académiques existants tant qu'une intégration sécurisée n'est pas construite.
- Pas de lien automatique validé entre un groupe social et une classe académique : il faut une règle produit et des contrôles de rôle avant d'en faire une relation permanente.
