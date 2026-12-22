import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';

import { api } from './api';
import { clearPushToken, loadPushToken, savePushToken } from './storage';

export const ORDER_CHANNEL_ID = 'orders';

export type PushPermissionState = 'granted' | 'denied' | 'undetermined';

export function pushSupported(): boolean {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

export function pushAvailableOnDevice(): boolean {
  return pushSupported() && Device.isDevice;
}

// Remote notifications only show while the app is foregrounded when a handler
// is registered. Banner/list/sound mirror the system default for background.
if (pushSupported()) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export async function ensureOrderChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ORDER_CHANNEL_ID, {
    name: 'Order updates',
    description: 'Order status, pickup, and delivery updates from RoadMan.',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#0E6B4F',
    sound: 'default',
    showBadge: true,
  });
}

export async function getPushPermission(): Promise<PushPermissionState> {
  if (!pushSupported()) return 'denied';
  const permissions = await Notifications.getPermissionsAsync();
  if (permissions.status === 'granted') return 'granted';
  if (permissions.status === 'undetermined') return 'undetermined';
  return 'denied';
}

export async function requestPushPermission(): Promise<PushPermissionState> {
  if (!pushSupported()) return 'denied';
  await ensureOrderChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return 'granted';
  const requested = await Notifications.requestPermissionsAsync();
  if (requested.status === 'granted') return 'granted';
  if (requested.status === 'undetermined') return 'undetermined';
  return 'denied';
}

function resolveProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

export async function fetchExpoPushToken(): Promise<string | null> {
  if (!pushAvailableOnDevice()) return null;
  await ensureOrderChannel();
  const projectId = resolveProjectId();
  const token = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined,
  );
  return token.data || null;
}

export async function registerDeviceForPush(): Promise<string> {
  const token = await fetchExpoPushToken();
  if (!token) {
    throw new Error('Push notifications are not available on this device.');
  }
  await api.post('/notifications/device-tokens', {
    token,
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
  });
  await savePushToken(token);
  return token;
}

let removingDevice = false;

export async function removeDeviceFromPush(): Promise<void> {
  if (!pushSupported() || removingDevice) return;
  removingDevice = true;
  try {
    const token = await loadPushToken();
    if (token) {
      try {
        await api.delete('/notifications/device-tokens', { data: { token } });
      } catch {
        // Turning off notifications or signing out must still work offline.
      }
    }
    await clearPushToken();
  } finally {
    removingDevice = false;
  }
}
