import { eq } from 'drizzle-orm';
import { db, initDatabase } from '../src/db/index.ts';
import { platformBootstrapTokens, platformIdentities } from '../src/db/schema.ts';
import { decryptBootstrapMfaSecret, encryptBootstrapMfaSecret } from '../src/server/crypto.ts';

async function main() {
  const oldKey = process.env.BOOTSTRAP_ENCRYPTION_KEY?.trim();
  const nextKey = process.env.BOOTSTRAP_ENCRYPTION_KEY_NEXT?.trim();

  if (!oldKey || !nextKey || oldKey === nextKey) {
    throw new Error('Définir deux clés distinctes : BOOTSTRAP_ENCRYPTION_KEY (ancienne) et BOOTSTRAP_ENCRYPTION_KEY_NEXT (nouvelle).');
  }
  if (process.env.CONFIRM_BOOTSTRAP_KEY_ROTATION !== 'YES') {
    throw new Error('Opération bloquée. Après sauvegarde vérifiée, définir CONFIRM_BOOTSTRAP_KEY_ROTATION=YES pour confirmer.');
  }

  process.env.BOOTSTRAP_ENCRYPTION_KEY = oldKey;
  await initDatabase();

  const identities = await db.select({ id: platformIdentities.id, mfaSecret: platformIdentities.mfaSecret }).from(platformIdentities);
  const bootstrapTokens = await db.select({
    tokenHash: platformBootstrapTokens.tokenHash,
    mfaSecretEncrypted: platformBootstrapTokens.mfaSecretEncrypted,
  }).from(platformBootstrapTokens);

  let identityCount = 0;
  let tokenCount = 0;

  await db.transaction(async (tx: any) => {
    for (const row of identities) {
      const encrypted = row.mfaSecret?.trim();
      if (!encrypted) continue;
      if (!encrypted.startsWith('enc:v1:')) {
        throw new Error('Une identité plateforme contient un secret MFA non chiffré ; transaction annulée.');
      }
      process.env.BOOTSTRAP_ENCRYPTION_KEY = oldKey;
      const plaintext = decryptBootstrapMfaSecret(encrypted);
      process.env.BOOTSTRAP_ENCRYPTION_KEY = nextKey;
      const replacement = encryptBootstrapMfaSecret(plaintext);
      await tx.update(platformIdentities).set({ mfaSecret: replacement }).where(eq(platformIdentities.id, row.id));
      identityCount += 1;
    }

    for (const row of bootstrapTokens) {
      const encrypted = row.mfaSecretEncrypted?.trim();
      if (!encrypted) continue;
      if (!encrypted.startsWith('enc:v1:')) {
        throw new Error('Un jeton de bootstrap contient un secret MFA non chiffré ; transaction annulée.');
      }
      process.env.BOOTSTRAP_ENCRYPTION_KEY = oldKey;
      const plaintext = decryptBootstrapMfaSecret(encrypted);
      process.env.BOOTSTRAP_ENCRYPTION_KEY = nextKey;
      const replacement = encryptBootstrapMfaSecret(plaintext);
      await tx.update(platformBootstrapTokens)
        .set({ mfaSecretEncrypted: replacement })
        .where(eq(platformBootstrapTokens.tokenHash, row.tokenHash));
      tokenCount += 1;
    }
  });

  console.info(`Rotation terminée : ${identityCount} identité(s) plateforme et ${tokenCount} jeton(s) de bootstrap rechiffré(s).`);
  console.info('La nouvelle clé doit maintenant remplacer BOOTSTRAP_ENCRYPTION_KEY dans le coffre de secrets. Retirer BOOTSTRAP_ENCRYPTION_KEY_NEXT après vérification MFA.');
}

main().catch((error) => {
  console.error('Rotation interrompue ; aucune valeur secrète ne sera affichée.');
  console.error(error instanceof Error ? error.message : 'Erreur inconnue.');
  process.exitCode = 1;
});
