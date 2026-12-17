/**
 * Attribue (ou retire) explicitement une permission CampusLink à une identité plateforme.
 * Aucun compte ne reçoit ces droits automatiquement.
 *
 *   npx tsx scripts/grant_campuslink_permission.ts <email> campuslink.admin|campuslink.moderate [--revoke]
 */
import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db, initDatabase } from '../src/db/index.ts';
import { platformIdentities, platformPermissions, users } from '../src/db/schema.ts';

const ALLOWED = ['campuslink.admin', 'campuslink.moderate'];

async function main() {
  const [email, permission, flag] = process.argv.slice(2);
  if (!email || !ALLOWED.includes(permission)) {
    console.error(`Usage : tsx scripts/grant_campuslink_permission.ts <email> ${ALLOWED.join('|')} [--revoke]`);
    process.exit(1);
  }
  await initDatabase();
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email.trim().toLowerCase())).limit(1);
  if (!user) { console.error('Utilisateur introuvable.'); process.exit(1); }
  const [identity] = await db.select().from(platformIdentities).where(eq(platformIdentities.userId, user.id)).limit(1);
  if (!identity || identity.status !== 'ACTIVE') { console.error('Ce compte n’a pas d’identité plateforme active.'); process.exit(1); }

  const where = and(eq(platformPermissions.platformIdentityId, identity.id), eq(platformPermissions.permission, permission));
  if (flag === '--revoke') {
    await db.delete(platformPermissions).where(where);
    console.log(`Permission ${permission} retirée.`);
    process.exit(0);
  }
  const existing = await db.select().from(platformPermissions).where(where).limit(1);
  if (existing.length) { console.log('Permission déjà attribuée.'); process.exit(0); }
  await db.insert(platformPermissions).values({ id: crypto.randomUUID(), platformIdentityId: identity.id, permission });
  console.log(`Permission ${permission} attribuée.`);
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
