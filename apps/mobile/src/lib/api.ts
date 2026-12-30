import axios from 'axios';
import { Platform } from 'react-native';

import { loadRefreshToken, saveTokens } from './storage';
import type { TokenResponse } from '@/types/api';

const fallbackBaseUrl = Platform.select({
  android: 'http://10.0.2.2:8000/api/v1',
  default: 'http://localhost:8000/api/v1',
});

export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_URL?.trim() || fallbackBaseUrl).replace(
  /\/+$/,
  '',
);

export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) {
    return url;
  }
  if (url.startsWith('/')) {
    const origin = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
    return `${origin}${url}`;
  }
  return url;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 25_000,
  headers: { Accept: 'application/json' },
});

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setRefreshToken(token: string | null) {
  refreshToken = token;
}

export function setSessionTokens(tokens: TokenResponse) {
  accessToken = tokens.access_token;
  refreshToken = tokens.refresh_token;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function refreshSession(): Promise<string | null> {
  if (!refreshToken) return null;
  if (!refreshInFlight) {
    refreshInFlight = axios
      .post<TokenResponse>(
        `${API_BASE_URL}/auth/refresh`,
        { refresh_token: refreshToken },
        { timeout: 15_000, headers: { Accept: 'application/json' } },
      )
      .then(async ({ data }) => {
        if (!data?.access_token || !data.refresh_token) return null;
        accessToken = data.access_token;
        refreshToken = data.refresh_token;
        await saveTokens(data.access_token, data.refresh_token);
        return data.access_token;
      })
      .catch(() => null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const config = error?.config as (typeof error.config & { __roadmanRetried?: boolean }) | undefined;
    const url: string = config?.url ?? '';
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register');
    if (status === 401 && config && !isAuthAttempt && !config.__roadmanRetried) {
      const renewed = await refreshSession();
      if (renewed) {
        config.__roadmanRetried = true;
        config.headers = { ...config.headers, Authorization: `Bearer ${renewed}` };
        return api.request(config);
      }
      if (refreshToken) {
        refreshToken = null;
        accessToken = null;
      }
      unauthorizedHandler?.();
    } else if (status === 401 && !isAuthAttempt && unauthorizedHandler) {
      unauthorizedHandler();
    }
    return Promise.reject(error);
  },
);

export async function restoreRefreshToken() {
  refreshToken = await loadRefreshToken();
  return refreshToken;
}

export function getErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === 'string' && detail.trim()) return detail;
    if (Array.isArray(detail)) {
      const messages = detail
        .map((item) => (typeof item?.msg === 'string' ? item.msg : null))
        .filter(Boolean);
      if (messages.length) return messages.join('. ');
    }
    if (error.code === 'ECONNABORTED') return 'The server took too long to respond. Try again.';
    if (!error.response) {
      return 'Cannot reach RoadMan right now. Check your connection and try again.';
    }
    return error.message || 'The request failed. Try again.';
  }
  return error instanceof Error ? error.message : 'Something went wrong. Try again.';
}
