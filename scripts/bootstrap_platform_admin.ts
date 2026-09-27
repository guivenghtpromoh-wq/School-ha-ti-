import readline from 'readline';
import crypto from 'crypto';
import { db, initDatabase } from '../src/db/index.ts';
import { organizations, users, platformPermissions, platformIdentities, platformSystemSettings, auditLogs } from '../src/db/schema.ts';
import { hashPassword } from '../src/server/auth.ts';
import { eq } from 'drizzle-orm';

const rawAuthorizedEmail = process.env.PLATFORM_ADMIN_EMAIL?.trim();

if (!rawAuthorizedEmail) {
  console.error('❌ ERREUR FATALE : La variable d’environnement PLATFORM_ADMIN_EMAIL est obligatoire et absente.');
  console.error('   Définissez PLATFORM_ADMIN_EMAIL dans l’environnement avant d’exécuter le bootstrap.');
  process.exit(1);
}

const AUTHORIZED_EMAIL: string = rawAuthorizedEmail;

const ALL_PLATFORM_PERMISSIONS = [
  'platform.schools.read',
  'platform.schools.create',
  'platform.schools.update',
  'platform.schools.suspend',
  'platform.schools.archive',
  'platform.requests.read',
  'platform.requests.review',
  'platform.requests.approve',
  'platform.requests.reject',
  'platform.users.read',
  'platform.personnel.read',
  'platform.personnel.manage',
  'platform.support.manage',
  'platform.reports.read',
  'platform.audit.read',
  'platform.security.manage',
];

function hiddenQuestion(query: string): Promise<string> {
  return new Promise((resolve) => {
    // If running in automated environment with env var provided
    if (process.env.BOOTSTRAP_PASSWORD && query.toLowerCase().includes('mot de passe')) {
      resolve(process.env.BOOTSTRAP_PASSWORD);
      return;
    }

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    const stdin = process.stdin;
    process.stdout.write(query);

    let password = '';
    const onData = (char: Buffer) => {
      const str = char.toString('utf-8');
      if (str === '\r' || str === '\n' || str === '\r\n') {
        stdin.removeListener('data', onData);
        if (stdin.isTTY) stdin.setRawMode(false);
        process.stdout.write('\n');
        rl.close();
        resolve(password);
      } else if (str === '\u0003') { // Ctrl+C
        process.exit(1);
      } else if (str === '\b' || str === '\x7f') { // Backspace
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        password += str;
        process.stdout.write('*');
      }
    };

    if (stdin.isTTY) {
      stdin.setRawMode(true);
      stdin.resume();
      stdin.on('data', onData);
    } else {
      rl.question('', (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    }
  });
}

function promptQuestion(query: string): Promise<string> {
  if (process.env.BOOTSTRAP_NON_INTERACTIVE === 'true') {
    return Promise.resolve('O');
  }
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(query, (ans) => {
      rl.close();
      resolve(ans.trim());
    });
  });
}

