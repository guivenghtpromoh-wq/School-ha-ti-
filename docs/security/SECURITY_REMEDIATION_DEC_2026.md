# SCHOOL HAÏTI — Security remediation (December 2026)

This document records the hardening changes on `security/hardening-followup-dec-2026`.

## Changes

- Platform administration middleware now requires a platform-scoped session, a null organization, and the exact active platform identity bound to the session.
- CI has read-only repository permissions. It no longer commits generated migration files from pull-request code. Generated artifacts remain available for maintainer review.
- TURN credentials are requested per authenticated request from the configured HTTPS provider endpoint. Responses are not cached globally. If temporary credentials cannot be obtained, the API returns public STUN servers only; it never returns a long-lived TURN username/password or provider API key to the browser.
- Direct-to-S3 presigned upload is disabled until the server has a finalize-and-inspect endpoint. The regular document upload remains available and validates file signatures before persisting the record.
- WebSocket NEW_MESSAGE events now require both sender and recipient to be members of the same conversation in the authenticated tenant.
- The signaling broker tracks all active sockets per user so disconnecting one device does not remove another device's connection or presence.

## TURN deployment requirement

In production, `TURN_SERVER_URI` must be the HTTPS endpoint of the TURN credential provider and `TURN_CREDENTIAL` its server-side API key. The API key is never returned to clients. `TURN_USERNAME` is retained as a legacy environment field but is no longer used for browser-facing static credentials.

If the provider is unavailable, calls may fall back to STUN-only connectivity; restrictive NAT/firewall networks may therefore be unable to establish peer-to-peer media until the provider is restored.

## Migration numbering clarification

The repository's custom migration runner records the complete SQL filename (without `.sql`) as the migration version. Thus files such as `0006_...` and `0007_...` are distinct versions even when their numeric prefixes repeat. The Drizzle `migrations/meta/_journal.json` tracks the generated baseline used by Drizzle tooling; it is not the custom runner's applied-migration ledger. Do not rename historical migrations solely to make their prefixes unique without first checking deployed `schema_migrations` records.

## Verification still required

These changes must pass the repository's TypeScript check, unit/security tests, and production build. Production TURN provider configuration must also be verified in the deployment environment. No live deployment or production database was changed by this branch.
