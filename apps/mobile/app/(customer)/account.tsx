import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { KeyRound, LogOut, PackageCheck, ReceiptText, ShieldCheck, UserRound } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { NotificationSettingsCard } from '@/components/NotificationSettingsCard';
import { PhoneVerificationCard } from '@/components/PhoneVerificationCard';
import { AppHeader, RefreshControlView, Screen } from '@/components/Screen';
import { Avatar, Badge, Card, Divider, KeyValueRow, Stat } from '@/components/Surface';
import { Text } from '@/components/Text';
import { useAuth } from '@/lib/auth';
import { useCustomerOrders } from '@/lib/customer';
import { formatMoney } from '@/lib/format';
import { colors, radii, spacing } from '@/theme';

const ACTIVE_STATUSES = [
  'placed',
  'paid',
  'accepted',
  'preparing',
  'ready',
  'rider_assigned',
  'picked_up',
];

export default function CustomerAccountScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const ordersQuery = useCustomerOrders(false);
  const [signingOut, setSigningOut] = useState(false);

  const orders = ordersQuery.data ?? [];
  const active = orders.filter((order) => ACTIVE_STATUSES.includes(order.status)).length;
  const completed = orders.filter(
    (order) => order.status === 'delivered' || order.status === 'completed',
  );
  const spent = completed.reduce((sum, order) => sum + order.total_pesewas, 0);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/(auth)/welcome');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={ordersQuery.isRefetching}
          onRefresh={() => void ordersQuery.refetch()}
        />
      }
    >
      <AppHeader eyebrow="Your profile" title="Account" subtitle="Orders, receipts, and sign-in." />

      <Card>
        <View style={styles.identityRow}>
          <Avatar name={user?.full_name} size={56} />
          <View style={styles.flex}>
            <Text variant="h2">{user?.full_name}</Text>
            <Text variant="small" style={{ marginTop: 2 }}>
              {user?.email}
            </Text>
            <View style={styles.badgeRow}>
              <Badge label="Customer" tone="green" icon={UserRound} />
            </View>
          </View>
        </View>
        <Divider />
        <KeyValueRow label="Account status" value={user?.is_active ? 'Active' : 'Inactive'} />
        <KeyValueRow label="Orders placed" value={String(orders.length)} />
        <KeyValueRow label="Total spent (delivered)" value={formatMoney(spent)} />
      </Card>

      <PhoneVerificationCard />
      <NotificationSettingsCard />

      <View style={styles.statRow}>
        <Stat label="Active" value={active} icon={ReceiptText} tone="amber" />
        <Stat label="Delivered" value={completed.length} icon={PackageCheck} />
      </View>

      <View style={styles.section}>
        <Card style={styles.tipCard}>
          <View style={styles.tipIcon}>
            <KeyRound size={18} color={colors.greenDark} strokeWidth={2.2} />
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">Your delivery PIN</Text>
            <Text variant="small" style={{ marginTop: 3 }}>
              When a rider is assigned, open the order and generate a PIN. Share it only at
              handover so the rider can complete the delivery.
            </Text>
          </View>
        </Card>

        <Card style={styles.tipCard}>
          <View style={[styles.tipIcon, { backgroundColor: colors.amberSoft }]}>
            <ShieldCheck size={18} color={colors.amber} strokeWidth={2.2} />
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">Safe handover</Text>
            <Text variant="small" style={{ marginTop: 3 }}>
              Check your items before sharing the PIN. If something is wrong, keep the PIN and
              report it from the order screen.
            </Text>
          </View>
        </Card>
      </View>

      <Button
        label="Sign out"
        icon={LogOut}
        variant="danger"
        loading={signingOut}
        style={{ marginTop: spacing.xl }}
        onPress={() => void handleSignOut()}
      />

      <Text variant="caption" align="center" style={{ marginTop: spacing.lg }}>
        RoadMan Delivery · Customer
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  statRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  section: {
    gap: spacing.sm + 2,
    marginTop: spacing.lg,
  },
  tipCard: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  tipIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
