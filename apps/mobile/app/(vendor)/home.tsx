import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronRight,
  ClipboardList,
  Inbox,
  MapPin,
  Package,
  ShieldCheck,
  X,
} from 'lucide-react-native';

import { Button } from '@/components/Button';
import { useCountdown } from '@/components/Countdown';
import { Notice } from '@/components/Notice';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import {
  Avatar,
  Badge,
  Card,
  PressableCard,
  SectionHeader,
  Stat,
  StatusPill,
} from '@/components/Surface';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hapticError, hapticSuccess } from '@/lib/device';
import { categoryLabel, formatMoney, statusLabel, timeAgo } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useToast } from '@/lib/toast';
import {
  useVendorOrders,
  useVendorProducts,
  useVendorProfile,
  useVendorRequests,
  vendorOrderAction,
} from '@/lib/vendor';
import { colors, radii, spacing } from '@/theme';
import type { VendorProduct, VendorRequestOffer } from '@/types/api';

const OPEN_STATUSES = ['placed', 'paid', 'accepted', 'preparing', 'ready'];

export default function VendorHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const profileQuery = useVendorProfile();
  const ordersQuery = useVendorOrders(true);
  const productsQuery = useVendorProducts();
  const requestsQuery = useVendorRequests(true);
  const profile = profileQuery.data;

  const [pickerOffer, setPickerOffer] = useState<VendorRequestOffer | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);

  const orders = ordersQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const openOrders = orders.filter((order) => OPEN_STATUSES.includes(order.status));
  const actionable = orders.filter((order) => vendorOrderAction(order.status));
  const availableProducts = products.filter(
    (product) =>
      product.is_available && (product.stock_quantity == null || product.stock_quantity > 0),
  );
  const offered = (requestsQuery.data ?? []).filter(
    (offer) => offer.status === 'offered' && offer.request.status !== 'cancelled',
  );

  const requestsCount = offered.length;

  const acceptMutation = useMutation({
    mutationFn: async ({ offerId, productId }: { offerId: string; productId: string }) => {
      const { data } = await api.post(`/vendor/requests/${offerId}/accept`, {
        product_id: productId,
      });
      return data;
    },
    onSuccess: () => {
      hapticSuccess();
      setPickerOffer(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendorRequests });
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendorOrders });
      toast.show('Request accepted. The customer will confirm.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const declineMutation = useMutation({
    mutationFn: async (offerId: string) => {
      await api.post(`/vendor/requests/${offerId}/decline`, {});
      return offerId;
    },
    onMutate: (offerId) => setDecliningId(offerId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.vendorRequests });
      toast.show('Request declined.', 'info');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
    onSettled: () => setDecliningId(null),
  });

  const firstName = user?.full_name.trim().split(/\s+/)[0] ?? 'partner';
  const refreshing =
    profileQuery.isRefetching ||
    ordersQuery.isRefetching ||
    requestsQuery.isRefetching ||
    productsQuery.isRefetching;

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={refreshing}
          onRefresh={() => {
            void profileQuery.refetch();
            void ordersQuery.refetch();
            void productsQuery.refetch();
            void requestsQuery.refetch();
          }}
        />
      }
    >
      <View style={styles.topRow}>
        <View style={styles.flex}>
          <Text variant="label">Vendor dashboard</Text>
          <Text variant="h1" style={{ marginTop: 2 }}>
            {profile?.name ?? `Hi, ${firstName}`}
          </Text>
          {profile ? (
            <Text variant="small" style={{ marginTop: 2 }}>
              {categoryLabel(profile.category)} ·{' '}
              {profile.is_verified ? 'Verified vendor' : 'Verification pending'}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open account"
          onPress={() => router.push('/(vendor)/account' as never)}
        >
          <Avatar name={user?.full_name} />
        </Pressable>
      </View>

      {profileQuery.isLoading ? (
        <LoadingState label="Loading your storefront…" />
      ) : profileQuery.isError || !profile ? (
        <ErrorState
          message={getErrorMessage(profileQuery.error)}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : (
        <>
          {!profile.is_verified ? (
            <View style={styles.noticeBlock}>
              <Notice
                tone="warning"
                title="Verification pending"
                message="An admin needs to verify your storefront before orders can be placed."
              />
            </View>
          ) : null}

          {!profile.address || profile.pickup_latitude == null ? (
            <View style={styles.noticeBlock}>
              <Notice
                tone="info"
                title="Complete your pickup location"
                message="Riders need your exact pickup point to collect orders. Add it in your account."
              />
              <Button
                label="Add pickup details"
                icon={MapPin}
                variant="secondary"
                size="sm"
                style={{ marginTop: spacing.sm }}
                onPress={() => router.push('/(vendor)/account' as never)}
              />
            </View>
          ) : null}

          <View style={styles.statRow}>
            <Stat label="Open orders" value={openOrders.length} icon={ClipboardList} tone="amber" />
            <Stat
              label="Live products"
              value={products.filter((product) => product.is_available).length}
              icon={Package}
            />
            <Stat label="Requests" value={requestsCount} icon={Inbox} tone="blue" />
          </View>

          {actionable.length ? (
            <View style={styles.section}>
              <SectionHeader
                title="Needs your attention"
                subtitle="Accept, prepare, then mark ready for pickup."
                actionLabel="All orders"
                onAction={() => router.push('/(vendor)/orders' as never)}
              />
              <View style={styles.orderList}>
                {actionable.slice(0, 3).map((order) => {
                  const action = vendorOrderAction(order.status);
                  return (
                    <Card key={order.id} style={styles.orderCard}>
                      <View style={styles.orderTop}>
                        <View style={styles.flex}>
                          <Text variant="label">#{order.id.slice(0, 8).toUpperCase()}</Text>
                          <Text variant="bodyStrong" numberOfLines={1} style={{ marginTop: 2 }}>
                            {order.items[0]?.product_name ?? 'Order'}
                            {order.items.length > 1 ? ` +${order.items.length - 1} more` : ''}
                          </Text>
                          <Text variant="caption" style={{ marginTop: 2 }}>
                            {timeAgo(order.created_at)} · {formatMoney(order.total_pesewas)}
                          </Text>
                        </View>
                        <StatusPill status={order.status} />
                      </View>
                      <View style={styles.orderActions}>
                        <Button
                          label="Open in orders"
                          variant="outline"
                          size="sm"
                          fullWidth={false}
                          onPress={() => router.push('/(vendor)/orders' as never)}
                        />
                        <Badge label={action?.label ?? statusLabel(order.status)} tone="amber" />
                      </View>
                    </Card>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionHeader
              title="Custom requests"
              subtitle="Customers looking for an item in your category."
            />
            {requestsQuery.isLoading ? (
              <LoadingState label="Checking requests…" />
            ) : requestsQuery.isError ? (
              <ErrorState
                message="Requests could not be loaded."
                onRetry={() => void requestsQuery.refetch()}
              />
            ) : offered.length === 0 ? (
              <Card style={styles.emptyCard}>
                <EmptyState
                  icon={Inbox}
                  title="No open requests"
                  description="New customer requests in your category will appear here."
                />
              </Card>
            ) : (
              <View style={styles.requestList}>
                {offered.map((offer) => (
                  <RequestCard
                    key={offer.id}
                    offer={offer}
                    declining={decliningId === offer.id}
                    onAccept={() => setPickerOffer(offer)}
                    onDecline={() => declineMutation.mutate(offer.id)}
                  />
                ))}
              </View>
            )}
          </View>

          <View style={styles.quickGrid}>
            <PressableCard
              onPress={() => router.push('/(vendor)/products' as never)}
              style={styles.quickCard}
            >
              <View style={styles.quickIcon}>
                <Package size={19} color={colors.greenDark} strokeWidth={2.2} />
              </View>
              <Text variant="bodyStrong" style={{ marginTop: spacing.sm }}>
                Products
              </Text>
              <Text variant="caption" style={{ marginTop: 1 }}>
                Availability & stock
              </Text>
              <ChevronRight
                size={16}
                color={colors.textMuted}
                strokeWidth={2.2}
                style={{ marginTop: spacing.sm }}
              />
            </PressableCard>
            <PressableCard
              onPress={() => router.push('/(vendor)/account' as never)}
              style={styles.quickCard}
            >
              <View style={[styles.quickIcon, { backgroundColor: colors.amberSoft }]}>
                <ShieldCheck size={19} color={colors.amber} strokeWidth={2.2} />
              </View>
              <Text variant="bodyStrong" style={{ marginTop: spacing.sm }}>
                Storefront
              </Text>
              <Text variant="caption" style={{ marginTop: 1 }}>
                Pickup & profile
              </Text>
              <ChevronRight
                size={16}
                color={colors.textMuted}
                strokeWidth={2.2}
                style={{ marginTop: spacing.sm }}
              />
            </PressableCard>
          </View>
        </>
      )}

      <Modal
        visible={Boolean(pickerOffer)}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerOffer(null)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={styles.modalDismiss} onPress={() => setPickerOffer(null)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <View style={styles.flex}>
                <Text variant="h3">Offer a product</Text>
                <Text variant="small" style={{ marginTop: 2 }}>
                  {pickerOffer
                    ? `${pickerOffer.request.item_name} · ${pickerOffer.request.quantity} requested`
                    : ''}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close product picker"
                onPress={() => setPickerOffer(null)}
                style={styles.sheetClose}
              >
                <X size={18} color={colors.textMuted} strokeWidth={2.4} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.sheetBody}>
              {availableProducts.length === 0 ? (
                <Text variant="small">
                  No available products. Mark an item available in Products first.
                </Text>
              ) : (
                availableProducts.map((product: VendorProduct) => (
                  <Pressable
                    key={product.id}
                    accessibilityRole="button"
                    onPress={() =>
                      pickerOffer &&
                      acceptMutation.mutate({ offerId: pickerOffer.id, productId: product.id })
                    }
                    style={({ pressed }) => [styles.productRow, pressed && { opacity: 0.8 }]}
                  >
                    <View style={styles.flex}>
                      <Text variant="smallStrong" numberOfLines={1}>
                        {product.name}
                      </Text>
                      <Text variant="caption" style={{ marginTop: 1 }}>
                        {formatMoney(product.price_pesewas)}
                        {product.stock_quantity != null
                          ? ` · ${product.stock_quantity} in stock`
                          : ''}
                      </Text>
                    </View>
                    <View style={styles.pickIcon}>
                      <Check size={15} color={colors.white} strokeWidth={2.8} />
                    </View>
                  </Pressable>
                ))
              )}
              {acceptMutation.isPending ? (
                <Text variant="caption" align="center" style={{ marginTop: spacing.md }}>
                  Sending your offer…
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function RequestCard({
  offer,
  onAccept,
  onDecline,
  declining,
}: {
  offer: VendorRequestOffer;
  onAccept: () => void;
  onDecline: () => void;
  declining: boolean;
}) {
  const seconds = useCountdown(offer.request.expires_at);
  const expired = seconds <= 0;

  return (
    <Card style={styles.requestCard}>
      <View style={styles.requestTop}>
        <View style={styles.flex}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {offer.request.item_name}
          </Text>
          <Text variant="caption" style={{ marginTop: 2 }}>
            Qty {offer.request.quantity} · {categoryLabel(offer.request.vendor_category)}
          </Text>
        </View>
        <Badge
          label={expired ? 'Expired' : `${Math.ceil(seconds / 60)} min left`}
          tone={expired ? 'red' : 'amber'}
        />
      </View>
      <View style={styles.requestAddress}>
        <MapPin size={13} color={colors.textMuted} strokeWidth={2.1} />
        <Text variant="caption" numberOfLines={2} style={styles.flex}>
          {offer.request.delivery_address}
        </Text>
      </View>
      {offer.request.delivery_notes ? (
        <Text variant="caption" style={{ marginTop: 4 }} numberOfLines={2}>
          Note: {offer.request.delivery_notes}
        </Text>
      ) : null}
      <View style={styles.requestActions}>
        <Button
          label="Decline"
          variant="outline"
          size="sm"
          fullWidth={false}
          loading={declining}
          disabled={expired}
          onPress={onDecline}
        />
        <Button
          label="Accept with a product"
          icon={Check}
          size="sm"
          fullWidth={false}
          disabled={expired}
          onPress={onAccept}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  noticeBlock: {
    marginTop: spacing.sm,
    gap: spacing.xs,
  },
  statRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  section: {
    marginTop: spacing.xl,
  },
  orderList: {
    gap: spacing.sm + 2,
  },
  orderCard: {
    padding: spacing.md + 2,
  },
  orderTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  orderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  emptyCard: {
    paddingVertical: 0,
  },
  requestList: {
    gap: spacing.sm + 2,
  },
  requestCard: {
    padding: spacing.md + 2,
  },
  requestTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  requestAddress: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
    marginTop: spacing.sm,
  },
  requestActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  quickGrid: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  quickCard: {
    flex: 1,
  },
  quickIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.overlay,
  },
  modalDismiss: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radii.xxl,
    borderTopRightRadius: radii.xxl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    maxHeight: '70%',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 12,
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetBody: {
    marginTop: spacing.xs,
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  pickIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
