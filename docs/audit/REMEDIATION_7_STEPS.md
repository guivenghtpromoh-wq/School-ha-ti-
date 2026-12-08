# SCHOOL HAÏTI — Suivi des sept chantiers prioritaires

**Branche de travail :** `security/7-priority-fixes-dec-2026`  
**Pull Request :** #27  
**Base :** `main`

Ce suivi distingue les changements de code déjà préparés des validations qui exigent une exécution CI, un environnement de déploiement ou des appareils réels.

## 1. Permissions des dossiers médicaux

**Code préparé :** `student.health.read` et `student.health.manage`. Le serveur vérifie une fiche de personnel active, le compte utilisateur lié, l'organisation et la permission demandée. Le rôle DIRECTION seul ne suffit plus.

**Test ajouté :** un test d'intégration crée une fiche liée au compte Direction, vérifie le refus sans permission puis l'accès après attribution. **À valider :** exécuter la CI et confirmer les refus/acceptations en environnement réel.

## 2. Permissions des dossiers disciplinaires

**Code préparé :** `student.discipline.read` et `student.discipline.manage`, séparées des permissions médicales et RH.

**À valider :** confirmer les profils autorisés selon les règles de l'établissement et exécuter les tests de lecture et d'écriture.

## 3. Séparation RH et paie

**Code préparé :** `hr.records.read/manage` et `hr.payroll.read/manage`. Le module Gestion du personnel permet de lier un compte scolaire actif à une fiche par email et d'attribuer les permissions dans une interface dédiée. Les API générales ne renvoient plus le salaire, le CIN/NIF, l'adresse ni les notes administratives. Les formulaires généraux ne peuvent plus modifier le salaire. La liste RH masque le salaire ; créer un employé RH exige aussi le droit de gestion de paie. Le gestionnaire de personnel permet maintenant de lier un compte scolaire existant à une fiche, puis d'attribuer les permissions. Les API générales ne renvoient plus le salaire, l'adresse, le CIN/NIF ou les notes administratives ; les écritures salariales sont retirées des formulaires généraux. La lecture de la liste RH masque le salaire et la création d'un employé exige aussi le droit de paie. Les autorisations de paie sont séparées des dossiers RH généraux.

**À valider :** examiner aussi les anciennes routes de gestion du personnel qui peuvent renvoyer salaire, adresse ou numéro d'identification ; la séparation des nouveaux endpoints opérationnels ne suffit pas à elle seule à sécuriser tous les champs RH.

## 4. Déploiement WebSocket persistant

**Code préparé :** Dockerfile de production, script `npm start` et guide de déploiement. Le serveur Node persistant sert Express et `/ws/signaling`. Le handler Vercel serverless ne doit pas être considéré comme hôte WebSocket.

**Non effectué :** aucun déploiement chez un fournisseur n'a été déclenché depuis ce dépôt. Il faut fournir/configurer les secrets dans l'hébergeur, un domaine HTTPS, PostgreSQL, Redis et un service avec prise en charge des connexions WebSocket persistantes.

## 5. Pièces jointes historiques

**Contrôles déjà présents dans le code :** à l'envoi, le serveur résout la pièce jointe dans les documents du même établissement, vérifie l'accès au document et stocke une URL de téléchargement protégée. À la lecture de l'historique, les anciennes URL brutes ou externes sont masquées ; seules les URL protégées conformes sont renvoyées.

**Test ajouté :** le test d'intégration vérifie qu'une URL externe héritée est masquée et que les messages d'un autre établissement restent exclus. **À valider :** exécuter la CI et tester aussi des documents supprimés et des téléchargements de pièces jointes réelles. Ne pas réécrire ou supprimer les anciens messages sans sauvegarde, audit et règle de conservation approuvée.

## 6. Secrets potentiellement exposés

**Code préparé :** workflow Gitleaks avec historique Git complet, déclenché sur pull request, branches de sécurité et exécution planifiée.

**Incident confirmé :** le scan complet a parcouru 280 commits et signalé 37 correspondances dans l'historique. L'examen du commit `.env.example` a confirmé la présence passée d'identifiants de fournisseurs (Neon, Upstash, stockage Supabase/S3 et TURN), ainsi que de secrets de session et de chiffrement MFA. Le fichier courant est nettoyé, mais les anciens commits restent consultables. La rotation fournisseur et la réécriture coordonnée de l'historique ne sont pas effectuées : les consoles fournisseurs ne sont pas accessibles depuis cette session. Le détail des actions urgentes et un outil de rechiffrement MFA sont dans `docs/security/CREDENTIAL_ROTATION_REQUIRED.md` et `scripts/rotate-bootstrap-encryption-key.ts`. Le scan reste volontairement en échec tant que les identifiants compromis ne sont pas révoqués et que l'historique n'est pas assaini ; ne pas supprimer cette alerte par allowlist. Si un secret est détecté, le révoquer chez le fournisseur et le remplacer ; supprimer le secret de l'historique Git ne remplace jamais sa révocation.

## 7. Tests Android et ordinateur

**CI validée sur le code :** TypeScript réussi, 18 fichiers de test réussis et 170 tests réussis, puis build Vite réussi (workflow #289). Des tests d'intégration couvrent les permissions santé, discipline, RH et paie, la liaison de compte, la suppression des champs sensibles des réponses générales et le masquage d'anciennes URL de pièces jointes. Une grille d'acceptation Android/ordinateur est ajoutée dans `docs/testing/ANDROID_DESKTOP_ACCEPTANCE.md`. **Non effectué :** aucun test sur appareil Android physique ou ordinateur réel.

**Non effectué :** aucun appareil Android physique ni navigateur de bureau n'a été piloté pendant ce chantier. La validation finale doit couvrir connexion, changement de rôle, navigation, formulaires, téléchargements, messagerie, appels audio/vidéo, responsive, clavier et accessibilité.

## Critères de clôture

Le chantier ne sera considéré comme terminé qu'après :
- CI verte (typecheck, tests et build) ;
- analyse Gitleaks exécutée et alertes triées ;
- tests d'isolation multi-établissements réussis ;
- validation de l'interface d'attribution des nouvelles permissions ;
- déploiement du serveur persistant et test WebSocket réel ;
- tests de parcours sur Android et ordinateur ;
- revue des anciens endpoints RH et des pièces jointes historiques.

Aucune permission sensible ne doit être accordée automatiquement et aucune donnée réelle ne doit être supprimée pendant ces vérifications.
