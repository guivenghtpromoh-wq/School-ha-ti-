# CampusLink — Phase 9 : sécurité, confidentialité et performances
Date : 2026-12-16
Branche : `feat/campuslink-phases-9-10-dec-2026`

## Périmètre audité
Audit statique ciblé de `src/server/campusLinkMessagingRoutes.ts`, des routes CampusLink dans `src/server/routes.ts`, du schéma Drizzle et des écrans `CampusLinkApp.tsx` / `CampusLinkVideoEditor.tsx`. Les conclusions ci-dessous distinguent les contrôles visibles dans le code des essais qui nécessitent une exécution.

## Contrôles confirmés dans le code
- Les routes sociales sensibles sont protégées par `requireAuth`.
- L'accès aux fonctions CampusLink côté serveur vérifie le statut de membre actif et le périmètre établissement.
- Les brouillons Studio sont filtrés par l'identifiant de l'utilisateur authentifié et son organisation ; le client ne choisit pas le propriétaire.
- Les brouillons enregistrés ont les mêmes filtres et sont limités à 30 entrées retournées.
- L'annuaire de messagerie est limité à l'établissement ; les demandes de contact sont stockées avec l'organisation et les utilisateurs bloqués sont exclus.
- La création d'une conversation directe passe par la route dédiée et exige une demande de contact acceptée. Le chemin historique direct est intercepté ; la création de groupe est laissée au parcours existant.
- Les fichiers de groupe exigent une adhésion active, vérifient le type de document côté serveur et limitent le corps à 15 Mo ; le téléchargement revérifie l'adhésion.
- Les téléversements vidéo sont limités à 100 Mo, MP4/WebM, avec vérification serveur de l'objet avant publication. La lecture demande une session et un lien de téléchargement privé sans cache.
- Les suppressions de fichiers sont réservées à l'auteur ou à un responsable autorisé.
- Les réponses d'API des brouillons ne donnent pas accès aux brouillons d'un autre compte via un identifiant fourni par le navigateur.

## Risques et contrôles à compléter
1. **Tests inter-établissements réels** : les règles SQL et les middlewares doivent être éprouvés avec des comptes de deux établissements distincts, un membre inactif et un compte plateforme.
2. **Accès aux médias vidéo** : la route de lecture vérifie l'activité CampusLink et le blocage, mais la règle de visibilité entre établissements doit être confirmée comme décision produit. Si les publications doivent être tenant-only, ajouter le filtre d'organisation à la requête vidéo et aux lectures de posts correspondantes.
3. **Groupes publics** : le produit autorise actuellement la découverte inter-établissements des groupes publics. Faire confirmer explicitement cette règle avant d'en changer le comportement.
4. **Stockage** : vérifier expiration effective des URL signées, politique de bucket privé, suppression/retention, antivirus ou analyse de fichiers et coûts de bande passante sur le fournisseur réel.
5. **Protection anti-abus** : vérifier la présence et le paramétrage des limites de débit sur les routes de publication, commentaires, réactions, demandes, signalements et téléversements. Ne pas considérer le rate limiting global comme une protection spécifique sans test.
6. **Signalements et modération** : tester l'accès aux files de modération, les transitions d'état et la traçabilité ; aucune interface de modération complète n'est certifiée par cet audit.
7. **Confidentialité des mineurs** : faire valider par l'établissement les règles de visibilité, consentement, rétention, signalement et communication élève-adulte avant activation générale.
8. **Sessions et appareils** : tester révocation, expiration, changement de mot de passe et invalidation des sessions sur tous les clients.
9. **E2EE** : l'interface vérifie la disponibilité d'une clé avant d'ouvrir la messagerie, mais cela ne constitue pas une certification cryptographique. Auditer génération, stockage, rotation, récupération et vérification des clés avant de revendiquer un chiffrement de bout en bout.
10. **Performance** : exécuter des mesures avec volumes réalistes (pagination, index, temps de réponse, taille média, mémoire navigateur) ; aucune cible de performance n'est déclarée atteinte ici.

## Scénarios de sécurité obligatoires
| Identité/scénario | Résultat attendu |
|---|---|
| Non connecté | 401 sur toute route privée |
| Compte désactivé | accès refusé |
| Compte plateforme hors périmètre scolaire | 403 sur les routes réservées aux membres d'école |
| Membre d'un autre établissement | aucun accès aux ressources privées du tenant cible |
| Non-membre d'un groupe privé | aucune lecture ni URL de fichier |
| Membre retiré du groupe | téléchargement refusé immédiatement |
| Utilisateur bloqué | aucun nouveau contact direct ; contenus masqués selon la règle produit |
| Demande de contact en attente/refusée | création de chat direct refusée |
| Demande acceptée | chat direct autorisé entre les deux personnes |
| ID de brouillon appartenant à autrui | aucune lecture, modification ou suppression |
| Fichier MIME falsifié / taille excessive | rejet serveur |
| Clé de stockage vidéo d'un autre tenant | finalisation/lecture refusée |
| Utilisateur sans rôle responsable | modification d'événement ou suppression du fichier refusée |
| Tentative d'énumération d'ID | réponse sans fuite d'information privée |

## Confidentialité et données
- Ne pas exposer email, téléphone, matricule, notes, dossiers scolaires, présence ou informations administratives dans les profils publics et annuaires sociaux.
- Ne pas prendre un rôle, un propriétaire, un tenant ou un état de blocage depuis le navigateur comme autorité.
- Réduire les journaux aux identifiants techniques nécessaires ; ne jamais journaliser tokens, secrets, contenu de messages ou documents.
- Définir politique de conservation, export et suppression des contenus et signalements avant lancement public.
- Les fonctions scolaires restent la source de vérité pour les notes, classes et affectations.

## Performance et accessibilité
- Conserver la pagination serveur et les limites de taille ; ne pas charger l'intégralité du fil ou des médias en mémoire.
- Vérifier les index des filtres tenant, propriétaire, statut et dates avec EXPLAIN sur une base de test représentative.
- Libérer les ObjectURL et ressources MediaRecorder/AudioContext après export ou démontage ; tester sur appareils Android de faible mémoire.
- Vérifier navigation clavier, labels accessibles, focus visible, contraste WCAG 2.2 AA et annonces des états de téléversement.

## État de la phase
Audit statique réalisé et matrice de tests définie. Les essais d'intrusion, les mesures de charge, la revue cryptographique, la validation juridique des données de mineurs et les essais sur appareils physiques restent à effectuer ; ils ne sont pas déclarés réussis.

## Corrections issues de l'audit global (commit `57b12bee71d35d7ee19210f638dd0060c8ba67d7`)
- Les recherches d'amitié dans l'annuaire sont maintenant limitées à l'organisation de la session.
- La liste des demandes exclut désormais les comptes inactifs et les utilisateurs qui ont changé d'établissement depuis la création de la demande.
- La réactivation d'une demande vérifie son organisation et son ancien statut.
- Le traitement d'une demande utilise une mise à jour conditionnelle avec `RETURNING` ; une seconde action concurrente reçoit un conflit au lieu d'être annoncée comme réussie.
- L'audit ne considère pas ces changements comme une preuve d'isolation complète : les scénarios inter-établissements et les courses concurrentes doivent encore être exécutés.
- Le test d'intégration ajouté couvre l'envoi, la réception, l'acceptation d'une demande et la création/idempotence d'une conversation directe. Son résultat CI doit être vérifié sur le commit exact avant toute conclusion.
- Le test d'intégration couvre également une tentative de recherche et d'envoi de demande vers un compte d'un autre établissement ; l'exécution sur le HEAD courant reste à confirmer par CI.
