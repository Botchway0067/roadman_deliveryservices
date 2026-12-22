import { useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Clock3,
  KeyRound,
  MapPin,
  Navigation,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react-native';

import { Button } from '@/components/Button';
import { Countdown } from '@/components/Countdown';
import { DELIVERY_MODE_META } from '@/components/DeliveryMode';
import { Notice } from '@/components/Notice';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Badge, Card, Divider, KeyValueRow, SectionHeader, StatusPill } from '@/components/Surface';
import { Text } from '@/components/Text';
import { TrackingMap } from '@/components/TrackingMap';
import { TrackingTimeline } from '@/components/TrackingTimeline';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess } from '@/lib/device';
import { formatDate, formatMoney, statusLabel, timeAgo } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useToast } from '@/lib/toast';
import { formatDistanceKm, statusToStage } from '@/lib/tracking';
import { colors, radii, spacing } from '@/theme';
import type { DeliveryPin, DeliveryTracking, Order } from '@/types/api';

const ACTIVE_STATUSES = [
  'placed',
  'paid',
  'accepted',
  'preparing',
  'ready',
  'rider_assigned',
  'picked_up',
];

const STATUS_COPY: Record<string, string> = {
  placed: 'Waiting for the vendor to accept your order.',
  paid: 'Payment received. The vendor will confirm shortly.',
  accepted: 'The vendor accepted your order.',
  preparing: 'The vendor is preparing your items.',
  ready: 'Ready for pickup — matching you with a rider.',
  rider_assigned: 'A delivery partner is heading to the vendor.',
  picked_up: 'Your order is on the way.',
  delivered: 'Delivered. Thank you for using RoadMan.',
  completed: 'Order completed.',
  cancelled: 'This order was cancelled.',
  payment_failed: 'Payment failed. Place the order again to retry.',
  refunded: 'This order was refunded.',
};

