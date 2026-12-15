import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';

const APP_NAME = 'school-haiti-firebase-admin';
let cachedAuth: Auth | null = null;

/** Server-only Firebase Admin access. Credentials must come from a private runtime secret or workload identity. */
export function getFirebaseAdminAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const configuredProjectId = process.env.FIREBASE_PROJECT_ID?.trim();
  let serviceAccount: Record<string, any> | null = null;

  if (rawServiceAccount) {
    try { serviceAccount = JSON.parse(rawServiceAccount); }
    catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON doit contenir un JSON de compte de service valide.'); }
    if (typeof serviceAccount.private_key === 'string') serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('Le compte de service Firebase doit contenir project_id, client_email et private_key.');
    }
  }

  const projectId = configuredProjectId || serviceAccount?.project_id;
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID est obligatoire pour Firebase Admin.');
  if (serviceAccount?.project_id && serviceAccount.project_id !== projectId) {
    throw new Error('FIREBASE_PROJECT_ID ne correspond pas au compte de service fourni.');
  }

  let app = getApps().find((candidate) => candidate.name === APP_NAME);
  if (!app) {
    const credential = serviceAccount ? cert(serviceAccount as any) : applicationDefault();
    app = initializeApp({ credential, projectId }, APP_NAME);
  }
  cachedAuth = getAuth(app);
  return cachedAuth;
}
