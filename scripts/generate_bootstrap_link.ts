import crypto from 'crypto';
import { db, initDatabase } from '../src/db/index.ts';
import {
  platformIdentities,
  bootstrapState,
  platformSystemSettings,
} from '../src/db/schema.ts';
import { eq, count } from 'drizzle-orm';
import { generateSecureBase32Secret } from '../src/utils/totp.ts';
import { encryptBootstrapMfaSecret } from '../src/server/crypto.ts';

export async function generateBootstrapLink(): Promise<string> {
  await initDatabase();

  console.log('\n======================================================');
  console.log('   SCHOOL HAÏT — GÉNÉRATEUR DU LIEN DE BOOTSTRAP      ');
  console.log('   « Tout l’établissement. Un seul système. »         ');
  console.log('======================================================\n');

  // 0. Verify PLATFORM_ADMIN_EMAIL is defined
  const adminEmail = process.env.PLATFORM_ADMIN_EMAIL?.trim();
  if (!adminEmail) {
    console.error('❌ ERREUR FATALE : PLATFORM_ADMIN_EMAIL est obligatoire et absent de l’environnement.');
    console.error('   Définissez PLATFORM_ADMIN_EMAIL dans votre fichier .env avant de générer le lien.\n');
    process.exit(1);
  }

  // 1. Verify if bootstrap is already completed in system settings
  const settingsRecord = await db
    .select()
    .from(platformSystemSettings)
    .where(eq(platformSystemSettings.key, 'platform_bootstrap_completed'))
    .limit(1);

  if (settingsRecord.length > 0 && settingsRecord[0].value === 'true') {
    console.error('❌ ERREUR DE SÉCURITÉ : Le bootstrap de la plateforme est déjà terminé.');
    console.error('   L’administrateur principal de SCHOOL HAÏT a déjà été initialisé.');
    console.error('   Aucun nouveau lien d’initialisation ne peut être généré.\n');
    process.exit(1);
  }

  // 2. Verify if any Platform Admin identity exists
  const existingIdentities = await db.select({ count: count() }).from(platformIdentities);
  if (Number(existingIdentities[0]?.count || 0) > 0) {
    console.error('❌ ERREUR DE SÉCURITÉ : Un administrateur principal existe déjà dans platform_identities.');
    console.error('   Génération du lien refusée pour préserver l’intégrité de la plateforme.\n');
    process.exit(1);
  }

  // 3. Revoke previous unused bootstrap tokens in bootstrap_state
  await db
    .update(bootstrapState)
    .set({ revokedAt: new Date() })
    .where(eq(bootstrapState.attemptCount, 0));

  // 4. Generate cryptographically secure random token (32 bytes = 256 bits of entropy)
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const tokenId = 'pbt_' + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours validity

  // 5. Generate cryptographic Base32 TOTP secret and encrypt with AES-256-GCM
  const mfaSecret = generateSecureBase32Secret(20);
  const encryptedMfaSecret = encryptBootstrapMfaSecret(mfaSecret);

  // 6. Store token hash and AES-256-GCM encrypted MFA secret in bootstrap_state
  await db.insert(bootstrapState).values({
    id: tokenId,
    tokenHash,
    mfaSecretEncrypted: encryptedMfaSecret,
    expiresAt,
    attemptCount: 0,
  });

  // 7. Resolve base URL (Fail-closed: NO hardcoded domain fallback)
  const baseUrl = process.env.APP_URL?.trim() || process.env.AIS_APP_URL?.trim();
  if (!baseUrl) {
    console.error('❌ ERREUR FATALE : APP_URL est obligatoire pour générer le lien de bootstrap.');
    console.error('   Définissez la variable APP_URL dans votre environnement (ex: APP_URL=https://app.schoolhait.ht).\n');
    process.exit(1);
  }

  const bootstrapUrl = `${baseUrl.replace(/\/$/, '')}/bootstrap/platform-admin/${rawToken}`;

  console.log('✅ LIEN SECRET D’INITIALISATION GÉNÉRÉ AVEC SUCCÈS :');
  console.log('------------------------------------------------------');
  console.log(`🔗  ${bootstrapUrl}`);
  console.log('------------------------------------------------------');
  console.log(`⏳  Expiration : 24 heures (${expiresAt.toISOString()})`);
  console.log(`👤  Email autorisé : ${adminEmail}`);
  console.log('⚠️   IMPORTANT :');
  console.log('   • Ce lien est strictement à USAGE UNIQUE (One-Time Token).');
  console.log('   • Il est uniquement destiné au propriétaire de la plateforme.');
  console.log('   • Le token n’est pas stocké en clair (seul son hash SHA-256 est persisté).');
  console.log('   • Le secret MFA est chiffré au repos (AES-256-GCM).');
  console.log('   • Dès la création du compte, le bootstrap sera définitivement clos.\n');

  return bootstrapUrl;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  generateBootstrapLink()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      console.error('Erreur inattendue lors de la génération du lien :', err);
      process.exit(1);
    });
}
