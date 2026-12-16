# CampusLink — suivi de sécurité des médias

Date : 16 décembre 2026
Branche de travail : `fix/campuslink-revocable-media-access`
Base : `feat/school-haiti-complete-platform`

## Corrections de cette branche

- Les téléchargements de fichiers des communautés ne renvoient plus d’URL S3 pré-signée. Le serveur relit le fichier après avoir revérifié l’adhésion active au groupe, puis renvoie les octets avec `private, no-store`.
- Les médias photo des Stories passent maintenant par la route authentifiée. L’établissement actif, l’expiration de la Story et les règles de blocage sont donc réévalués à chaque requête.
- Les pièces jointes chiffrées de messagerie utilisaient déjà une lecture serveur authentifiée via `readStoredFile`; ce comportement est conservé.

## Limites restantes — ne pas considérer comme corrigées

- Les vidéos des publications et des Stories utilisent encore une URL S3 à durée limitée (300 secondes). Une révocation immédiate exige un endpoint de streaming avec prise en charge des requêtes HTTP Range, pour permettre la lecture et le déplacement dans la vidéo sans exposer une URL réutilisable. Cette branche ne prétend pas résoudre ce point.
- Le nettoyage des Stories expirées reste opportuniste lors de la lecture du fil, par lots de 50. Aucun planificateur de purge fiable n’est ajouté ici, car le fournisseur backend et son ordonnanceur de production ne sont pas encore confirmés. Les médias expirés restent inaccessibles par la route Story, mais leur suppression physique peut être retardée.
- Les téléchargements groupés lisent actuellement le fichier en mémoire avant de le renvoyer. La limite applicative de 15 Mo est conservée ; un streaming sera préférable si cette limite augmente.

## Vérifications requises

La CI doit confirmer le typecheck, les tests et le build sur le commit de cette branche. Il reste à tester sur le fournisseur S3 réel la révocation après départ d’un groupe, la rétention et la suppression des objets. Aucun merge, changement de base, modification de secrets ou déploiement n’est autorisé par cette branche.
