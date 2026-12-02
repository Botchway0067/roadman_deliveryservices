"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import Cookies from "js-cookie";
import { api } from "./api";
import { AUTH_CHANGE_EVENT } from "./auth-events";
import type { VendorCategory } from "./marketplace";
import { isRole, type Role, type User } from "./roles";

export type { User } from "./roles";

export type RegisterInput = {
  email: string;
  full_name: string;
  password: string;
  phone?: string;
  role?: Exclude<Role, "admin">;
  business_name?: string;
  vendor_category?: VendorCategory;
};

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => void;
};

type TokenResponse = {
  access_token: string;
  refresh_token: string;
};

type JwtPayload = {
  sub?: string;
  email?: string;
  full_name?: string;
  role?: unknown;
  exp?: number;
};

const ACCESS = "roadman_access_token";
const REFRESH = "roadman_refresh_token";
const AuthContext = createContext<AuthState | null>(null);

let cachedToken: string | null | undefined;
let cachedUser: User | null = null;
let sessionReady = false;

function decodeJwt(token: string): JwtPayload | null {
  try {
    const value = token.split(".")[1];
    if (!value) return null;
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    return JSON.parse(atob(padded)) as JwtPayload;
  } catch {
    return null;
  }
}

function userFromToken(token: string, emailFallback = ""): User | null {
  const payload = decodeJwt(token);
  if (!payload?.sub || !isRole(payload.role)) return null;
  if (payload.exp && payload.exp * 1000 <= Date.now()) return null;
  return {
    id: payload.sub,
    email: payload.email ?? emailFallback,
    full_name: payload.full_name ?? "",
    role: payload.role,
    is_active: true,
  };
}

function readUser(): User | null {
  if (typeof document === "undefined") return null;
  const token = Cookies.get(ACCESS) ?? null;
  if (token === cachedToken) return cachedUser;
  cachedToken = token;
  cachedUser = token ? userFromToken(token) : null;
  return cachedUser;
}

function subscribe(callback: () => void) {
  sessionReady = true;
  window.addEventListener("storage", callback);
  window.addEventListener(AUTH_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(AUTH_CHANGE_EVENT, callback);
  };
}

function getSessionReadySnapshot() {
  return sessionReady;
}

function getServerSessionReadySnapshot() {
  return false;
}

function storeSession(data: TokenResponse, emailFallback: string): User {
  Cookies.set(ACCESS, data.access_token, {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: 1 / 48,
  });
  Cookies.set(REFRESH, data.refresh_token, {
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: 7,
  });
  const nextUser = userFromToken(data.access_token, emailFallback);
  if (!nextUser) throw new Error("The server returned an invalid session.");
  cachedToken = data.access_token;
  cachedUser = nextUser;
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  return nextUser;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const user = useSyncExternalStore(subscribe, readUser, () => null);
  const ready = useSyncExternalStore(subscribe, getSessionReadySnapshot, getServerSessionReadySnapshot);
  const profileRequestToken = useRef<string | null>(null);

  useEffect(() => {
    const token = Cookies.get(ACCESS);
    if (!user || !token || (user.email && user.full_name) || profileRequestToken.current === token) {
      return;
    }
    profileRequestToken.current = token;
    void api.get<User>("/auth/me").then(({ data }) => {
      if (Cookies.get(ACCESS) !== token) return;
      cachedUser = data;
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
    }).catch(() => {
      if (profileRequestToken.current === token) profileRequestToken.current = null;
    });
  }, [user]);

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await api.post<TokenResponse>("/auth/login", { email, password });
    return storeSession(data, email);
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const { data } = await api.post<TokenResponse>("/auth/register", input);
    return storeSession(data, input.email);
  }, []);

  const logout = useCallback(() => {
    Cookies.remove(ACCESS);
    Cookies.remove(REFRESH);
    cachedToken = null;
    cachedUser = null;
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
    window.location.assign(new URL("/", window.location.origin).href);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading: !ready, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
