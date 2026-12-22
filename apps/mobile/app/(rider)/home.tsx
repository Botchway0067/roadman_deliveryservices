import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Inbox, MapPin, Navigation, ShieldCheck, Wallet } from 'lucide-react-native';

import { ActiveJobCard } from '@/components/ActiveJobCard';
import { Button } from '@/components/Button';
import { ModeChip } from '@/components/DeliveryMode';
import { Notice } from '@/components/Notice';
import { OfferCard } from '@/components/OfferCard';
import { ErrorState, LoadingState, RefreshControlView, Screen } from '@/components/Screen';
import { Avatar, Card, PressableCard, SectionHeader, Stat } from '@/components/Surface';
import { Text } from '@/components/Text';
import { Toggle } from '@/components/Toggle';
import { getErrorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatMoney, timeAgo } from '@/lib/format';
import {
  activeRiderJobs,
  liveOffers,
  useAvailability,
  useOfferActions,
  useRiderJobs,
  useRiderOffers,
  useRiderProfile,
  useUpdateRiderLocation,
} from '@/lib/rider';
import { colors, radii, spacing } from '@/theme';

export default function RiderHomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const profileQuery = useRiderProfile();
  const profile = profileQuery.data;
  const offersQuery = useRiderOffers(Boolean(profile?.is_available));
  const jobsQuery = useRiderJobs();
  const availability = useAvailability();
  const location = useUpdateRiderLocation();
  const { accept, decline } = useOfferActions();

  const offers = liveOffers(offersQuery.data);
  const activeJobs = activeRiderJobs(jobsQuery.data);
  const delivered = (jobsQuery.data ?? []).filter((job) => job.status === 'delivered');
  const recentEarnings = delivered.reduce(
    (sum, job) => sum + (job.partner_compensation_pesewas ?? 0),
    0,
  );

  const activeApproved = profile?.active_mode
    ? profile.modes.some((mode) => mode.mode === profile.active_mode && mode.status === 'approved')
    : false;
  const hasModes = (profile?.modes.length ?? 0) > 0;
  const canGoOnline = Boolean(profile?.is_verified && activeApproved);
  const firstName = user?.full_name.trim().split(/\s+/)[0] ?? 'rider';
  const refreshing =
    profileQuery.isRefetching || offersQuery.isRefetching || jobsQuery.isRefetching;

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={refreshing}
          onRefresh={() => {
            void profileQuery.refetch();
            void offersQuery.refetch();
            void jobsQuery.refetch();
          }}
        />
      }
    >
      <View style={styles.topRow}>
        <View style={styles.flex}>
          <Text variant="label">Partner dashboard</Text>
          <Text variant="h1" style={{ marginTop: 2 }}>
            Hi, {firstName}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open account"
          onPress={() => router.push('/(rider)/account' as never)}
        >
          <Avatar name={user?.full_name} />
        </Pressable>
      </View>

      {profileQuery.isLoading ? (
        <LoadingState label="Loading your profile…" />
      ) : profileQuery.isError || !profile ? (
        <ErrorState
          message={getErrorMessage(profileQuery.error)}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : (
        <>
          <View style={[styles.availability, profile.is_available && styles.availabilityOnline]}>
            <View style={styles.availabilityTop}>
              <View style={styles.statusRow}>
                <View style={[styles.statusDot, profile.is_available && styles.statusDotOn]} />
                <Text
                  variant="label"
                  color={profile.is_available ? colors.greenDark : colors.textMuted}
                >
                  {profile.is_available ? 'ONLINE' : 'OFFLINE'}
                </Text>
              </View>
              <Toggle
                value={profile.is_available}
                disabled={availability.isPending || (!profile.is_available && !canGoOnline)}
                onValueChange={(next) => availability.mutate(next)}
              />
            </View>

            <Text variant="h2" style={{ marginTop: spacing.md }}>
              {profile.is_available ? "You're taking deliveries" : 'Go online for offers'}
            </Text>
            <Text variant="small" style={{ marginTop: 4 }}>
              {profile.is_available
                ? 'Your location is used to match nearby jobs and shared with the customer only while a delivery is active.'
                : canGoOnline
                  ? 'We check your GPS first, then start sending nearby jobs.'
                  : 'Your account needs verification before you can receive offers.'}
            </Text>

            <View style={styles.locationRow}>
              <MapPin size={14} color={colors.textMuted} strokeWidth={2.1} />
              <Text variant="caption" style={styles.flex}>
                Location updated {timeAgo(profile.location_updated_at)}
              </Text>
              {profile.active_mode ? (
                <ModeChip mode={profile.active_mode} muted={!activeApproved} />
              ) : null}
            </View>

            {profile.is_available ? (
              <Pressable
                accessibilityRole="button"
                disabled={location.isPending}
                onPress={() => location.mutate()}
                style={styles.refreshLocation}
              >
                <Text variant="smallStrong" color={colors.green}>
                  {location.isPending ? 'Updating…' : 'Refresh GPS'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {!hasModes ? (
            <View style={styles.noticeBlock}>
              <Notice
                tone="warning"
                title="Set up your delivery modes"
                message="Choose walking, cycling, moto, or driving so dispatch knows what you can carry."
              />
              <Button
                label="Set up modes"
                icon={ShieldCheck}
                variant="secondary"
                size="sm"
                style={{ marginTop: spacing.sm }}
                onPress={() => router.push('/(rider)/onboarding' as never)}
              />
            </View>
          ) : !profile.is_verified ? (
            <View style={styles.noticeBlock}>
              <Notice
                tone="warning"
                title="Verification pending"
                message="An admin must approve your account and delivery modes before you can go online."
              />
            </View>
          ) : !activeApproved ? (
            <View style={styles.noticeBlock}>
              <Notice
                tone="info"
                title="Choose an approved mode"
                message="Your active mode is not approved yet. Switch to an approved mode in your account."
              />
              <Button
                label="Choose a mode"
                variant="secondary"
                size="sm"
                style={{ marginTop: spacing.sm }}
                onPress={() => router.push('/(rider)/account' as never)}
              />
            </View>
          ) : null}

          <View style={styles.statRow}>
            <Stat label="Live offers" value={offers.length} icon={Inbox} tone="amber" />
            <Stat
              label="Active jobs"
              value={activeJobs.length}
              icon={Navigation}
              hint={activeJobs.length ? 'Finish before new ones' : 'All clear'}
            />
          </View>

          <PressableCard
            onPress={() => router.push('/(rider)/earnings' as never)}
            style={{ marginTop: spacing.md }}
            accessibilityLabel="Open earnings"
          >
            <View style={styles.earningsRow}>
              <View style={styles.earningsIcon}>
                <Wallet size={19} color={colors.greenDark} strokeWidth={2.2} />
              </View>
              <View style={styles.flex}>
                <Text variant="label">Recent earnings</Text>
                <Text variant="h2" style={{ marginTop: 1 }}>
                  {formatMoney(recentEarnings)}
                </Text>
                <Text variant="caption">
                  {delivered.length} completed deliver{delivered.length === 1 ? 'y' : 'ies'}
                </Text>
              </View>
              <ChevronRight size={18} color={colors.textMuted} strokeWidth={2.2} />
            </View>
          </PressableCard>

          {activeJobs.length ? (
            <View style={styles.section}>
              <SectionHeader
                title="Active delivery"
                subtitle="Pick up the order, then complete with the customer PIN."
              />
              <ActiveJobCard
                job={activeJobs[0]}
                onPress={() => router.push(`/(rider)/job/${activeJobs[0].id}` as never)}
              />
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionHeader
              title="Live offers"
              subtitle={
                profile.is_available
                  ? 'Accept before the timer runs out.'
                  : 'Go online to start receiving offers.'
              }
              actionLabel={offers.length ? 'View all' : undefined}
              onAction={
                offers.length ? () => router.push('/(rider)/offers' as never) : undefined
              }
            />
            {offers.length === 0 ? (
              <Card style={styles.emptyCard}>
                <View style={styles.emptyIcon}>
                  <Inbox size={22} color={colors.green} strokeWidth={2} />
                </View>
                <Text variant="bodyStrong" style={{ marginTop: spacing.md }}>
                  No live offers yet
                </Text>
                <Text variant="small" align="center" style={styles.emptyText}>
                  {profile.is_available
                    ? 'Stay online. New deliveries are matched to your mode and location.'
                    : 'Go online and we will match nearby orders to your delivery mode.'}
                </Text>
              </Card>
            ) : (
              <View style={styles.offerList}>
                {offers.slice(0, 2).map((offer) => (
                  <OfferCard
                    key={offer.id}
                    offer={offer}
                    compact
                    accepting={accept.isPending && accept.variables === offer.id}
                    declining={decline.isPending && decline.variables === offer.id}
                    onAccept={() => accept.mutate(offer.id)}
                    onDecline={() => decline.mutate(offer.id)}
                  />
                ))}
              </View>
            )}
          </View>
        </>
      )}
    </Screen>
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
  availability: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  availabilityOnline: {
    backgroundColor: colors.greenTint,
    borderColor: '#CBEADB',
  },
  availabilityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.borderStrong,
  },
  statusDotOn: {
    backgroundColor: colors.green,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  refreshLocation: {
    alignSelf: 'flex-start',
    marginTop: spacing.sm,
    paddingVertical: 2,
  },
  noticeBlock: {
    marginTop: spacing.md,
  },
  statRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  earningsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  earningsIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: {
    marginTop: spacing.xl,
  },
  offerList: {
    gap: spacing.md,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  emptyIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    marginTop: 4,
    maxWidth: 270,
  },
});
