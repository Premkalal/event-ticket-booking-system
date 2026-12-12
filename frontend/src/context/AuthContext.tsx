import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { configureApiAuth } from '../api/client';
import { User } from '../api/types';

const AUTH_STORAGE_KEY = 'eventcraft_auth_session';

interface StoredSession {
  user: User;
  token: string;
}

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  setSession: (user: User, token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.user?.id) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Provides authentication state backed by localStorage.
 * Trade-off: localStorage survives page reloads cleanly across separate SPA/API origins,
 * though in production httpOnly cookies + CSRF protection are stronger against XSS.
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSessionState] = useState<StoredSession | null>(() => readStoredSession());

  const setSession = useCallback((user: User, token: string) => {
    const next: StoredSession = { user, token };
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
    setSessionState(next);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    setSessionState(null);
  }, []);

  useEffect(() => {
    configureApiAuth(
      () => session?.token ?? null,
      () => {
        logout();
      },
    );
  }, [session?.token, logout]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      isAuthenticated: Boolean(session?.token),
      isAdmin: session?.user.role === 'ADMIN',
      setSession,
      logout,
    }),
    [session, setSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