export async function bootstrapPlatformAdmin() {
  console.log('\n======================================================');
  console.log('   SCHOOL HAÏT — BOOTSTRAP DU PLATFORM ADMIN          ');
  console.log('   « Tout l’établissement. Un seul système. »         ');
  console.log('======================================================\n');

  await initDatabase();

  // 0. Directive 13 & 14: Verify if bootstrap is already sealed
  const settingsRecord = await db
    .select()
    .from(platformSystemSettings)
    .where(eq(platformSystemSettings.key, 'platform_bootstrap_completed'))
    .limit(1);

  if (settingsRecord.length > 0 && settingsRecord[0].value === 'true') {
    console.error('❌ ERREUR DE SÉCURITÉ : Le bootstrap de la plateforme est définitivement clos.');
    console.error('   L’administrateur principal de SCHOOL HAÏT a déjà été initialisé.');
    console.error('   Aucune nouvelle création de Platform Admin n’est autorisée.\n');
    process.exit(1);
  }

  // 1. Confirmation de l'adresse autorisée
  console.log(`[Étape 1/5] Identité autorisée de la plateforme : ${AUTHORIZED_EMAIL}`);
  const confirmEmail = await promptQuestion(`Confirmer l'adresse autorisée [${AUTHORIZED_EMAIL}] (O/n) : `);
  if (confirmEmail.toLowerCase() === 'n') {
    console.error('Abandon : Seule l’adresse autorisée peut initialiser le Platform Admin.');
    process.exit(1);
  }

  // Vérifier si un compte Platform Admin existe déjà
  const existingUsers = await db
    .select()
    .from(users)
    .where(eq(users.email, AUTHORIZED_EMAIL))
    .limit(1);

  if (existingUsers.length > 0) {
    const existing = existingUsers[0];
    if (existing.role === 'PLATFORM_ADMIN') {
      console.log('\n[INFO] Un compte Platform Admin existe déjà pour cette adresse.');
      console.log(`ID : ${existing.id} | Statut : ${existing.isActive ? 'ACTIF' : 'INACTIF'}`);
      console.log('Aucun doublon n’a été créé. Pour réinitialiser le mot de passe, utilisez la procédure administrative.');
      return;
    } else {
      console.error(`\n[ERREUR] Un utilisateur avec cet email existe déjà avec le rôle : ${existing.role}.`);
      process.exit(1);
    }
  }

  // 2. Saisie du mot de passe masqué
  console.log('\n[Étape 2/5] Définition du mot de passe sécurisé du Platform Admin :');
  const password = await hiddenQuestion('Mot de passe Platform Admin (min. 12 caractères) : ');
  if (!password || password.length < 12) {
    console.error('\n[ERREUR] Le mot de passe doit comporter au moins 12 caractères.');
    process.exit(1);
  }

  // 3. Confirmation du mot de passe
  console.log('[Étape 3/5] Confirmation du mot de passe :');
  const confirmPassword = await hiddenQuestion('Confirmer le mot de passe : ');
  if (password !== confirmPassword) {
    console.error('\n[ERREUR] Les mots de passe ne correspondent pas.');
    process.exit(1);
  }

  // 4. Configuration MFA
  console.log('\n[Étape 4/5] Configuration Multi-Factor Authentication (MFA) :');
  const mfaSecretBytes = crypto.randomBytes(20);
  const mfaSecretHex = mfaSecretBytes.toString('hex');
  console.log(`Clé secrète de secours MFA générée : ${mfaSecretHex.slice(0, 16).toUpperCase()}`);
  console.log('MFA activée par défaut pour le compte Platform Admin.');

  // 5. Création et provisionnement sécurisé (Identité globale sans fausse organisation)
  console.log('\n[Étape 5/5] Provisionnement sécurisé du compte Platform Admin...');

  const userId = 'usr_plat_' + crypto.randomUUID();
  const passwordHash = await hashPassword(password);

  await db.transaction(async (tx: any) => {
    // Insérer l'utilisateur avec organizationId = NULL (identifiant global)
    await tx.insert(users).values({
      id: userId,
      organizationId: null,
      institutionalId: null,
      email: AUTHORIZED_EMAIL,
      passwordHash,
      role: null, // No school role
      fullName: 'Super Administrateur Plateforme',
      phone: '',
      avatarUrl: '',
      mfaSecret: '',
      mfaEnabled: true,
      isActive: true,
    });

    // Créer l'identité dédiée Platform Identity (Directives 4 & 5)
    const platformIdentityId = 'pid_' + crypto.randomUUID();
    await tx.insert(platformIdentities).values({
      id: platformIdentityId,
      userId,
      status: 'ACTIVE',
      mfaEnabled: true,
      mfaSecret: mfaSecretHex,
    });

    // Assigner l'ensemble des permissions plateforme liées à l'identité plateforme
    for (const perm of ALL_PLATFORM_PERMISSIONS) {
      await tx.insert(platformPermissions).values({
        id: 'pp_' + crypto.randomUUID(),
        platformIdentityId,
        permission: perm,
      });
    }

    // Enregistrer la finalisation du bootstrap (Directive 14)
    await tx.insert(platformSystemSettings).values({
      key: 'platform_bootstrap_completed',
      value: 'true',
    }).onConflictDoUpdate({
      target: platformSystemSettings.key,
      set: { value: 'true', updatedAt: new Date() },
    });

    // Journal d'audit d'initialisation
    await tx.insert(auditLogs).values({
      id: 'aud_' + crypto.randomUUID(),
      organizationId: null,
      userId,
      action: 'BOOTSTRAP_PLATFORM_ADMIN',
      entity: 'PLATFORM_ADMIN',
      entityId: userId,
      details: `Bootstrap sécurisé du Platform Admin (${AUTHORIZED_EMAIL}) avec permissions complètes et MFA activée.`,
      ip: '127.0.0.1 (CLI)',
    });
  });

  console.log('\n[SUCCÈS] Le compte Platform Admin a été provisionné avec succès !');
  console.log(`Email : ${AUTHORIZED_EMAIL}`);
  console.log(`Rôle : PLATFORM_ADMIN`);
  console.log(`Permissions accordées : ${ALL_PLATFORM_PERMISSIONS.length}`);
  console.log('======================================================\n');
}

if (process.argv[1]?.includes('bootstrap_platform_admin.ts') || process.env.RUN_BOOTSTRAP_NOW === 'true') {
  bootstrapPlatformAdmin()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Erreur fatale lors du bootstrap Platform Admin :', err);
      process.exit(1);
    });
}
