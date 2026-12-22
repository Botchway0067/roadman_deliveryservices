import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  api,
  restoreRefreshToken,
  setAccessToken,
  setRefreshToken,
  setSessionTokens,
  setUnauthorizedHandler,
} from './api';
import { removeDeviceFromPush } from './push';
import { clearTokens, loadAccessToken, saveTokens } from './storage';
import type { AuthUser, TokenResponse, UserRole, VendorCategory } from '@/types/api';

export type RegisterInput = {
  email: string;
  full_name: string;
  password: string;
  phone?: string | null;
  role: Extract<UserRole, 'customer' | 'vendor' | 'rider'>;
  business_name?: string | null;
  vendor_category?: VendorCategory | null;
};

type AuthContextValue = {
  user: AuthUser | null;
  hydrated: boolean;
  signIn: (email: string, password: string) => Promise<AuthUser>;
  register: (input: RegisterInput) => Promise<AuthUser>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const establishSession = useCallback(async (tokens: TokenResponse) => {
    await saveTokens(tokens.access_token, tokens.refresh_token);
    setSessionTokens(tokens);
    const { data } = await api.get<AuthUser>('/auth/me');
    setUser(data);
    return data;
  }, []);

  const signOut = useCallback(async () => {
    // Unregister this phone while the access token is still valid so the next
    // account on this device does not receive the previous user's order pushes.
    try {
      await removeDeviceFromPush();
    } catch {
      // Signing out must succeed even when the device is offline.
    }
    setAccessToken(null);
    setRefreshToken(null);
    setUser(null);
    await clearTokens();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [token] = await Promise.all([loadAccessToken(), restoreRefreshToken()]);
        if (token) {
          setAccessToken(token);
          const { data } = await api.get<AuthUser>('/auth/me');
          if (!cancelled) setUser(data);
        }
      } catch {
        setAccessToken(null);
        setRefreshToken(null);
        await clearTokens();
      } finally {
        if (!cancelled) setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void signOut();
    });
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const { data } = await api.post<TokenResponse>('/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      });
      return establishSession(data);
    },
    [establishSession],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const { data } = await api.post<TokenResponse>('/auth/register', {
        email: input.email.trim().toLowerCase(),
        full_name: input.full_name.trim(),
        password: input.password,
        phone: input.phone?.trim() || null,
        role: input.role,
        business_name: input.role === 'vendor' ? input.business_name?.trim() || input.full_name.trim() : null,
        vendor_category: input.role === 'vendor' ? input.vendor_category ?? 'food' : null,
      });
      return establishSession(data);
    },
    [establishSession],
  );

  const refreshUser = useCallback(async () => {
    const { data } = await api.get<AuthUser>('/auth/me');
    setUser(data);
  }, []);

  const value = useMemo(
    () => ({ user, hydrated, signIn, register, signOut, refreshUser }),
    [user, hydrated, signIn, register, signOut, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
