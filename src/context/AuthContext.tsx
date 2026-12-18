import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiFetch, getPrivateKey, getPrivateKeyForPublicKey, generateE2EEKeyPair, storePrivateKey } from '../api/client';
import { firebaseSignIn, firebaseCreateOrSignIn } from '../firebaseAuth';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT' | 'PLATFORM_SUPERADMIN';
  scope?: 'PLATFORM' | 'TENANT';
  organizationId?: string | null;
  platformIdentityId?: string | null;
  publicKeyE2ee?: string | null;
  keyVersion?: number;
  keyFingerprint?: string | null;
  avatarUrl?: string | null;
  telephone?: string | null;
  mfaEnabled?: boolean;
}

export interface Organization {
  id: string;
  name: string;
  code: string;
  address?: string;
  phone?: string;
  email?: string;
  status: string;
  themeColor?: string;
}

interface AuthContextType {
  user: User | null;
  organization: Organization | null;
  isLoading: boolean;
  login: (credentials: any) => Promise<{ mfaRequired?: boolean; mfaChallengeToken?: string; message?: string } | void>;
  verifyMfa: (data: { challengeToken: string; code: string; recoveryCode?: string }) => Promise<void>;
  reauthenticate: (password: string) => Promise<string>;
  activate: (data: any) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const checkE2EEKeys = async (u: User) => {
    try {
      if (u.publicKeyE2ee) {
        // Le serveur garde l'autorité sur la clé active. Une clé locale ancienne ne doit
        // jamais remplacer silencieusement la clé publique courante d'un autre appareil.
        if (await getPrivateKeyForPublicKey(u.id, u.publicKeyE2ee)) return;
        return; // restauration explicite requise sur cet appareil
      }
      const local = await getPrivateKey(u.id);
      if (local) {
        const jwk = await window.crypto.subtle.exportKey('jwk', local);
        if (!jwk.x || !jwk.y) return;
        const publicKeyJwk = JSON.stringify({ kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y });
        await apiFetch('/auth/update-public-key', { method: 'POST', body: JSON.stringify({ publicKeyE2ee: publicKeyJwk }) });
        u.publicKeyE2ee = publicKeyJwk;
        return;
      }
      const { publicKeyJwk, privateKey } = await generateE2EEKeyPair();
      await storePrivateKey(u.id, privateKey, publicKeyJwk);
      await apiFetch('/auth/update-public-key', { method: 'POST', body: JSON.stringify({ publicKeyE2ee: publicKeyJwk }) });
      u.publicKeyE2ee = publicKeyJwk;
    } catch (err) {
      console.warn('E2EE key initialization check:', err);
    }
  };

  const refreshUser = async () => {
    try {
      const res = await apiFetch<{ user: User; organization: Organization }>('/auth/me');
      if (res.user) {
        await checkE2EEKeys(res.user);
      }
      setUser({ ...res.user, name: res.user.name || (res.user as any).fullName || '' });
      setOrganization(res.organization);
    } catch {
      setUser(null);
      setOrganization(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (credentials: any) => {
    const { email, identifier, password, schoolCode, category } = credentials || {};
    const loginIdentifier = String(identifier ?? email ?? '').trim();
    const migrateLegacyAccount = async () => {
      const migration = await apiFetch<{ email: string; emailVerified: boolean; created: boolean }>('/auth/firebase/migrate-legacy', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginIdentifier, password: String(password || ''), schoolCode, category, role: credentials?.role }),
      });
      const result = await firebaseSignIn(migration.email, String(password || ''));
      return result;
    };
    let firebaseResult;
    if (!loginIdentifier.includes('@')) {
      // Institutional IDs are not Firebase email identifiers; resolve them through the verified legacy record.
      firebaseResult = await migrateLegacyAccount();
    } else {
      try {
        firebaseResult = await firebaseSignIn(loginIdentifier, String(password || ''));
      } catch (firebaseError) {
        if (!(firebaseError instanceof Error) || !['Adresse e-mail ou mot de passe incorrect.', 'Aucun compte Firebase ne correspond à cette adresse.'].includes(firebaseError.message)) throw firebaseError;
        firebaseResult = await migrateLegacyAccount();
      }
    }
    const res = await apiFetch<any>('/auth/firebase/session', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + firebaseResult.idToken },
      body: JSON.stringify({ schoolCode, category }),
    });
    if (res.mfaRequired && res.mfaChallengeToken) {
      return {
        mfaRequired: true,
        mfaChallengeToken: res.mfaChallengeToken,
        message: res.message,
      };
    }
    if (res.user) {
      await checkE2EEKeys(res.user);
      setUser({ ...res.user, name: res.user.name || (res.user as any).fullName || '' });
      setOrganization(res.organization || null);
    }
  };

  const verifyMfa = async (data: { challengeToken: string; code: string; recoveryCode?: string }) => {
    const res = await apiFetch<any>('/auth/mfa-verify', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (res.user) {
      await checkE2EEKeys(res.user);
    }
    setUser({ ...res.user, name: res.user.name || (res.user as any).fullName || '' });
    setOrganization(res.organization || null);
  };

  const reauthenticate = async (password: string): Promise<string> => {
    if (!user?.email) throw new Error('Utilisateur non connecté.');
    const firebaseResult = await firebaseSignIn(user.email, password);
    const res = await apiFetch<{ reauthToken: string }>('/auth/reauthenticate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${firebaseResult.idToken}` },
      body: JSON.stringify({}),
    });
    return res.reauthToken;
  };

  const activate = async (data: any) => {
    const firebaseResult = await firebaseCreateOrSignIn(String(data.email || ''), String(data.password || ''));
    if (firebaseResult.isNewUser) {
      throw new Error('Un e-mail de vérification vient d’être envoyé. Vérifiez votre boîte de réception, cliquez sur le lien, puis revenez activer votre compte.');
    }
    const res = await apiFetch<any>('/auth/activate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${firebaseResult.idToken}` },
      body: JSON.stringify({ ...data, phone: data.phone || data.telephone || '' }),
    });
    setUser({ ...res.user, name: res.user.name || (res.user as any).fullName || '' });
    setOrganization(res.organization || null);
    if (res.user) await checkE2EEKeys(res.user);
  };

  const logout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch (err) {
      console.warn('Logout notification error:', err);
    } finally {
      setUser(null);
      setOrganization(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        organization,
        isLoading,
        login,
        verifyMfa,
        reauthenticate,
        activate,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
