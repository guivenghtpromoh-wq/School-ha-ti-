# Importation massive et versements scolaires

## Importation massive
La Direction importe un fichier CSV/Excel à partir d'un modèle officiel. Le serveur doit d'abord valider l'ensemble des lignes (champs obligatoires, classe appartenant à l'établissement, matricules uniques, références de parents et adresses de contact), produire un aperçu et un rapport d'erreurs, puis exécuter la création en lots idempotents. Une importation ne doit jamais créer de compte sans identité de connexion et canal de première activation valides. Les secrets temporaires ne sont jamais exportés en clair. Les utilisateurs reçoivent une invitation ou un code d'activation à usage unique, avec expiration et révocation.

Entités prévues : élèves, parents/tuteurs, professeurs et personnel. Les liens parent-enfant doivent être validés dans le même établissement. Les lignes invalides sont signalées et ne doivent pas faire échouer silencieusement les autres lignes.

## Versements
La Direction configure les versements de l'année scolaire : nom, numéro, montant décimal, devise (USD ou HTG), date limite et règle de blocage du bulletin. La configuration est propre à un établissement et à une année scolaire. Les factures individuelles des élèves sont créées à partir de ces versements. Les montants encaissés sont toujours confirmés par la Comptabilité ou un opérateur autorisé; une déclaration de paiement du parent n'est jamais une confirmation.

## Règle de déblocage
Le serveur contrôle l'accès au bulletin à chaque requête. Si au moins un versement obligatoire présente un solde strictement supérieur à zéro, le bulletin est refusé. Un solde de 0,01 USD/HTG suffit à maintenir le blocage. Le navigateur ne décide jamais de l'accès. Les opérations de correction financière doivent être auditées; un paiement confirmé ne doit pas être modifié ou supprimé directement.

## Déploiement
La migration SQL est additive et doit être exécutée uniquement après revue et validation sur une base de test. Ne pas l'appliquer automatiquement à la base de production dans le cadre de cette branche.
