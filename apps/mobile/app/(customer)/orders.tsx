import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, ReceiptText } from 'lucide-react-native';

import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Badge, PressableCard, SectionHeader, StatusPill } from '@/components/Surface';
import { Text } from '@/components/Text';
import { useCustomerOrders } from '@/lib/customer';
import { formatDate, formatMoney } from '@/lib/format';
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

const DISPATCH_LABELS: Record<string, string> = {
  searching: 'Finding a rider',
  offered: 'Offering to riders',
  assigned: 'Rider assigned',
  expired: 'Reassigning rider',
};

type Filter = 'all' | 'active' | 'done';

export default function CustomerOrdersScreen() {
  const router = useRouter();
  const ordersQuery = useCustomerOrders(true);
  const [filter, setFilter] = useState<Filter>('all');

  const orders = ordersQuery.data ?? [];
  const filtered = useMemo(() => {
    if (filter === 'active') return orders.filter((order) => ACTIVE_STATUSES.includes(order.status));
    if (filter === 'done') return orders.filter((order) => !ACTIVE_STATUSES.includes(order.status));
    return orders;
  }, [orders, filter]);

  const activeCount = orders.filter((order) => ACTIVE_STATUSES.includes(order.status)).length;

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={ordersQuery.isRefetching}
          onRefresh={() => void ordersQuery.refetch()}
        />
      }
    >
      <AppHeader
        eyebrow="Your activity"
        title="Orders"
        subtitle={
          activeCount
            ? `${activeCount} order${activeCount === 1 ? '' : 's'} on the move`
            : 'Track every delivery in one place.'
        }
      />

      <View style={styles.filters}>
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'active', label: 'Active' },
            { key: 'done', label: 'Completed' },
          ] as { key: Filter; label: string }[]
        ).map((entry) => {
          const active = filter === entry.key;
          return (
            <Pressable
              key={entry.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setFilter(entry.key)}
              style={[styles.filter, active && styles.filterActive]}
            >
              <Text variant="smallStrong" color={active ? colors.white : colors.text}>
                {entry.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {ordersQuery.isLoading ? (
        <LoadingState label="Loading your orders…" />
      ) : ordersQuery.isError ? (
        <ErrorState
          message="We could not load your orders. Pull to refresh."
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title={orders.length ? 'Nothing in this filter' : 'No orders yet'}
          description={
            orders.length
              ? 'Try another filter to see your order history.'
              : 'When you place your first order, tracking and receipts appear here.'
          }
          actionLabel={orders.length ? undefined : 'Start an order'}
          onAction={() => router.replace('/(customer)/home' as never)}
        />
      ) : (
        <View style={styles.list}>
          {filtered.map((order) => {
            const first = order.items[0];
            const extra = order.items.length - 1;
            return (
              <PressableCard
                key={order.id}
                onPress={() => router.push(`/(customer)/order/${order.id}` as never)}
                accessibilityLabel={`Open order ${order.id.slice(0, 8)}`}
              >
                <View style={styles.cardTop}>
                  <View style={styles.flex}>
                    <Text variant="label">Order #{order.id.slice(0, 8).toUpperCase()}</Text>
                    <Text variant="bodyStrong" numberOfLines={1} style={{ marginTop: 3 }}>
                      {first ? first.product_name : 'Order'}
                      {extra > 0 ? ` +${extra} more` : ''}
                    </Text>
                    <Text variant="caption" style={{ marginTop: 2 }} numberOfLines={1}>
                      {formatDate(order.created_at)}
                    </Text>
                  </View>
                  <StatusPill status={order.status} />
                </View>
                <View style={styles.cardBottom}>
                  <View style={styles.badgeRow}>
                    {order.delivery_mode ? (
                      <Badge label={order.delivery_mode.toUpperCase()} tone="gray" />
                    ) : null}
                    {ACTIVE_STATUSES.includes(order.status) &&
                    order.dispatch_status &&
                    DISPATCH_LABELS[order.dispatch_status] ? (
                      <Badge label={DISPATCH_LABELS[order.dispatch_status]} tone="amber" />
                    ) : null}
                  </View>
                  <View style={styles.totalRow}>
                    <Text variant="bodyStrong" color={colors.greenDark}>
                      {formatMoney(order.total_pesewas)}
                    </Text>
                    <ChevronRight size={16} color={colors.textMuted} strokeWidth={2.3} />
                  </View>
                </View>
              </PressableCard>
            );
          })}
        </View>
      )}

      {activeCount > 0 ? (
        <Text variant="caption" align="center" style={{ marginTop: spacing.lg }}>
          Live orders refresh automatically every 12 seconds.
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  filters: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  filter: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  filterActive: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  list: {
    gap: spacing.sm + 2,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  cardBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    flex: 1,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
});
