import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiFetch, getPrivateKey, generateE2EEKeyPair, storePrivateKey } from '../api/client';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT' | 'PLATFORM_SUPERADMIN';
  scope?: 'PLATFORM' | 'TENANT';
  organizationId?: string | null;
  platformIdentityId?: string | null;
  publicKeyE2ee?: string | null;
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
      if (!await getPrivateKey(u.id)) {
        const { publicKeyJwk, privateKey } = await generateE2EEKeyPair();
        await storePrivateKey(u.id, privateKey);
        await apiFetch('/auth/update-public-key', {
          method: 'POST',
          body: JSON.stringify({ publicKeyE2ee: publicKeyJwk }),
        });
        u.publicKeyE2ee = publicKeyJwk;
      }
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
    const { email, identifier, ...loginOptions } = credentials || {};
    const res = await apiFetch<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ ...loginOptions, identifier: String(identifier ?? email ?? '').trim() }),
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
    const res = await apiFetch<{ reauthToken: string }>('/auth/reauthenticate', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    return res.reauthToken;
  };

  const activate = async (data: any) => {
    const res = await apiFetch<any>('/auth/activate', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    setUser({ ...res.user, name: res.user.name || (res.user as any).fullName || '' });
    setOrganization(res.organization || null);
    if (res.user) {
      await checkE2EEKeys(res.user);
    }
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
