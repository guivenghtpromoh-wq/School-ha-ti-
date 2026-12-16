# CampusLink — Phase 7 : multimédia et outils de création
Date : 2026-12-16
Branche : `feat/campuslink-phases-7-8-dec-2026`

## Fonctionnalités existantes vérifiées
- Publication texte, photo, vidéo et sondage depuis le Studio.
- Téléversement vidéo avec URL de stockage temporaire, contrôle de la confirmation de taille/type, puis publication via API.
- Lecture des vidéos publiées depuis une route authentifiée.
- Brouillon automatique local et synchronisé côté serveur, bibliothèque privée de brouillons (lister, enregistrer, reprendre, renommer, supprimer).
- Éditeur vidéo local `CampusLinkVideoEditor` : jusqu'à cinq sources MP4/WebM, découpe par points d'entrée/sortie, assemblage WebM, aperçu et progression.
- Limites présentes : 100 Mo par source et export, séquence totale de 90 secondes.

## Amélioration livrée dans cette phase
- Réorganisation des séquences avant export avec commandes Monter/Descendre.
- Les commandes sont désactivées aux limites de la liste et pendant l'export.
- L'ordre de la liste est l'ordre réel de montage ; déplacer une séquence invalide le rendu précédent afin d'éviter de publier un ancien export.
- Contrôles accessibles avec libellés explicites pour lecteurs d'écran.

## Parcours de création
1. Ouvrir Studio et choisir le type de publication.
2. Saisir le texte/légende et sélectionner le média.
3. Pour une vidéo, assembler les séquences si nécessaire, vérifier l'aperçu puis publier.
4. La publication n'est considérée réussie qu'après confirmation API ; les erreurs de stockage ou de publication restent visibles.
5. Les brouillons texte restent privés à leur auteur et à son établissement.

## Garde-fous et limites
- Aucun média de démonstration ni compte fictif ajouté.
- Pas de promesse de montage natif MP4 : l'export navigateur est WebM et dépend de MediaRecorder/captureStream.
- Les fonctions avancées (sous-titres automatiques, pistes multiples, filtres, effets, audio multipiste, diffusion live) ne sont pas déclarées disponibles.
- Le test réel sur plusieurs téléphones Android, tailles de fichiers et navigateurs reste requis avant une sortie publique.
