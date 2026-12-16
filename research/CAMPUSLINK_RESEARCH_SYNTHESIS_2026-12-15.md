# CampusLink — synthèse de recherche produit et UX

Date : 15 décembre 2026  
Référentiel : registre de 32 plateformes sociales et 18 plateformes éducatives.

## 1. Résultat principal

CampusLink ne doit pas être construit comme un simple fil de publications avec quelques boutons ajoutés. Les références étudiées révèlent des modèles complémentaires : réseau de relations, publication multimédia, communautés thématiques, messagerie, événements, création, apprentissage et collaboration.

La bonne architecture est donc modulaire : un même compte School Haïti, un même espace social, mais des contextes de travail clairement séparés.

## 2. Enseignements par domaine

### Fil et découverte

Les réseaux généralistes combinent plusieurs types de contenus et de relations, tandis que les plateformes de discussion structurent davantage les réponses et les communautés. Pour CampusLink :
- commencer par un fil chronologique paginé et fiable ;
- distinguer les contenus suivis, les contenus de l'établissement et les contenus découverts ;
- donner des filtres réels à Explorer ;
- ne pas présenter « Pour toi » comme un algorithme sophistiqué tant qu'un classement explicable n'existe pas ;
- conserver l'historique de navigation et les préférences sous contrôle de l'utilisateur.

La comparaison transversale de l'ACCC montre que profils, publications, chat, photos, réactions, communautés et événements ne sont pas uniformément présents sur toutes les plateformes ; les modules doivent donc être conçus comme des capacités distinctes, non comme une page unique. Source : https://www.accc.gov.au/system/files/Digital%20platform%20services%20inquiry%20-%20March%202023%20report%20-%20Issues%20paper_0.pdf

### Relations et messagerie

Les modèles d'abonnement public, d'amitié mutuelle et de conversation privée doivent être séparés. Un clic « Suivre » ne vaut pas autorisation d'envoyer un message privé. La recherche de destinataires ne doit pas devenir un annuaire global sans limites.

Décisions :
- créer une relation de demande de contact avec états explicites ;
- le destinataire accepte ou refuse ;
- la création d'une conversation directe exige une relation acceptée ;
- pour un élève, le répertoire de messagerie est limité aux membres actifs de son propre établissement ;
- bloquer et signaler doit interrompre les interactions et être vérifié sur chaque endpoint.

Les pratiques de sécurité des plateformes de communication destinées aux jeunes renforcent la nécessité d'outils de signalement, de confidentialité et de protections spécifiques aux adolescents. Références : https://discord.com/Safety et https://discord.com/safety/our-approach-to-content-moderation

### Communautés et événements

Les communautés structurées ont besoin de rôles, salons, règles, annonces, ressources, demandes d'adhésion et outils de modération. Les événements doivent disposer d'une fiche dédiée, d'un organisateur identifiable, d'un calendrier, d'inscriptions et de rappels.

Geneva illustre l'association de discussions, réponses en fil, réactions, pièces jointes, sondages et événements. Les outils de communauté comme Discourse et Circle renforcent l'intérêt de séparer les espaces par sujet et par permission. Référence Geneva : https://www.geneva.com/about

### Création et vidéo

Les plateformes vidéo montrent l'importance d'un parcours de création distinct de la consultation. CampusLink doit séparer :
- le compositeur de publications ;
- la capture et l'import de médias ;
- le montage et l'aperçu ;
- l'envoi avec progression et reprise d'erreur ;
- la lecture avec contrôles et qualité adaptée.

L'éditeur actuel de CampusLink est un début technique, pas encore un studio complet. Les capacités de montage non disponibles sur un appareil doivent être signalées proprement et ne pas bloquer les autres parcours.

### Apprentissage et collaboration

Les LMS structurent les cours et les rôles, alors que les outils collaboratifs favorisent la contribution commune. Canvas distingue les expériences élève, enseignant et parent ; Moodle propose forums, wikis et activités ; Open edX associe contenus, évaluations, discussions et parcours ; Piazza structure les questions et réponses ; Padlet met l'accent sur les contributions multimédias en temps réel.

CampusLink doit s'en inspirer pour créer des espaces de projets, ressources et questions-réponses sans mélanger les dossiers scolaires privés avec les contenus sociaux.

Références : https://www.instructure.com/lms-learning-management-system ; https://docs.moodle.org/404/en/Features ; https://openedx.org/platform/features/ ; https://piazza.com/ ; https://padlet.com/page/collaboration-platform

## 3. Principes UX pour un réseau scolaire haïtien

- Mobile-first, avec parcours utilisables sur téléphone Android et réseau irrégulier.
- Interfaces légères, peu d'animations obligatoires et médias chargés progressivement.
- Français et créole haïtien comme langues prioritaires ; anglais prévu dans le système de traduction.
- Contrastes et tailles lisibles ; viser WCAG 2.2 AA.
- Les écrans vides doivent expliquer la prochaine action sans simuler de contenu.
- Les actions principales doivent rester accessibles avec le clavier virtuel ouvert.
- Les actions destructrices demandent confirmation.
- Les états chargement, vide, erreur, succès, hors ligne, accès refusé et fonctionnalité indisponible doivent être conçus.
- Les pages doivent avoir une hiérarchie visuelle propre à leur tâche, pas être des variantes d'une même carte.

## 4. Identité visuelle — contraintes consolidées

Palette CampusLink retenue par le cahier des charges :
- Vert : `#078C69`
- Jaune : `#F1D000`
- Noir : `#080C0D`
- Doré : `#D5A600`
- Blanc cassé : `#F5F3E9`

Les anciens documents qui proposent du violet/indigo ou une barre mobile différente sont historiques et ne constituent pas la direction actuelle. La phase 3 produira des tokens et des exemples concrets de composants ; cette synthèse ne remplace pas le système de design.

## 5. Priorités issues de la recherche

1. Autorisations et relations sociales avant recommandations.
2. Fil, profil et découverte avec données réelles.
3. Messagerie avec demandes de contact et restrictions de même établissement pour les élèves.
4. Communautés et événements avec modération.
5. Studio et Clips avec parcours média robuste.
6. Collaboration éducative et portfolio.
7. Personnalisation du fil uniquement après collecte fiable de signaux et explication des contrôles.

## 6. Critères pour la phase 3

La phase 3 devra produire :
- une grille de navigation mobile et web ;
- un inventaire des composants et leurs états ;
- les tokens clair/sombre ;
- les règles typographiques et de densité ;
- des gabarits distincts pour fil, détail, profil, messagerie, communauté, événement, studio et projet ;
- des règles d'accessibilité et de responsive ;
- des maquettes de référence avant de généraliser les composants.

Aucun design ne sera validé uniquement parce qu'il paraît moderne : il devra servir la tâche, la lisibilité, la cohérence et l'usage sur téléphone.