export default function CustomerOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = String(id ?? '');
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [pin, setPin] = useState<DeliveryPin | null>(null);

  const orderQuery = useQuery({
    queryKey: queryKeys.order(orderId),
    queryFn: async () => (await api.get<Order>(`/orders/${orderId}`)).data,
    refetchInterval: (query) => {
      const data = query.state.data as Order | undefined;
      return data && ACTIVE_STATUSES.includes(data.status) ? 15_000 : false;
    },
  });
  const order = orderQuery.data;

  const trackingActive = order?.status === 'rider_assigned' || order?.status === 'picked_up';

  const trackingQuery = useQuery({
    queryKey: queryKeys.tracking(orderId),
    queryFn: async () =>
      (await api.get<DeliveryTracking>(`/delivery/orders/${orderId}/tracking`)).data,
    enabled: Boolean(order && trackingActive),
    refetchInterval: 10_000,
  });
  const tracking = trackingQuery.data;

  const pinMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<DeliveryPin>(`/delivery/orders/${orderId}/pin`);
      return data;
    },
    onSuccess: (data) => {
      hapticSuccess();
      setPin(data);
      toast.show('Delivery PIN generated. Share it only at handover.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<Order>(`/orders/${orderId}/cancel`);
      return data;
    },
    onSuccess: (next) => {
      queryClient.setQueryData(queryKeys.order(orderId), next);
      void queryClient.invalidateQueries({ queryKey: queryKeys.customerOrders });
      toast.show('Order cancelled.', 'info');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const requestCancel = () => {
    const submit = () => cancelMutation.mutate();
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm('Cancel this order? Reserved stock will be released and rider dispatch will stop.')) {
        submit();
      }
      return;
    }
    Alert.alert(
      'Cancel this order?',
      'Reserved stock will be released and rider dispatch will stop.',
      [
        { text: 'Keep order', style: 'cancel' },
        { text: 'Cancel order', style: 'destructive', onPress: submit },
      ],
    );
  };

  const canCancel = Boolean(
    order &&
      ['placed', 'accepted', 'preparing', 'ready'].includes(order.status) &&
      !order.dispatch_status?.match(/assign|pick/),
  );

  if (orderQuery.isLoading) {
    return (
      <Screen>
        <AppHeader back title="Order" fallbackHref="/(customer)/orders" />
        <LoadingState label="Loading your order…" />
      </Screen>
    );
  }

  if (orderQuery.isError || !order) {
    return (
      <Screen>
        <AppHeader back title="Order" fallbackHref="/(customer)/orders" />
        {orderQuery.isError ? (
          <ErrorState
            message={getErrorMessage(orderQuery.error)}
            onRetry={() => void orderQuery.refetch()}
          />
        ) : (
          <EmptyState
            icon={MapPin}
            title="Order not found"
            description="This order may belong to another account."
            actionLabel="Back to orders"
            onAction={() => router.replace('/(customer)/orders' as never)}
          />
        )}
      </Screen>
    );
  }

  const eta =
    order.estimated_pickup_minutes != null && order.estimated_delivery_minutes != null
      ? order.estimated_pickup_minutes + order.estimated_delivery_minutes
      : null;
  const stage = tracking?.stage ?? statusToStage(order.status);
  const liveEta = tracking?.active_delivery ? tracking.eta_minutes : null;
  const distanceRemaining = formatDistanceKm(tracking?.distance_remaining_km);
  const showTimeline = !['cancelled', 'payment_failed', 'refunded'].includes(order.status);
  const headerTitle =
    stage === 'arriving'
      ? 'Arriving'
      : stage === 'on_the_way'
        ? 'On the way'
        : statusLabel(order.status);
  const statusCopy =
    stage === 'arriving'
      ? 'Your rider is arriving — have your delivery PIN ready.'
      : stage === 'on_the_way'
        ? 'Your order is on the way. Follow your rider live below.'
        : STATUS_COPY[order.status] ?? statusLabel(order.status);

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={orderQuery.isRefetching}
          onRefresh={() => {
            void orderQuery.refetch();
            if (trackingActive) void trackingQuery.refetch();
          }}
        />
      }
    >
      <AppHeader
        back
        eyebrow={`Order #${order.id.slice(0, 8).toUpperCase()}`}
        title={headerTitle}
        subtitle={formatDate(order.created_at)}
        fallbackHref="/(customer)/orders"
        right={<StatusPill status={order.status} />}
      />

      <Card style={styles.statusCard}>
        <View style={styles.statusHeader}>
          <View style={styles.statusIcon}>
            {order.status === 'delivered' || order.status === 'completed' ? (
              <CheckCircle2 size={22} color={colors.green} strokeWidth={2.2} />
            ) : (
              <Navigation size={20} color={colors.green} strokeWidth={2.2} />
            )}
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">{statusCopy}</Text>
            <View style={styles.statusMeta}>
              {liveEta != null ? (
                <View style={styles.metaItem}>
                  <Clock3 size={13} color={colors.greenDark} strokeWidth={2.1} />
                  <Text variant="caption" color={colors.greenDark}>
                    {liveEta} min{tracking?.eta_live ? ' · live ETA' : ''}
                  </Text>
                </View>
              ) : eta != null ? (
                <View style={styles.metaItem}>
                  <Clock3 size={13} color={colors.textMuted} strokeWidth={2.1} />
                  <Text variant="caption">~{eta} min total</Text>
                </View>
              ) : null}
              {distanceRemaining && tracking?.active_delivery ? (
                <View style={styles.metaItem}>
                  <MapPin size={13} color={colors.textMuted} strokeWidth={2.1} />
                  <Text variant="caption">{distanceRemaining} remaining</Text>
                </View>
              ) : null}
              {order.delivery_mode ? (
                <Badge
                  label={DELIVERY_MODE_META[order.delivery_mode].label}
                  tone="gray"
                />
              ) : null}
            </View>
          </View>
        </View>
        {tracking?.partner_name ? (
          <>
            <Divider />
            <View style={styles.partnerRow}>
              <View style={styles.flex}>
                <Text variant="smallStrong">{tracking.partner_name}</Text>
                <Text variant="caption" style={{ marginTop: 1 }}>
                  Your delivery partner
                  {tracking.partner_mode
                    ? ` · ${DELIVERY_MODE_META[tracking.partner_mode].label.toLowerCase()}`
                    : ''}
                </Text>
              </View>
              <Text
                variant="caption"
                color={
                  tracking.partner_location_fresh
                    ? colors.greenDark
                    : tracking.partner_location_updated_at
                      ? colors.amber
                      : colors.textMuted
                }
                style={styles.partnerGps}
              >
                {tracking.partner_location_fresh
                  ? 'Live'
                  : tracking.partner_location_updated_at
                    ? 'Last known'
                    : 'GPS pending'}
                {tracking.partner_location_updated_at
                  ? ` · ${timeAgo(tracking.partner_location_updated_at)}`
                  : ''}
              </Text>
            </View>
          </>
        ) : null}
      </Card>

      {tracking?.active_delivery ? (
        <TrackingMap tracking={tracking} style={{ marginTop: spacing.md }} />
      ) : null}

      {showTimeline ? (
        <View style={styles.section}>
          <SectionHeader title="Delivery progress" />
          <Card style={styles.listCard}>
            <TrackingTimeline stage={stage} tracking={tracking} />
          </Card>
        </View>
      ) : null}

      {trackingActive ? (
        <Card style={[styles.pinCard, { marginTop: spacing.md }]}>
          <View style={styles.pinHeader}>
            <View style={styles.pinIcon}>
              <KeyRound size={18} color={colors.greenDark} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong">Delivery PIN</Text>
              <Text variant="caption" style={{ marginTop: 2 }}>
                Share this code only when the rider hands over your order.
              </Text>
            </View>
            {pin ? <Countdown expiresAt={pin.expires_at} compact /> : null}
          </View>

          {pin ? (
            <>
              <View style={styles.pinDigits}>
                {pin.delivery_pin.split('').map((digit, index) => (
                  <View key={`${digit}-${index}`} style={styles.pinDigit}>
                    <Text style={styles.pinDigitText}>{digit}</Text>
                  </View>
                ))}
              </View>
              <Button
                label="Generate a new PIN"
                variant="outline"
                size="sm"
                style={{ marginTop: spacing.md }}
                loading={pinMutation.isPending}
                onPress={() => pinMutation.mutate()}
              />
            </>
          ) : (
            <>
              <Text variant="small" style={{ marginTop: spacing.md }}>
                Generate a 6-digit PIN now. The rider needs it to complete the delivery.
              </Text>
              <Button
                label="Generate delivery PIN"
                icon={ShieldCheck}
                style={{ marginTop: spacing.md }}
                loading={pinMutation.isPending}
                onPress={() => pinMutation.mutate()}
              />
            </>
          )}
          <Text variant="caption" style={{ marginTop: spacing.sm }}>
            PINs expire and lock after repeated attempts. Regenerate here if needed.
          </Text>
        </Card>
      ) : null}

      {order.status === 'delivered' || order.status === 'completed' ? (
        <View style={{ marginTop: spacing.md }}>
          <Notice
            tone="success"
            title="Delivered"
            message="Your order arrived and the PIN was verified. Check your items and enjoy."
          />
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Items" subtitle={`${order.items.length} line${order.items.length === 1 ? '' : 's'}`} />
        <Card style={styles.listCard}>
          {order.items.map((item, index) => (
            <View
              key={`${item.product_id}-${index}`}
              style={[styles.itemRow, index > 0 && styles.itemRowBorder]}
            >
              <View style={styles.flex}>
                <Text variant="smallStrong" numberOfLines={2}>
                  {item.product_name}
                </Text>
                <Text variant="caption" style={{ marginTop: 1 }}>
                  {item.quantity} × {formatMoney(item.unit_price_pesewas)}
                </Text>
              </View>
              <Text variant="smallStrong">{formatMoney(item.line_total_pesewas)}</Text>
            </View>
          ))}
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Payment" />
        <Card style={styles.listCard}>
          <KeyValueRow label="Items subtotal" value={formatMoney(order.subtotal_pesewas)} />
          <KeyValueRow label="Delivery fee" value={formatMoney(order.delivery_fee_pesewas)} />
          <KeyValueRow label="Service fee" value={formatMoney(order.service_fee_pesewas)} />
          <Divider />
          <View style={styles.totalRow}>
            <Text variant="bodyStrong">Total</Text>
            <Text variant="h2" color={colors.greenDark}>
              {formatMoney(order.total_pesewas)}
            </Text>
          </View>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Delivery details" />
        <Card style={styles.listCard}>
          <KeyValueRow label="Address" value={order.delivery_address} />
          <KeyValueRow label="Landmark" value={order.destination_landmark ?? '—'} />
          <KeyValueRow label="Building" value={order.building_name ?? '—'} />
          <KeyValueRow label="Building ref." value={order.building_reference ?? '—'} />
          <KeyValueRow label="Compound" value={order.compound_name ?? '—'} />
          <KeyValueRow
            label="Unit / floor"
            value={[order.unit_number, order.floor].filter(Boolean).join(' · ') || '—'}
          />
          <KeyValueRow label="Entrance" value={order.entrance ?? '—'} />
          <KeyValueRow label="Notes" value={order.delivery_notes ?? '—'} />
        </Card>
      </View>

      <Button
        label="Refresh order"
        icon={RefreshCw}
        variant="outline"
        style={{ marginTop: spacing.lg }}
        onPress={() => {
          void orderQuery.refetch();
          if (trackingActive) void trackingQuery.refetch();
        }}
      />

      {canCancel ? (
        <Button
          label="Cancel order"
          icon={X}
          variant="danger"
          loading={cancelMutation.isPending}
          style={{ marginTop: spacing.sm }}
          onPress={requestCancel}
        />
      ) : null}

      <Button
        label="Back to orders"
        variant="ghost"
        size="sm"
        style={{ marginTop: spacing.sm }}
        onPress={() => router.replace('/(customer)/orders' as never)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: {
    marginTop: spacing.xl,
  },
  statusCard: {
    padding: spacing.md + 2,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  statusIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  partnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  partnerGps: {
    textAlign: 'right',
    flexShrink: 1,
  },
  pinCard: {
    padding: spacing.lg,
  },
  pinHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pinIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDigits: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  pinDigit: {
    flex: 1,
    maxWidth: 52,
    height: 56,
    borderRadius: radii.md,
    backgroundColor: colors.greenTint,
    borderWidth: 1.5,
    borderColor: '#CBEADB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDigitText: {
    fontFamily: 'BricolageGrotesque_800ExtraBold',
    fontSize: 24,
    color: colors.greenDark,
  },
  listCard: {
    padding: spacing.md + 2,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 1,
  },
  itemRowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
});
