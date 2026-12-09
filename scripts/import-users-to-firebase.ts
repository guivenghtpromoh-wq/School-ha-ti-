import dotenv from 'dotenv';
dotenv.config();

import { db } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import { getFirebaseAdminAuth } from '../src/server/firebaseAdmin.ts';

const APPLY = process.argv.includes('--apply');
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LOCAL_ACTIVATION_DOMAIN = '@activation.schoolhait.local';

function isNotFound(error: any): boolean { return error?.code === 'auth/user-not-found'; }

async function main() {
  if (!process.env.FIREBASE_PROJECT_ID?.trim()) throw new Error('FIREBASE_PROJECT_ID est obligatoire.');
  const auth = getFirebaseAdminAuth();
  const rows = await db.select({
    id: users.id, email: users.email, passwordHash: users.passwordHash, isActive: users.isActive,
  }).from(users);

  const emailGroups = new Map<string, typeof rows>();
  for (const user of rows) {
    const email = user.email.trim().toLowerCase();
    emailGroups.set(email, [...(emailGroups.get(email) || []), user]);
  }
  const duplicateEmails = new Set([...emailGroups.entries()].filter(([, group]) => group.length > 1).map(([email]) => email));

  const candidates: Array<{ uid: string; email: string; passwordHash: Buffer; disabled: boolean }> = [];
  let skippedInvalid = 0, skippedDuplicates = 0, skippedConflicts = 0;

  for (const user of rows) {
    const email = user.email.trim().toLowerCase();
    if (!user.id || user.id.length > 128 || !EMAIL_PATTERN.test(email) ||
        email.endsWith(LOCAL_ACTIVATION_DOMAIN) || !/^\$2[aby]\$\d{2}\$/.test(user.passwordHash)) {
      skippedInvalid++; continue;
    }
    if (duplicateEmails.has(email)) { skippedDuplicates++; continue; }

    try {
      const existingUid = await auth.getUser(user.id).catch((error) => {
        if (isNotFound(error)) return null;
        throw error;
      });
      if (existingUid && existingUid.email?.toLowerCase() !== email) { skippedConflicts++; continue; }

      const existingEmail = await auth.getUserByEmail(email).catch((error) => {
        if (isNotFound(error)) return null;
        throw error;
      });
      if (existingEmail && existingEmail.uid !== user.id) { skippedConflicts++; continue; }
    } catch (error) {
      throw new Error('Impossible de vérifier les comptes déjà présents dans Firebase. Import interrompu sans écriture.', { cause: error });
    }

    candidates.push({ uid: user.id, email, passwordHash: Buffer.from(user.passwordHash, 'utf8'), disabled: !user.isActive });
  }

  console.log('Précontrôle de migration Firebase');
  console.log('Comptes PostgreSQL analysés : ' + rows.length);
  console.log('Comptes importables : ' + candidates.length);
  console.log('Ignorés (e-mail invalide, adresse locale ou hash non BCRYPT) : ' + skippedInvalid);
  console.log('Ignorés (e-mail présent dans plusieurs établissements) : ' + skippedDuplicates);
  console.log('Ignorés (conflit avec un compte Firebase existant) : ' + skippedConflicts);

  if (!APPLY) {
    console.log('Aucune donnée modifiée. Relancez avec --apply uniquement après sauvegarde et validation du rapport.');
    return;
  }

  let imported = 0, failures = 0;
  for (let offset = 0; offset < candidates.length; offset += 1000) {
    const result = await auth.importUsers(candidates.slice(offset, offset + 1000), { hash: { algorithm: 'BCRYPT' } });
    imported += result.successCount;
    failures += result.failureCount;
    for (const failure of result.errors) console.error('Échec d’import à l’index de lot ' + failure.index + ': ' + failure.error.message);
  }
  console.log('Import Firebase terminé : ' + imported + ' réussi(s), ' + failures + ' échec(s).');
  if (failures || skippedDuplicates || skippedConflicts || skippedInvalid) process.exitCode = 2;
}

main().catch((error) => {
  console.error('Migration Firebase interrompue :', error?.message || 'erreur inconnue');
  process.exitCode = 1;
});
