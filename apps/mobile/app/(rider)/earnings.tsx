import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { CalendarDays, ChevronRight, PackageCheck, Wallet } from 'lucide-react-native';

import { ErrorState, LoadingState, RefreshControlView, Screen, AppHeader } from '@/components/Screen';
import { PressableCard, SectionHeader, Stat, StatusPill } from '@/components/Surface';
import { Text } from '@/components/Text';
import { getErrorMessage } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { useRiderEarnings, useRiderJobs } from '@/lib/rider';
import { colors, radii, spacing } from '@/theme';
import type { RiderJob } from '@/types/api';

export default function RiderEarningsScreen() {
  const router = useRouter();
  const jobsQuery = useRiderJobs(false);
  const earningsQuery = useRiderEarnings(7);
  const earnings = earningsQuery.data;
  const delivered = ((jobsQuery.data ?? []) as RiderJob[])
    .filter((job) => job.status === 'delivered')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const total = earnings?.total_pesewas ?? 0;
  const today = earnings?.today_pesewas ?? 0;
  const week = earnings?.last_days_pesewas ?? 0;
  const deliveredTotal = earnings?.delivered_total ?? delivered.length;
  const average = deliveredTotal ? Math.round(total / deliveredTotal) : 0;

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={jobsQuery.isRefetching || earningsQuery.isRefetching}
          onRefresh={() => {
            void jobsQuery.refetch();
            void earningsQuery.refetch();
          }}
        />
      }
    >
      <AppHeader
        eyebrow="Partner wallet"
        title="Earnings"
        subtitle="Your payout for each completed delivery."
      />

      {jobsQuery.isLoading ? (
        <LoadingState label="Loading your deliveries…" />
      ) : jobsQuery.isError ? (
        <ErrorState
          message={getErrorMessage(jobsQuery.error)}
          onRetry={() => void jobsQuery.refetch()}
        />
      ) : (
        <>
          <LinearGradient
            colors={[colors.green, colors.greenDark]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <View style={styles.heroTop}>
              <View style={styles.heroIcon}>
                <Wallet size={20} color={colors.white} strokeWidth={2.2} />
              </View>
              <Text variant="label" color="rgba(255,255,255,0.78)">
                All-time payouts
              </Text>
            </View>
            <Text variant="display" color={colors.white} style={{ marginTop: spacing.lg }}>
              {formatMoney(total)}
            </Text>
            <Text variant="small" color="rgba(255,255,255,0.82)" style={{ marginTop: 4 }}>
              {deliveredTotal} completed deliver{deliveredTotal === 1 ? 'y' : 'ies'}
            </Text>
          </LinearGradient>

          <View style={styles.statRow}>
            <Stat label="Today" value={formatMoney(today)} icon={CalendarDays} />
            <Stat label="Last 7 days" value={formatMoney(week)} icon={PackageCheck} tone="amber" />
          </View>

          <View style={styles.statRow}>
            <Stat label="Average payout" value={formatMoney(average)} hint="Per delivery" />
            <Stat
              label="Delivered"
              value={String(deliveredTotal)}
              hint="Lifetime completed"
              icon={PackageCheck}
              tone="blue"
            />
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Delivery history"
              subtitle="The most recent completed deliveries."
            />
            {delivered.length === 0 ? (
              <View style={styles.empty}>
                <Text variant="bodyStrong">Nothing here yet</Text>
                <Text variant="small" align="center" style={{ marginTop: 4, maxWidth: 260 }}>
                  Complete your first delivery with the customer PIN and photo proof, then your
                  payout appears here.
                </Text>
                <Text
                  variant="smallStrong"
                  color={colors.green}
                  style={{ marginTop: spacing.md }}
                  onPress={() => router.push('/(rider)/offers' as never)}
                >
                  View live offers
                </Text>
              </View>
            ) : (
              <View style={styles.list}>
                {delivered.map((job) => (
                  <PressableCard
                    key={job.id}
                    onPress={() => router.push(`/(rider)/job/${job.id}` as never)}
                    accessibilityLabel={`Delivery for ${job.vendor_name}`}
                  >
                    <View style={styles.jobRow}>
                      <View style={styles.jobIcon}>
                        <PackageCheck size={18} color={colors.greenDark} strokeWidth={2.2} />
                      </View>
                      <View style={styles.flex}>
                        <Text variant="bodyStrong" numberOfLines={1}>
                          {job.vendor_name}
                        </Text>
                        <Text variant="caption" style={{ marginTop: 2 }} numberOfLines={1}>
                          {formatDate(job.created_at)} · {job.delivery_address}
                        </Text>
                      </View>
                      <View style={styles.jobRight}>
                        <Text variant="bodyStrong" color={colors.greenDark}>
                          {formatMoney(job.partner_compensation_pesewas ?? 0)}
                        </Text>
                        <StatusPill status={job.status} />
                      </View>
                    </View>
                  </PressableCard>
                ))}
              </View>
            )}
          </View>

          <PressableCard
            onPress={() => router.push('/(rider)/account' as never)}
            style={{ marginTop: spacing.xl }}
          >
            <View style={styles.helpRow}>
              <View style={styles.flex}>
                <Text variant="bodyStrong">Payout details</Text>
                <Text variant="caption" style={{ marginTop: 2 }}>
                  Update your rider profile and payout preferences.
                </Text>
              </View>
              <ChevronRight size={18} color={colors.textMuted} strokeWidth={2.2} />
            </View>
          </PressableCard>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: {
    borderRadius: radii.xl,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  heroIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  section: {
    marginTop: spacing.xl,
  },
  list: {
    gap: spacing.sm + 2,
  },
  jobRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  jobIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jobRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  empty: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.xl,
  },
  helpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
});
