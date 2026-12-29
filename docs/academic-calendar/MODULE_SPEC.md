# Calendrier académique — spécification fonctionnelle

## Sources et périmètre
Le module regroupe deux calendriers dans une seule interface, sans fusionner leurs droits ni leurs sources :
- **MENFP** : calendrier national officiel, publié comme référence en lecture seule. Aucune action d'établissement ne peut modifier, remplacer ou supprimer ces événements.
- **Établissement** : calendrier privé à l'organisation, administré exclusivement par le rôle `DIRECTION`. Les événements locaux peuvent être ajoutés, modifiés ou supprimés sans altérer les événements MENFP.

## Droits
Tous les membres authentifiés de l'établissement peuvent consulter les deux calendriers. Seule la Direction peut créer, modifier et supprimer les événements de l'établissement. Les autres rôles sont strictement en lecture seule. Le serveur doit appliquer cette règle, même si un client appelle directement l'API.

## Notifications
Lorsqu'une date locale importante est publiée ou modifiée, la Direction peut envoyer une notification aux membres de l'établissement. Les notifications identifient explicitement l'événement comme une décision de l'établissement. Elles ne doivent jamais être présentées comme une modification du calendrier MENFP.

## Données et isolation
Chaque événement local appartient à un seul `organizationId`. Toute lecture et toute écriture locale sont filtrées côté serveur par l'organisation de la session. Les événements MENFP sont globaux et non modifiables. Aucune donnée d'un établissement ne doit être visible par un autre.

## Types d'événements
Ouverture/fermeture, congés, reprise, examens, contrôles, réunions, journées pédagogiques, échéances administratives et autres dates définies par la Direction.

## Source MENFP 2026–2027
Le document intitulé « Calendrier scolaire 2026-2027 », portant l'en-tête du Ministère de l'Éducation Nationale et de la Formation Professionnelle / Direction générale, indique notamment 194 jours de classe, l'ouverture le 7 septembre 2026, les contrôles, les périodes de congé, les examens officiels et la fin de l'année le 2 juillet 2027. Copie consultée : https://haitiacademie.com/wp-content/uploads/2026/11/Calendrier_scolaire_2026-2027_25_aout_2026.pdf

**Précaution de publication :** cette copie est hébergée par un tiers. Avant d'en faire la source nationale de production, conserver la référence documentaire et vérifier le fichier sur un canal contrôlé par le MENFP. Ne pas inventer les dates absentes du document.
