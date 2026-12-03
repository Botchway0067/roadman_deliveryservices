import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Inbox, MapPin, Timer, TrendingUp } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { DELIVERY_MODE_META } from '@/components/DeliveryMode';
import { Notice } from '@/components/Notice';
import { OfferCard } from '@/components/OfferCard';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Badge, Card, SectionHeader } from '@/components/Surface';
import { Text } from '@/components/Text';
import { getErrorMessage } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import {
  liveOffers,
  useAvailability,
  useOfferActions,
  useRiderOffers,
  useRiderProfile,
} from '@/lib/rider';
import { colors, radii, spacing } from '@/theme';

export default function RiderOffersScreen() {
  const router = useRouter();
  const profileQuery = useRiderProfile();
  const profile = profileQuery.data;
  const offersQuery = useRiderOffers(Boolean(profile?.is_available));
  const availability = useAvailability();
  const { accept, decline } = useOfferActions();

  const offers = liveOffers(offersQuery.data);
  const bestPay = offers.reduce(
    (max, offer) => Math.max(max, offer.partner_compensation_pesewas),
    0,
  );
  const totalDistance = offers.reduce(
    (sum, offer) => sum + offer.pickup_distance_km + offer.delivery_distance_km,
    0,
  );

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={offersQuery.isRefetching || profileQuery.isRefetching}
          onRefresh={() => {
            void offersQuery.refetch();
            void profileQuery.refetch();
          }}
        />
      }
    >
      <AppHeader
        eyebrow="Partner inbox"
        title="Delivery offers"
        subtitle="Only jobs that match your mode, capacity, and location."
        right={
          profile?.is_available ? (
            <Badge label="Online" tone="green" />
          ) : (
            <Badge label="Offline" tone="gray" />
          )
        }
      />

      {profileQuery.isLoading ? (
        <LoadingState label="Checking your rider profile…" />
      ) : profileQuery.isError || !profile ? (
        <ErrorState
          message={getErrorMessage(profileQuery.error)}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : (
        <>
          {!profile.is_verified ? (
            <Notice
              tone="warning"
              title="Verification pending"
              message="Offers start after an admin approves your account and delivery modes."
            />
          ) : !profile.is_available ? (
            <View style={styles.offlineBlock}>
              <Notice
                tone="info"
                title="You're offline"
                message="Go online to have nearby deliveries matched to you."
              />
              <Button
                label={availability.isPending ? 'Going online…' : 'Go online'}
                size="sm"
                loading={availability.isPending}
                style={{ marginTop: spacing.sm }}
                onPress={() => availability.mutate(true)}
              />
            </View>
          ) : null}

          {profile.is_available && offers.length ? (
            <View style={styles.summaryRow}>
              <View style={styles.summaryItem}>
                <MapPin size={15} color={colors.green} strokeWidth={2.2} />
                <Text variant="smallStrong">{offers.length} nearby</Text>
                <Text variant="caption">{totalDistance.toFixed(1)} km total</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryItem}>
                <TrendingUp size={15} color={colors.amber} strokeWidth={2.2} />
                <Text variant="smallStrong">Best pay</Text>
                <Text variant="caption">{formatMoney(bestPay)}</Text>
              </View>
            </View>
          ) : null}

          <View style={{ marginTop: spacing.xl }}>
            <SectionHeader
              title="Live now"
              subtitle={
                offers.length
                  ? 'Accept quickly — other riders see the same offers.'
                  : 'Refreshes every 10 seconds while you are online.'
              }
            />
            {offersQuery.isLoading ? (
              <LoadingState label="Fetching offers…" />
            ) : offersQuery.isError ? (
              <ErrorState
                message={getErrorMessage(offersQuery.error)}
                onRetry={() => void offersQuery.refetch()}
              />
            ) : offers.length === 0 ? (
              <Card style={styles.emptyCard}>
                <EmptyState
                  icon={Inbox}
                  title="No live offers"
                  description={
                    profile.is_available
                      ? 'You are online and ready. New deliveries will appear here as soon as they are dispatched.'
                      : 'Go online to start receiving delivery offers.'
                  }
                  actionLabel={profile.is_available ? 'Refresh' : undefined}
                  onAction={profile.is_available ? () => void offersQuery.refetch() : undefined}
                />
              </Card>
            ) : (
              <View style={styles.list}>
                {offers.map((offer) => (
                  <OfferCard
                    key={offer.id}
                    offer={offer}
                    accepting={accept.isPending && accept.variables === offer.id}
                    declining={decline.isPending && decline.variables === offer.id}
                    onAccept={() => accept.mutate(offer.id)}
                    onDecline={() => decline.mutate(offer.id)}
                  />
                ))}
              </View>
            )}
          </View>

          <Card style={styles.tipCard}>
            <View style={styles.tipIcon}>
              <Timer size={18} color={colors.amber} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong">How matching works</Text>
              <Text variant="small" style={{ marginTop: 3 }}>
                {profile.active_mode
                  ? `You are matched as a ${DELIVERY_MODE_META[profile.active_mode].label.toLowerCase()} partner. Walking, cycling, moto, and driving each carry different weight and package limits.`
                  : 'Pick a delivery mode in your account so dispatch can match you.'}
              </Text>
            </View>
          </Card>

          <Button
            label="Manage my modes"
            variant="ghost"
            size="sm"
            style={{ marginTop: spacing.lg }}
            onPress={() => router.push('/(rider)/account' as never)}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  offlineBlock: {
    marginBottom: spacing.lg,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
  },
  summaryItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  summaryDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.border,
    marginHorizontal: spacing.md,
  },
  list: {
    gap: spacing.md,
  },
  emptyCard: {
    paddingVertical: 0,
  },
  tipCard: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  tipIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
