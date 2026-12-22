import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';

import { api } from '@/lib/api';
import { activeRiderJobs, useRiderJobs } from '@/lib/rider';

export type RiderLocationShareStatus =
  | 'idle'
  | 'requesting'
  | 'sharing'
  | 'denied'
  | 'unavailable';

type RiderLocationShareValue = {
  status: RiderLocationShareStatus;
  lastSentAt: number | null;
  retry: () => void;
};

const SERVER_MIN_INTERVAL_MS = 21_000;

const RiderLocationShareContext = createContext<RiderLocationShareValue>({
  status: 'idle',
  lastSentAt: null,
  retry: () => {},
});

export function useRiderLocationShare(): RiderLocationShareValue {
  return useContext(RiderLocationShareContext);
}

// Shares the partner's GPS with the backend only while they have an active
// delivery and the app is in the foreground. The backend only exposes that
// position to people allowed to view the active order.
export function RiderLocationProvider({ children }: { children: ReactNode }) {
  const jobsQuery = useRiderJobs(true);
  const hasActiveJob = activeRiderJobs(jobsQuery.data).length > 0;
  const [status, setStatus] = useState<RiderLocationShareStatus>('idle');
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      setAppActive(nextState === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!hasActiveJob) {
      setStatus('idle');
      setLastSentAt(null);
      return;
    }
    if (!appActive) return;

    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;
    let sending = false;
    let lastAttemptAt = 0;

    const send = async (latitude: number, longitude: number) => {
      if (cancelled || sending) return;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
      if (latitude === 0 && longitude === 0) return;
      const now = Date.now();
      if (now - lastAttemptAt < SERVER_MIN_INTERVAL_MS) return;
      sending = true;
      lastAttemptAt = now;
      try {
        await api.patch('/rider/profile/location', { latitude, longitude });
        if (!cancelled) setLastSentAt(Date.now());
      } catch {
        // Rate-limited or temporarily offline: the next GPS fix will retry.
      } finally {
        sending = false;
      }
    };

    const onPosition = (position: Location.LocationObject) => {
      const { latitude, longitude } = position.coords;
      void send(latitude, longitude);
    };

    const start = async () => {
      setStatus('requesting');
      try {
        if (Platform.OS !== 'web') {
          const servicesEnabled = await Location.hasServicesEnabledAsync();
          if (!servicesEnabled) {
            if (!cancelled) setStatus('unavailable');
            return;
          }
        }
        let permission = await Location.getForegroundPermissionsAsync();
        if (permission.status !== Location.PermissionStatus.GRANTED && permission.canAskAgain) {
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (cancelled) return;
        if (permission.status !== Location.PermissionStatus.GRANTED) {
          setStatus('denied');
          return;
        }

        const created = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 4000,
            distanceInterval: 5,
          },
          onPosition,
        );
        if (cancelled) {
          created.remove();
          return;
        }
        subscription = created;
        setStatus('sharing');

        // Prime the first position right away instead of waiting for movement.
        void Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
          .then(onPosition)
          .catch(() => {});
      } catch {
        if (!cancelled) setStatus('unavailable');
      }
    };

    void start();

    return () => {
      cancelled = true;
      subscription?.remove();
      subscription = null;
    };
  }, [hasActiveJob, appActive, retryNonce]);

  const retry = useCallback(() => setRetryNonce((value) => value + 1), []);
  const value = useMemo(
    () => ({ status, lastSentAt, retry }),
    [status, lastSentAt, retry],
  );

  return (
    <RiderLocationShareContext.Provider value={value}>
      {children}
    </RiderLocationShareContext.Provider>
  );
}
