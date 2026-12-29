# Phase 0 — Audit de la messagerie existante

## Ce qui existait

- `src/components/dashboard/MessagingCenter.tsx` : liste + fil dans une carte de tableau de bord, styles génériques, aucune gestion des états (vide, erreur, hors ligne), pas de thème sombre, pas de créole, icônes génériques.
- `src/api/client.ts` : chiffrement de bout en bout (clés ECDH P-256 dérivées par utilisateur, AES-GCM par message, `ciphertext` + `iv` + `senderPublicKey`). **Conservé tel quel.**
- Routes serveur : `GET/POST /api/conversations`, `GET/POST /api/conversations/:id/messages`, `GET /api/users/search`, documents, annonces sociales, classes. **Conservées.**
- `CallProvider` / `CallModal.tsx` : signalisation WebSocket + WebRTC audio/vidéo réels. **Logique conservée** ; seul l’affichage est délégué au nouveau `CallOverlay`.
- Tables `calls`, `call_participants`, `sessions`, `messages.isRead` existantes mais non exposées par l’API pour l’historique d’appels, les sessions ou les confirmations de lecture (→ dépendances).

## Anomalies relevées dans l’ancien écran

1. Envoi d’un champ `content` en clair au lieu de `ciphertext`/`iv` : contraire au modèle E2EE.
2. `senderPublicKey` absent à l’envoi : déchiffrement impossible pour le destinataire.
3. Lecture de champs `peerName` / `peerPublicKey` inexistants dans la réponse API.
4. Aucun état de chargement, d’erreur, hors ligne ou de permission.

La refonte corrige ces points dans la couche d’interface (`hooks/useMessagesData.tsx`, `lib/envelope.ts`) en appelant les fonctions de chiffrement existantes. Vérifié en local : le serveur ne stocke que du texte chiffré et la clé publique d’émetteur.

## Observations hors périmètre (non modifiées)

Voir [DEPENDENCIES.md](./DEPENDENCIES.md#observations-hors-périmètre-non-modifiées) : formulaire de connexion (`email` vs `identifier`, corrigé dans #114), contrôle du relais `NEW_MESSAGE` (corrigé dans #115).
