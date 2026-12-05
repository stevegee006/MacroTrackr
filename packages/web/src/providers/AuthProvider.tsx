'use client';

import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { ApiError, apiFetch, setAccessToken, setRefreshToken, getRefreshToken, refreshSession } from '@/lib/api-client';
import type { User } from '@macrotracker/shared';

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  mustChangePassword?: boolean;
}

interface LoginResult {
  mustChangePassword: boolean;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<LoginResult>;
  loginWithTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  register: (email: string, password: string, displayName?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Signed in on this device, but the server couldn't be reached to resume. */
  connectionError: boolean;
  /** Try resuming the session again after a connection error. */
  retrySession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const [connectionError, setConnectionError] = useState(false);

  // Only a 401 means the session is really gone; a network error or a server
  // restart must not sign the user out.
  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ data: User }>('/users/me');
      setUser(res.data);
      setConnectionError(false);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setUser(null);
        setAccessToken(null);
        setRefreshToken(null);
      } else {
        setConnectionError(true);
      }
    }
  }, []);

  // Resume the session from the stored refresh token. Retries a few times
  // when the server can't be reached (the app often relaunches before the
  // network is back, or while the server is redeploying) and keeps the token
  // either way; only a rejected token signs the user out.
  const resumeSession = useCallback(async () => {
    if (!getRefreshToken()) return;
    const waits = [0, 1000, 2500, 5000];
    for (const wait of waits) {
      if (wait) await new Promise((r) => setTimeout(r, wait));
      const result = await refreshSession();
      if (result === 'ok') {
        await refreshUser();
        return;
      }
      if (result === 'invalid') {
        setConnectionError(false);
        return;
      }
    }
    setConnectionError(true);
  }, [refreshUser]);

  useEffect(() => {
    resumeSession().finally(() => setIsLoading(false));
  }, [resumeSession]);

  const retrySession = useCallback(async () => {
    setIsLoading(true);
    setConnectionError(false);
    await resumeSession();
    setIsLoading(false);
  }, [resumeSession]);

  const login = async (email: string, password: string, rememberMe?: boolean): Promise<LoginResult> => {
    const res = await apiFetch<{ data: AuthTokens }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, rememberMe }),
    });
    setAccessToken(res.data.accessToken);
    setRefreshToken(res.data.refreshToken);

    if (res.data.mustChangePassword) {
      return { mustChangePassword: true };
    }

    await refreshUser();
    return { mustChangePassword: false };
  };

  const loginWithTokens = async (accessToken: string, refreshToken: string) => {
    setAccessToken(accessToken);
    setRefreshToken(refreshToken);
    await refreshUser();
  };

  const register = async (email: string, password: string, displayName?: string) => {
    const res = await apiFetch<{ data: AuthTokens }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName }),
    });
    setAccessToken(res.data.accessToken);
    setRefreshToken(res.data.refreshToken);
    await refreshUser();
  };

  const logout = async () => {
    const refreshToken = getRefreshToken();
    try {
      await apiFetch('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // ignore
    }
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, loginWithTokens, register, logout, refreshUser, connectionError, retrySession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
