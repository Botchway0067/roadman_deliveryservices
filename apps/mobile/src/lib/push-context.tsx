import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';

import { useAuth } from './auth';
import {
  getPushPermission,
  pushAvailableOnDevice,
  pushSupported,
  registerDeviceForPush,
  removeDeviceFromPush,
  requestPushPermission,
} from './push';
import { queryKeys } from './query';
import { loadPushPreference, savePushPreference } from './storage';

export type PushStatus =
  | 'loading'
  | 'enabled'
  | 'off'
  | 'denied'
  | 'unsupported'
  | 'unavailable';

type PushContextValue = {
  status: PushStatus;
  busy: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  refresh: () => Promise<void>;
};

const PushContext = createContext<PushContextValue | null>(null);

function orderIdFromNotification(notification: Notifications.Notification): string | null {
  const data = notification.request.content.data as { order_id?: unknown } | null | undefined;
  return typeof data?.order_id === 'string' && data.order_id ? data.order_id : null;
}

export function PushNotificationsProvider({ children }: { children: ReactNode }) {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<PushStatus>('loading');
  const [busy, setBusy] = useState(false);
  const lastHandledResponse = useRef<string | null>(null);

  const syncRegistration = useCallback(async () => {
    if (!user) {
      setStatus('off');
      return;
    }
    if (!pushAvailableOnDevice()) {
      setStatus('unsupported');
      return;
    }
    let preference: 'enabled' | 'disabled' | null = null;
    try {
      preference = await loadPushPreference();
      if (preference === 'disabled') {
        setStatus('off');
        return;
      }
      const permission = await getPushPermission();
      if (permission !== 'granted') {
        setStatus(preference === 'enabled' ? 'denied' : 'off');
        return;
      }
      await registerDeviceForPush();
      setStatus('enabled');
    } catch {
      // Missing project id, Expo Go limitations, or network errors all land
      // here. The account card explains how to fix it without blocking the app.
      setStatus(preference === 'enabled' ? 'unavailable' : 'off');
    }
  }, [user]);

  useEffect(() => {
    if (!hydrated) return;
    if (!user) {
      setStatus('off');
      return;
    }
    setStatus('loading');
    void syncRegistration();
  }, [hydrated, syncRegistration, user]);

  useEffect(() => {
    if (!pushSupported()) return;
    const subscription = AppState.addEventListener('change', (state) => {
      // Returning from the system settings screen should pick up a newly
      // granted permission without requiring a reload.
      if (state === 'active' && user) void syncRegistration();
    });
    return () => subscription.remove();
  }, [syncRegistration, user]);

  const enable = useCallback(async () => {
    if (!user || busy) return;
    if (!pushAvailableOnDevice()) {
      setStatus('unsupported');
      return;
    }
    setBusy(true);
    try {
      await savePushPreference('enabled');
      const permission = await requestPushPermission();
      if (permission !== 'granted') {
        setStatus(permission === 'undetermined' ? 'off' : 'denied');
        if (permission === 'undetermined') await savePushPreference('disabled');
        return;
      }
      await registerDeviceForPush();
      setStatus('enabled');
    } catch {
      setStatus('unavailable');
    } finally {
      setBusy(false);
    }
  }, [busy, user]);

  const disable = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      await savePushPreference('disabled');
      await removeDeviceFromPush();
      setStatus('off');
    } catch {
      setStatus('off');
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const openFromResponse = useCallback(
    (response: Notifications.NotificationResponse | null) => {
      if (!response || !user) return;
      const responseId = response.notification.request.identifier;
      if (lastHandledResponse.current === responseId) return;
      lastHandledResponse.current = responseId;
      const orderId = orderIdFromNotification(response.notification);
      if (!orderId) return;
      if (user.role === 'customer') {
        router.push(`/(customer)/order/${orderId}` as never);
      } else if (user.role === 'rider') {
        router.push(`/(rider)/job/${orderId}` as never);
      } else if (user.role === 'vendor') {
        router.push('/(vendor)/orders' as never);
      }
    },
    [router, user],
  );

  useEffect(() => {
    if (!pushSupported()) return;
    const received = Notifications.addNotificationReceivedListener((notification) => {
      const orderId = orderIdFromNotification(notification);
      void queryClient.invalidateQueries({ queryKey: queryKeys.customerOrders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendorOrders });
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderJobs });
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderOffers });
      if (orderId) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.order(orderId) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.tracking(orderId) });
      }
    });
    const response = Notifications.addNotificationResponseReceivedListener(openFromResponse);
    return () => {
      received.remove();
      response.remove();
    };
  }, [openFromResponse, queryClient]);

  useEffect(() => {
    // Cold starts: a tap that launched the app is only available here.
    if (!hydrated || !user || !pushSupported()) return;
    let cancelled = false;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (cancelled || !response) return;
        openFromResponse(response);
        void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hydrated, openFromResponse, user]);

  const value = useMemo(
    () => ({ status, busy, enable, disable, refresh: syncRegistration }),
    [status, busy, enable, disable, syncRegistration],
  );

  return <PushContext.Provider value={value}>{children}</PushContext.Provider>;
}

export function usePushNotifications() {
  const context = useContext(PushContext);
  if (!context) throw new Error('usePushNotifications must be used inside PushNotificationsProvider');
  return context;
}
