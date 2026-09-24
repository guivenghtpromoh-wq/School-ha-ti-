import React, { createContext, useContext, useState, useEffect } from 'react';
import { User, Organization } from '../types/index.ts';
import { apiRequest, getAuthToken, setAuthToken, clearAuthToken } from '../api/client.ts';
import { generateE2EEKeyPair, loadPrivateKey, savePrivateKey } from '../utils/crypto.ts';

interface AuthContextType {
  user: User | null;
  organization: Organization | null;
  isLoading: boolean;
  login: (credentials: { identifier: string; password: string; role?: string }) => Promise<void>;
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
      let privKey = await loadPrivateKey(u.id);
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
      console.error('Failed to initialize E2EE keys', err);
    }
  };

  const refreshUser = async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setOrganization(null);
      setIsLoading(false);
      return;
    }

    try {
      const data = await apiRequest<{ user: User; organization: Organization }>('/auth/me');
      setUser(data.user);
      setOrganization(data.organization);
      await ensureE2EEKeys(data.user);
    } catch (err) {
      console.warn('Session expired or invalid token', err);
      clearAuthToken();
      setUser(null);
      setOrganization(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (credentials: { identifier: string; password: string; role?: string }) => {
    setIsLoading(true);
    try {
      const data = await apiRequest<{ token: string; user: User; organization: Organization }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify(credentials),
      });
      setAuthToken(data.token);
      setUser(data.user);
      setOrganization(data.organization);
      await ensureE2EEKeys(data.user);
    } finally {
      setIsLoading(false);
    }
  };

  const activate = async (data: { code: string; password: string; email?: string; phone?: string }) => {
    setIsLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: User; organization: Organization }>('/auth/activate', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      setAuthToken(res.token);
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
      console.warn('Logout API notification error', err);
    } finally {
      clearAuthToken();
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
