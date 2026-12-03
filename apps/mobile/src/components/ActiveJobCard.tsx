import { ChevronRight, MapPin, PackageCheck } from 'lucide-react-native';
import { Pressable, StyleSheet, View } from 'react-native';

import { hapticTap } from '@/lib/device';
import { formatMoney, statusLabel } from '@/lib/format';
import { StatusPill } from './Surface';
import { Text } from './Text';
import { colors, radii, shadows, spacing } from '@/theme';
import type { RiderJob } from '@/types/api';

export function ActiveJobCard({ job, onPress }: { job: RiderJob; onPress: () => void }) {
  const isPickedUp = job.status === 'picked_up';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open delivery ${job.vendor_name}`}
      onPress={() => {
        hapticTap();
        onPress();
      }}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text variant="label">Active delivery</Text>
          <Text variant="h3" style={{ marginTop: 2 }} numberOfLines={1}>
            {job.vendor_name}
          </Text>
        </View>
        <StatusPill status={job.status} />
      </View>

      <View style={styles.routeRow}>
        <View style={styles.routeIcon}>
          <PackageCheck size={17} color={colors.green} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text variant="caption">Pickup</Text>
          <Text variant="smallStrong" numberOfLines={1}>
            {job.pickup_address || job.pickup_landmark || 'See vendor instructions'}
          </Text>
        </View>
      </View>
      <View style={styles.routeRow}>
        <View style={[styles.routeIcon, { backgroundColor: colors.amberSoft }]}>
          <MapPin size={17} color={colors.amber} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text variant="caption">Deliver to</Text>
          <Text variant="smallStrong" numberOfLines={1}>
            {job.delivery_address}
          </Text>
        </View>
      </View>

      <View style={styles.footer}>
        <View>
          <Text variant="caption">{isPickedUp ? 'Complete with the customer PIN' : 'Next: pick up the order'}</Text>
          <Text variant="bodyStrong" color={colors.greenDark} style={{ marginTop: 1 }}>
            {formatMoney(job.partner_compensation_pesewas ?? 0)}
          </Text>
        </View>
        <View style={styles.open}>
          <Text variant="smallStrong" color={colors.green}>
            {isPickedUp ? 'Complete' : statusLabel(job.status)}
          </Text>
          <ChevronRight size={16} color={colors.green} strokeWidth={2.6} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...shadows.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerText: { flex: 1 },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  routeIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1 },
  footer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  open: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
});
