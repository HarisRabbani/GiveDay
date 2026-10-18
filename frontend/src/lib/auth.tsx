import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { authApi } from '../api/auth';
import { ApiError } from '../api/client';
import type { CurrentUser } from '../api/types';

const CURRENT_USER_QUERY_KEY = ['auth', 'me'] as const;

async function fetchCurrentUser(): Promise<CurrentUser | null> {
  try {
    return await authApi.me();
  } catch (error) {
    // Anonymous visitors get a 401 from /auth/me — that's not a loading error,
    // it just means there's no signed-in user.
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

interface AuthContextValue {
  user: CurrentUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<CurrentUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  hasRole: (role: string) => boolean;
  isAdmin: boolean;
  isOrganisationMember: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const { data: user, isLoading } = useQuery({
    queryKey: CURRENT_USER_QUERY_KEY,
    queryFn: fetchCurrentUser,
    staleTime: 60_000,
  });

  const login = useCallback(
    async (email: string, password: string) => {
      const loggedInUser = await authApi.login({ email, password });
      queryClient.setQueryData(CURRENT_USER_QUERY_KEY, loggedInUser);
      return loggedInUser;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    await authApi.logout();
    queryClient.setQueryData(CURRENT_USER_QUERY_KEY, null);
  }, [queryClient]);

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: CURRENT_USER_QUERY_KEY });
  }, [queryClient]);

  const hasRole = useCallback((role: string) => user?.roles.includes(role) ?? false, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: user ?? null,
      isLoading,
      login,
      logout,
      refresh,
      hasRole,
      isAdmin: user?.roles.includes('PLATFORM_ADMIN') ?? false,
      isOrganisationMember: (user?.organisations.length ?? 0) > 0,
    }),
    [user, isLoading, login, logout, refresh, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
