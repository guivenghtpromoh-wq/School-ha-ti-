import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Organization } from '../types/index.ts';
import { apiRequest } from '../api/client.ts';
import { generateE2EEKeyPair, loadPrivateKey, savePrivateKey } from '../utils/crypto.ts';

export interface LoginResult {
  mfaRequired?: boolean;
  mfaChallengeToken?: string;
  message?: string;
}

interface AuthContextType {
  user: User | null;
  organization: Organization | null;
  isLoading: boolean;
  login: (credentials: { schoolCode?: string; identifier: string; password: string; role?: string; category?: string }) => Promise<LoginResult | void>;
  verifyMfa: (data: { mfaChallengeToken: string; mfaCode: string }) => Promise<void>;
  reauthenticate: (password: string) => Promise<string>;
  activate: (data: { code: string; password: string; email?: string; phone?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Initialize or check E2EE keys
  const ensureE2EEKeys = async (u: User) => {
    try {
      const privKey = await loadPrivateKey(u.id);
      if (!privKey) {
        const { publicKeyJwk, privateKey } = await generateE2EEKeyPair();
        await savePrivateKey(u.id, privateKey);
        await apiRequest('/auth/update-public-key', {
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
      const data = await apiRequest<{ user: User; organization: Organization }>('/auth/me');
      setUser(data.user);
      setOrganization(data.organization);
      await ensureE2EEKeys(data.user);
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

  const login = async (credentials: { schoolCode?: string; identifier: string; password: string; role?: string; category?: string }) => {
    setIsLoading(true);
    try {
      const data = await apiRequest<{ user?: User; organization?: Organization; mfaRequired?: boolean; mfaChallengeToken?: string; message?: string }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });

      if (data.mfaRequired && data.mfaChallengeToken) {
        return {
          mfaRequired: true,
          mfaChallengeToken: data.mfaChallengeToken,
          message: data.message,
        };
      }

      if (data.user && data.organization) {
        setUser(data.user);
        setOrganization(data.organization);
        await ensureE2EEKeys(data.user);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const verifyMfa = async (payload: { mfaChallengeToken: string; mfaCode: string }) => {
    setIsLoading(true);
    try {
      const data = await apiRequest<{ user: User; organization: Organization }>('/auth/mfa-verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setUser(data.user);
      setOrganization(data.organization);
      await ensureE2EEKeys(data.user);
    } finally {
      setIsLoading(false);
    }
  };

  const reauthenticate = async (password: string): Promise<string> => {
    const res = await apiRequest<{ success: boolean; reauthToken: string }>('/auth/reauthenticate', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    return res.reauthToken;
  };

  const activate = async (data: { code: string; password: string; email?: string; phone?: string }) => {
    setIsLoading(true);
    try {
      const res = await apiRequest<{ user: User; organization: Organization }>('/auth/activate', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      setUser(res.user);
      setOrganization(res.organization);
      await ensureE2EEKeys(res.user);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch (err) {
      console.warn('Logout notification error', err);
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

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
