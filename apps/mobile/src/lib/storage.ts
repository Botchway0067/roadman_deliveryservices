import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const ACCESS_KEY = 'roadman_access_token';
const REFRESH_KEY = 'roadman_refresh_token';
const PUSH_TOKEN_KEY = 'roadman_push_token';
const PUSH_PREFERENCE_KEY = 'roadman_push_preference';

async function setItem(key: string, value: string) {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Storage can be unavailable in private browsing.
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string) {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function removeItem(key: string) {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

export async function saveTokens(accessToken: string, refreshToken: string) {
  await Promise.all([setItem(ACCESS_KEY, accessToken), setItem(REFRESH_KEY, refreshToken)]);
}

export async function loadAccessToken() {
  return getItem(ACCESS_KEY);
}

export async function loadRefreshToken() {
  return getItem(REFRESH_KEY);
}

export async function clearTokens() {
  await Promise.all([removeItem(ACCESS_KEY), removeItem(REFRESH_KEY)]);
}

export async function savePushToken(token: string) {
  await setItem(PUSH_TOKEN_KEY, token);
}

export async function loadPushToken() {
  return getItem(PUSH_TOKEN_KEY);
}

export async function clearPushToken() {
  await removeItem(PUSH_TOKEN_KEY);
}

export async function savePushPreference(value: 'enabled' | 'disabled') {
  await setItem(PUSH_PREFERENCE_KEY, value);
}

export async function loadPushPreference(): Promise<'enabled' | 'disabled' | null> {
  const value = await getItem(PUSH_PREFERENCE_KEY);
  if (value === 'enabled' || value === 'disabled') return value;
  return null;
}
