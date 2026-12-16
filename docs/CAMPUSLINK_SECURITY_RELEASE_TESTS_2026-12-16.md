# CampusLink — plan de tests de sécurité et de release (extension phases 9–10)

## A. Authentification et autorisations
- [ ] Chaque route privée répond 401 sans session.
- [ ] Un compte inactif est rejeté.
- [ ] Les comptes plateforme ne peuvent pas appeler les routes réservées aux membres d'établissement.
- [ ] Un rôle transmis dans le corps HTTP n'accorde aucun privilège.
- [ ] Les identifiants d'organisation fournis par le client sont ignorés comme source d'autorité.

## B. Isolation et confidentialité
- [ ] Deux établissements distincts ne partagent aucune ressource privée.
- [ ] Un membre retiré d'un groupe perd immédiatement l'accès aux fichiers.
- [ ] Un brouillon Studio est strictement privé à son auteur.
- [ ] Aucun email, téléphone, matricule, note ou document administratif n'apparaît dans l'annuaire public.
- [ ] Les utilisateurs bloqués ne peuvent ni démarrer ni poursuivre une communication directe selon la règle de blocage.

## C. Messagerie
- [ ] Une demande en attente ou refusée ne permet pas de créer une conversation directe.
- [ ] Une demande acceptée permet la conversation uniquement entre les deux membres.
- [ ] Un ID de conversation deviné ne donne aucun accès à un non-membre.
- [ ] Le parcours de création de groupe reste fonctionnel après l'interception des routes directes.

## D. Fichiers et médias
- [ ] Un MIME falsifié est rejeté après vérification de signature.
- [ ] Les fichiers supérieurs aux limites documentées sont rejetés.
- [ ] Les URL signées expirent selon la configuration réelle.
- [ ] Un fichier supprimé n'est plus téléchargeable.
- [ ] Une vidéo non confirmée par le serveur ne peut pas être publiée.
- [ ] Les fichiers et vidéos d'un autre tenant ne sont pas accessibles par changement d'ID.

## E. Résilience et performance
- [ ] Les curseurs de pagination invalides sont rejetés.
- [ ] Les routes de création/téléversement disposent de limites anti-abus testées.
- [ ] Les requêtes fréquentes utilisent les index prévus.
- [ ] Le fil et les annuaires ne chargent pas des collections illimitées.
- [ ] Les ObjectURL, MediaRecorder et AudioContext sont libérés après usage.
- [ ] Le montage vidéo fonctionne ou affiche une limite explicite sur les navigateurs Android testés.

## F. Release
- [ ] TypeScript, tests, build frontend et build Docker réussissent sur le SHA exact.
- [ ] Comparaison visuelle mobile/desktop au mockup validée.
- [ ] Contraste, navigation clavier et lecteur d'écran vérifiés.
- [ ] Sauvegarde/restauration et rollback testés.
- [ ] Confidentialité des mineurs validée par le responsable compétent.
- [ ] Merge et déploiement autorisés explicitement par le propriétaire.

Les cases restent décochées tant qu'une preuve de test n'est pas enregistrée. Une checklist n'est pas un résultat de test.
