# Phase 8 — Recette Android et accessibilité

À exécuter sur un téléphone Android réel, avec le commit exact indiqué dans le rapport de recette. Les tests doivent utiliser des comptes et données de test autorisés, jamais des dossiers réels non nécessaires.

## 1. Affichage et navigation

- [ ] Ouvrir l'application en portrait sur une largeur étroite et vérifier qu'aucun écran ne déborde horizontalement.
- [ ] Ouvrir le menu, le fermer, changer d'espace et revenir en arrière avec la navigation Android.
- [ ] Vérifier la barre de navigation basse et les zones système (encoche, barre de geste, navigation).
- [ ] Agrandir le texte et le zoom du navigateur jusqu'à 200 % ; vérifier que les champs, actions et tableaux restent utilisables.
- [ ] Vérifier les liens « Aller au contenu principal » sur authentification, onboarding, espace scolaire, Super Admin et CampusLink.

## 2. Français et créole haïtien

- [ ] Basculer FR → HT → FR et recharger la page.
- [ ] Vérifier que la langue choisie est conservée si le stockage navigateur est autorisé.
- [ ] Vérifier que l'attribut `lang` de la page suit la langue choisie.
- [ ] Vérifier les messages de perte et de rétablissement réseau dans les deux langues.

## 3. Réseau instable

- [ ] Ouvrir une page avec le réseau actif, puis couper les données mobiles/Wi-Fi.
- [ ] Vérifier l'apparition du message hors ligne sans faux message de réussite.
- [ ] Tenter une action nécessitant le serveur : vérifier que l'échec est visible et qu'aucune réussite n'est annoncée.
- [ ] Rétablir le réseau et vérifier le message de reconnexion.
- [ ] Réessayer explicitement l'action et vérifier qu'elle n'est pas exécutée deux fois.
- [ ] Vérifier qu'aucune donnée scolaire privée, pièce jointe ou conversation n'est rendue accessible hors ligne par un cache inattendu.

## 4. PDF et fichiers

- [ ] Téléverser un PDF valide de moins de 2 Mio.
- [ ] Sélectionner un fichier de plus de 2 Mio : vérifier le refus immédiat avant lecture base64.
- [ ] Sélectionner un fichier vide ou une extension non autorisée : vérifier le message associé au champ.
- [ ] Interrompre le réseau pendant un téléversement, rétablir la connexion et vérifier qu'aucun faux succès ni doublon n'apparaît.
- [ ] Ouvrir un document autorisé ; vérifier le nouvel onglet, le retour et l'affichage du PDF.
- [ ] Vérifier qu'un compte non autorisé ne peut pas ouvrir le document.
- [ ] Imprimer/enregistrer les bulletins en PDF : page A4 paysage, colonnes visibles, aucun menu ou bouton dans le PDF.
- [ ] Imprimer/enregistrer une quittance : page A4 portrait, contenu centré, montant et référence lisibles.

## 5. Accessibilité

- [ ] Activer TalkBack et parcourir les formulaires, les menus, les documents et les actions principales.
- [ ] Vérifier que les champs ont un nom accessible, que les erreurs sont annoncées et reliées au champ.
- [ ] Vérifier les indicateurs de focus et l'ordre de navigation avec clavier externe si disponible.
- [ ] Vérifier que les actions tactiles sont faciles à atteindre et que l'information n'est jamais transmise uniquement par la couleur.
- [ ] Vérifier le contraste en thème clair et sombre.

## 6. Rapport de recette

Pour chaque anomalie, conserver : appareil/modèle, version Android, navigateur, langue, réseau, rôle du compte, chemin suivi, résultat attendu, résultat obtenu, capture si elle ne contient aucune donnée sensible, commit testé et correction associée.

La recette n'est validée qu'après réussite des parcours applicables et correction des anomalies bloquantes. Une exécution CI verte ne remplace pas cette recette sur téléphone.
