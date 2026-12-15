const API_KEY = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
const API_ROOT = 'https://identitytoolkit.googleapis.com/v1';

function requireApiKey(): string {
  if (!API_KEY) throw new Error('Firebase n’est pas configuré dans les variables publiques du frontend.');
  return API_KEY;
}

async function firebaseRequest<T>(method: string, payload: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${API_ROOT}/${method}?key=${encodeURIComponent(requireApiKey())}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = String(data?.error?.message || '');
    const messages: Record<string, string> = {
      EMAIL_EXISTS: 'Cette adresse e-mail possède déjà un compte Firebase.',
      INVALID_LOGIN_CREDENTIALS: 'Adresse e-mail ou mot de passe incorrect.',
      EMAIL_NOT_FOUND: 'Aucun compte Firebase ne correspond à cette adresse.',
      INVALID_PASSWORD: 'Adresse e-mail ou mot de passe incorrect.',
      WEAK_PASSWORD: 'Le mot de passe doit contenir au moins 6 caractères.',
      TOO_MANY_ATTEMPTS_TRY_LATER: 'Trop de tentatives. Réessayez plus tard.',
      USER_DISABLED: 'Ce compte Firebase est désactivé.',
      EXPIRED_OOB_CODE: 'Le lien de réinitialisation a expiré.',
      INVALID_OOB_CODE: 'Le lien de réinitialisation est invalide ou déjà utilisé.',
    };
    throw new Error(messages[code] || 'Firebase n’a pas pu terminer cette opération.');
  }
  return data as T;
}

export interface FirebaseAuthResult {
  localId: string;
  email: string;
  idToken: string;
  refreshToken: string;
  expiresIn: string;
}

export async function firebaseSignIn(email: string, password: string): Promise<FirebaseAuthResult> {
  return firebaseRequest<FirebaseAuthResult>('accounts:signInWithPassword', {
    email: email.trim().toLowerCase(), password, returnSecureToken: true,
  });
}

export async function firebaseSignUp(email: string, password: string): Promise<FirebaseAuthResult> {
  return firebaseRequest<FirebaseAuthResult>('accounts:signUp', {
    email: email.trim().toLowerCase(), password, returnSecureToken: true,
  });
}

export async function firebaseSendEmailVerification(idToken: string): Promise<void> {
  await firebaseRequest('accounts:sendOobCode', { requestType: 'VERIFY_EMAIL', idToken });
}


export async function firebaseGetEmailVerificationStatus(idToken: string): Promise<boolean> {
  const result = await firebaseRequest<{ users?: Array<{ emailVerified?: boolean }> }>('accounts:lookup', { idToken });
  return result.users?.[0]?.emailVerified === true;
}

export async function firebaseSendPasswordReset(email: string): Promise<void> {
  await firebaseRequest('accounts:sendOobCode', {
    requestType: 'PASSWORD_RESET', email: email.trim().toLowerCase(),
  });
}

export async function firebaseConfirmPasswordReset(oobCode: string, newPassword: string): Promise<{ email?: string }> {
  return firebaseRequest<{ email?: string }>('accounts:resetPassword', { oobCode, newPassword });
}

export async function firebaseApplyEmailVerification(oobCode: string): Promise<{ email?: string; emailVerified?: boolean }> {
  return firebaseRequest<{ email?: string; emailVerified?: boolean }>('accounts:update', { oobCode, returnSecureToken: true });
}


export async function firebaseCreateOrSignIn(email: string, password: string): Promise<FirebaseAuthResult & { isNewUser: boolean }> {
  try {
    const created = await firebaseSignUp(email, password);
    await firebaseSendEmailVerification(created.idToken);
    return { ...created, isNewUser: true };
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('possède déjà un compte Firebase')) throw error;
    const existing = await firebaseSignIn(email, password);
    return { ...existing, isNewUser: false };
  }
}

export async function firebaseDeleteCurrentAccount(idToken: string): Promise<void> {
  await firebaseRequest('accounts:delete', { idToken });
}
