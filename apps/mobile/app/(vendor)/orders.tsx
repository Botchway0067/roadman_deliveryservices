import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, ClipboardList, MapPin } from 'lucide-react-native';

import { Button } from '@/components/Button';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Badge, Card, StatusPill } from '@/components/Surface';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess } from '@/lib/device';
import { formatMoney, statusLabel, timeAgo } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useToast } from '@/lib/toast';
import { useVendorOrders, vendorOrderAction } from '@/lib/vendor';
import { colors, radii, spacing } from '@/theme';
import type { VendorOrder } from '@/types/api';

const OPEN_STATUSES = ['placed', 'paid', 'accepted', 'preparing', 'ready'];

type Filter = 'active' | 'new' | 'all';

function confirmCancel(onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm('Cancel this order? This cannot be undone.')) {
      onConfirm();
    }
    return;
  }
  Alert.alert('Cancel order?', 'This cannot be undone.', [
    { text: 'Keep order', style: 'cancel' },
    { text: 'Cancel order', style: 'destructive', onPress: onConfirm },
  ]);
}

export default function VendorOrdersScreen() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const ordersQuery = useVendorOrders(true);
  const [filter, setFilter] = useState<Filter>('active');

  const orders = ordersQuery.data ?? [];
  const filtered = useMemo(() => {
    if (filter === 'active') return orders.filter((order) => OPEN_STATUSES.includes(order.status));
    if (filter === 'new') return orders.filter((order) => ['placed', 'paid'].includes(order.status));
    return orders;
  }, [orders, filter]);

  const statusMutation = useMutation({
    mutationFn: async ({ orderId, status }: { orderId: string; status: string }) => {
      const { data } = await api.patch<VendorOrder>(`/vendor/orders/${orderId}/status`, {
        status,
      });
      return data;
    },
    onSuccess: (next) => {
      hapticSuccess();
      queryClient.setQueryData<VendorOrder[]>(queryKeys.vendorOrders, (current) =>
        current?.map((order) => (order.id === next.id ? next : order)),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendorOrders });
      toast.show(
        next.status === 'ready'
          ? 'Marked ready. Dispatch is now finding a delivery partner.'
          : `Order moved to ${statusLabel(next.status).toLowerCase()}.`,
        'success',
      );
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (order: VendorOrder) => {
      const { data } = await api.patch<VendorOrder>(`/vendor/orders/${order.id}/status`, {
        status: 'cancelled',
        note: 'Cancelled by vendor',
      });
      return data;
    },
    onSuccess: (next) => {
      queryClient.setQueryData<VendorOrder[]>(queryKeys.vendorOrders, (current) =>
        current?.map((order) => (order.id === next.id ? next : order)),
      );
      toast.show('Order cancelled.', 'info');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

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
        eyebrow="Store queue"
        title="Orders"
        subtitle="Accept, prepare, then mark ready for pickup."
      />

      <View style={styles.filters}>
        {(
          [
            { key: 'active', label: 'Active' },
            { key: 'new', label: 'New' },
            { key: 'all', label: 'All' },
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
        <LoadingState label="Loading store orders…" />
      ) : ordersQuery.isError ? (
        <ErrorState
          message="Orders could not be loaded. Pull to refresh."
          onRetry={() => void ordersQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={orders.length ? 'Nothing in this filter' : 'No orders yet'}
          description={
            orders.length
              ? 'Switch filters to see other orders.'
              : 'New customer orders will appear here the moment they are placed.'
          }
        />
      ) : (
        <View style={styles.list}>
          {filtered.map((order) => {
            const action = vendorOrderAction(order.status);
            const busy =
              statusMutation.isPending && statusMutation.variables?.orderId === order.id;
            const cancelling =
              cancelMutation.isPending && cancelMutation.variables?.id === order.id;
            return (
              <Card key={order.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.flex}>
                    <Text variant="label">#{order.id.slice(0, 8).toUpperCase()}</Text>
                    <Text variant="caption" style={{ marginTop: 2 }}>
                      {timeAgo(order.created_at)} · {formatMoney(order.total_pesewas)}
                    </Text>
                  </View>
                  <StatusPill status={order.status} />
                </View>

                <View style={styles.items}>
                  {order.items.slice(0, 3).map((item) => (
                    <View key={item.product_id} style={styles.itemRow}>
                      <Text variant="smallStrong" style={styles.itemQty}>
                        {item.quantity}×
                      </Text>
                      <Text variant="small" style={styles.flex} numberOfLines={1}>
                        {item.product_name}
                      </Text>
                      <Text variant="smallStrong">{formatMoney(item.line_total_pesewas)}</Text>
                    </View>
                  ))}
                  {order.items.length > 3 ? (
                    <Text variant="caption" style={{ marginTop: 2 }}>
                      +{order.items.length - 3} more line
                      {order.items.length - 3 === 1 ? '' : 's'}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.addressRow}>
                  <MapPin size={13} color={colors.textMuted} strokeWidth={2.1} />
                  <Text variant="caption" numberOfLines={1} style={styles.flex}>
                    {order.delivery_address}
                  </Text>
                </View>

                {order.status === 'ready' ? (
                  <View style={styles.dispatchRow}>
                    <Badge label="Dispatch started" tone="blue" />
                    <Text variant="caption" style={styles.flex}>
                      Waiting for a delivery partner to accept.
                    </Text>
                    <ChevronRight size={15} color={colors.textMuted} strokeWidth={2.2} />
                  </View>
                ) : null}

                {action ? (
                  <Button
                    label={action.label}
                    loading={busy}
                    disabled={cancelling}
                    style={{ marginTop: spacing.md }}
                    onPress={() =>
                      statusMutation.mutate({ orderId: order.id, status: action.next })
                    }
                  />
                ) : null}

                {['placed', 'paid', 'accepted', 'preparing'].includes(order.status) ? (
                  <Button
                    label="Cancel order"
                    variant="ghost"
                    size="sm"
                    loading={cancelling}
                    disabled={busy}
                    style={{ marginTop: spacing.xs }}
                    onPress={() => confirmCancel(() => cancelMutation.mutate(order))}
                  />
                ) : null}
              </Card>
            );
          })}
        </View>
      )}

      <Text variant="caption" align="center" style={{ marginTop: spacing.lg }}>
        Orders refresh every 15 seconds while this screen is open.
      </Text>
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
  card: {
    padding: spacing.md + 2,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  items: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  itemQty: {
    minWidth: 24,
    color: colors.greenDark,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: spacing.sm,
  },
  dispatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    backgroundColor: colors.greenTint,
    borderRadius: radii.md,
    padding: spacing.sm + 2,
  },
});
