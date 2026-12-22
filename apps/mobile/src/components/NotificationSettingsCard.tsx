import { Linking, StyleSheet, View } from 'react-native';
import { BellOff, BellRing } from 'lucide-react-native';

import { Button } from './Button';
import { Card } from './Surface';
import { Text } from './Text';
import { Toggle } from './Toggle';
import { usePushNotifications, type PushStatus } from '@/lib/push-context';
import { colors, spacing } from '@/theme';

const DESCRIPTION: Record<PushStatus, string> = {
  loading: 'Checking notification permission...',
  enabled: 'You will get updates when your order is accepted, picked up, or delivered.',
  off: 'Get notified when your order is accepted, picked up, or delivered.',
  denied: 'Notifications are blocked for RoadMan. Allow them in your phone settings, then return here.',
  unsupported: 'Order notifications need the RoadMan mobile app on a physical device.',
  unavailable: "Push notifications aren't available on this build right now. Try again when you're online.",
};

export function NotificationSettingsCard() {
  const { status, busy, enable, disable } = usePushNotifications();
  const enabled = status === 'enabled';
  const canToggle = status !== 'unsupported';

  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={[styles.icon, enabled && styles.iconOn]}>
          {enabled ? (
            <BellRing size={19} color={colors.ink} strokeWidth={2.2} />
          ) : (
            <BellOff size={19} color={colors.textMuted} strokeWidth={2.2} />
          )}
        </View>
        <View style={styles.copy}>
          <Text variant="bodyStrong">Order updates</Text>
          <Text variant="small" style={{ marginTop: 3 }}>
            {DESCRIPTION[status]}
          </Text>
        </View>
        {canToggle ? (
          <Toggle
            value={enabled}
            disabled={busy || status === 'loading' || status === 'unavailable'}
            onValueChange={(next) => {
              if (next) void enable();
              else void disable();
            }}
          />
        ) : null}
      </View>
      {status === 'denied' ? (
        <Button
          label="Open phone settings"
          variant="outline"
          size="sm"
          style={{ marginTop: spacing.md }}
          onPress={() => {
            void Linking.openSettings().catch(() => {});
          }}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOn: {
    backgroundColor: colors.lime,
  },
  copy: {
    flex: 1,
  },
});
