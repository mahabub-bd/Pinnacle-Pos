'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { posFetch } from '@/lib/api-client';
import { userHasAnyPermission, userHasPermission, type PermissionKey } from '@/lib/rbac';
import type { UserAccount } from '@/lib/types';

interface AuthContextValue {
  user: UserAccount | null;
  loading: boolean;
  refresh: () => Promise<UserAccount | null>;
  setUser: (user: UserAccount | null) => void;
  logout: () => Promise<void>;
  hasPermission: (permission: PermissionKey) => boolean;
  hasAnyPermission: (permissions: readonly PermissionKey[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await posFetch<{ user: UserAccount | null }>('auth/me');
      setUser(res.user);
      return res.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await posFetch('auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    } finally {
      setUser(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      refresh,
      setUser,
      logout,
      hasPermission: (permission) => userHasPermission(user?.permissions, permission),
      hasAnyPermission: (permissions) => userHasAnyPermission(user?.permissions, permissions),
    }),
    [user, loading, refresh, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return ctx;
}
