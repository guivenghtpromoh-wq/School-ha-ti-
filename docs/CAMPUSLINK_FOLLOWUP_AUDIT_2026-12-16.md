# CampusLink — audit complémentaire après les phases 1 à 10

Date : 16 décembre 2026
Branche de travail : `fix/campuslink-contact-eligibility-guard`
Base : `feat/campuslink-phases-9-10-dec-2026` (`98879387108e44773064272d06506576bb30f853`)

## Corrections effectuées

### 1. Acceptation d'une demande de contact

Le traitement d'une demande vérifiait auparavant son statut et l'absence de blocage, mais ne garantissait pas dans l'instruction SQL finale que les deux membres étaient encore actifs dans le même établissement. Un expéditeur désactivé après l'envoi pouvait donc encore obtenir une relation acceptée.

La mise à jour `ACCEPTED` exige maintenant, dans la même instruction SQL :
- un expéditeur toujours actif dans l'établissement de la demande ;
- un destinataire toujours actif dans ce même établissement ;
- un établissement toujours actif ;
- l'absence de blocage entre les deux membres ;
- une demande toujours `PENDING`.

Un test d'intégration désactive l'expéditeur après l'envoi et vérifie que l'acceptation est refusée. Le parcours normal d'envoi, d'acceptation et d'ouverture d'une conversation reste couvert.

### 2. Identité visuelle sombre uniquement

CampusLink démarrait auparavant en thème clair par défaut et proposait un bouton de basculement clair/sombre. Le composant utilise désormais exclusivement `data-theme="dark"` et le contrôle de changement de thème a été retiré. Les icônes CampusLink restent issues du jeu SVG local `src/assets/icons/campuslink-icons.tsx` ; aucun remplacement global des icônes des autres espaces School Haïti n'a été entrepris dans ce lot.

## Vérifications exécutées localement

- Tests ciblés communication/communautés : 3 tests réussis, y compris le scénario d'expéditeur désactivé.
- Tests ciblés communication, réseau social et E2EE : 23 tests réussis avant la correction UI.
- Suite complète après correction serveur : 30 fichiers réussis, 258 tests réussis.
- TypeScript : réussi après les changements serveur et interface.
- Build Vite : réussi après les changements serveur et interface.
- `git diff --check` : réussi.

## Risques restant ouverts — non certifiés

1. **E2EE** : le code utilise ECDH P-256 et AES-GCM, mais les clés longues durées ne fournissent pas de forward secrecy. La confiance TOFU par empreinte n'est pas une preuve d'identité indépendante. Aucun audit cryptographique indépendant n'a été réalisé. Ne pas présenter la messagerie comme E2EE certifiée.
2. **Protection des mineurs** : les règles produit qui déterminent quels rôles peuvent contacter directement les élèves, les conditions de consentement et les mécanismes d'escalade ne sont pas formalisés ni validés. Aucune nouvelle permission adulte/élève n'est inventée dans ce correctif.
3. **Anti-abus** : les limiteurs observés couvrent notamment l'authentification, la récupération, la réinitialisation et les Stories. Le déploiement multi-instance doit disposer d'un magasin de limitation partagé ; les interactions sociales ne disposent pas encore d'une validation de débit complète documentée.
4. **Dépendances** : `npm audit --omit=dev --audit-level=moderate` signale 8 vulnérabilités modérées transitives liées à `uuid` dans la chaîne Firebase Admin / Google Cloud. La correction proposée par npm exige une mise à niveau majeure de Firebase Admin ; aucune mise à niveau forcée n'a été appliquée.
5. **Android et accessibilité** : aucun appareil Android physique, test de faible mémoire, test caméra/montage, audit axe ni certification WCAG 2.2 AA n'a été exécuté ici.
6. **Charge et stockage** : aucun test de charge, mesure de bande passante, validation réelle des URL signées, ni exercice de sauvegarde/restauration n'a été réalisé dans ce lot.

## Décision

Ce lot corrige deux défauts vérifiables et renforce les tests. Il ne certifie pas CampusLink pour une mise en production. Aucun merge, changement d'environnement ou déploiement n'est autorisé ou effectué par ce travail.
