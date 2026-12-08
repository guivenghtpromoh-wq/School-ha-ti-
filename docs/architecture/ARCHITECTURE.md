# Architecture de SCHOOL HAÏT

## Stack constatée
- Interface: React 19, TypeScript, Vite, React Router, Tailwind CSS.
- Serveur: Node.js, Express 4, TypeScript via `tsx`.
- Persistance: PostgreSQL avec Drizzle ORM; PGlite en développement/test.
- Temps réel: WebSocket/WebRTC et Redis/Upstash.
- Fichiers: stockage objet compatible S3; stockage local réservé au développement/test.
- Sécurité: sessions signées et vérifiées en base, bcrypt, MFA/TOTP, CSRF, Helmet, limitation de débit et contrôles d'accès par établissement.

## Frontières fonctionnelles
- `src/components`: écrans React et composants métier.
- `src/server`: routes HTTP, authentification, autorisation, stockage et signalisation.
- `src/db/schema.ts`: modèle relationnel.
- `migrations/`: migrations SQL versionnées.
- `tests/`: tests unitaires, intégration et sécurité.

## Isolation multi-établissement
Les requêtes métier doivent obtenir l'identifiant d'établissement depuis la session vérifiée côté serveur, jamais depuis un champ envoyé par le navigateur. Les références d'élève, classe, utilisateur, document et autre objet doivent être contrôlées dans ce même établissement.

## Points d'architecture à résoudre
Les migrations historiques ne construisent pas le schéma métier. Le schéma réel des bases utilisées doit être inventorié avant toute migration de création ou modification. La topologie de production doit également confirmer qu'elle exécute le serveur Express persistant et prend en charge WebSocket, et pas uniquement le bundle statique Vite.
