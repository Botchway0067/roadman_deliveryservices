import { StyleSheet, View } from 'react-native';
import { Check, MapPin, PackageOpen, Route, X } from 'lucide-react-native';

import { Countdown, useCountdown } from './Countdown';
import { ModeChip } from './DeliveryMode';
import { Badge } from './Surface';
import { Button } from './Button';
import { Text } from './Text';
import { formatMoney } from '@/lib/format';
import { colors, radii, spacing } from '@/theme';
import type { RiderOffer } from '@/types/api';

export function OfferCard({
  offer,
  onAccept,
  onDecline,
  accepting = false,
  declining = false,
  disabled = false,
  compact = false,
}: {
  offer: RiderOffer;
  onAccept: () => void;
  onDecline: () => void;
  accepting?: boolean;
  declining?: boolean;
  disabled?: boolean;
  compact?: boolean;
}) {
  const seconds = useCountdown(offer.expires_at);
  const expired = seconds <= 0;

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <ModeChip mode={offer.mode} />
        <Countdown expiresAt={offer.expires_at} compact />
      </View>

      <Text variant="h3" style={{ marginTop: spacing.md }}>
        {offer.package_summary}
      </Text>

      <View style={styles.route}>
        <View style={styles.routeColumn}>
          <View style={[styles.dot, { backgroundColor: colors.green }]} />
          <View style={styles.routeLine} />
          <View style={[styles.dot, { backgroundColor: colors.text }]} />
        </View>
        <View style={styles.routeLabels}>
          <View style={styles.routeRow}>
            <Text variant="smallStrong" numberOfLines={1}>
              {offer.pickup_area}
            </Text>
            <Text variant="caption">{offer.pickup_distance_km.toFixed(1)} km</Text>
          </View>
          <View style={[styles.routeRow, { marginTop: spacing.md + 2 }]}>
            <Text variant="smallStrong" numberOfLines={1}>
              {offer.destination_area}
            </Text>
            <Text variant="caption">{offer.delivery_distance_km.toFixed(1)} km</Text>
          </View>
        </View>
      </View>

      <View style={styles.metaRow}>
        <View style={styles.metaItem}>
          <PackageOpen size={14} color={colors.textMuted} strokeWidth={2.1} />
          <Text variant="caption">
            {offer.item_count} item{offer.item_count === 1 ? '' : 's'}
            {offer.total_weight_kg ? ` · ${offer.total_weight_kg} kg` : ''}
          </Text>
        </View>
        <View style={styles.metaItem}>
          <Route size={14} color={colors.textMuted} strokeWidth={2.1} />
          <Text variant="caption">
            {offer.estimated_pickup_minutes} + {offer.estimated_delivery_minutes} min
          </Text>
        </View>
        {offer.is_fragile ? <Badge label="Fragile" tone="amber" /> : null}
      </View>

      {!compact && offer.explanation.length ? (
        <View style={styles.explanation}>
          <MapPin size={13} color={colors.green} strokeWidth={2.2} />
          <Text variant="caption" style={{ flex: 1 }}>
            Matched because {offer.explanation.join(' · ')}
          </Text>
        </View>
      ) : null}

      <View style={styles.footer}>
        <View>
          <Text variant="label">You earn</Text>
          <Text variant="h2" color={colors.greenDark} style={{ marginTop: 2 }}>
            {formatMoney(offer.partner_compensation_pesewas)}
          </Text>
        </View>
        <View style={styles.actions}>
          <Button
            label="Decline"
            icon={X}
            variant="outline"
            size="sm"
            fullWidth={false}
            loading={declining}
            disabled={disabled || accepting || expired}
            onPress={onDecline}
          />
          <Button
            label={expired ? 'Expired' : 'Accept'}
            icon={Check}
            size="sm"
            fullWidth={false}
            loading={accepting}
            disabled={disabled || declining || expired}
            onPress={onAccept}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  route: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  routeColumn: {
    alignItems: 'center',
    paddingTop: 4,
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  routeLine: {
    width: 1.5,
    flex: 1,
    minHeight: 22,
    backgroundColor: colors.borderStrong,
    marginVertical: 3,
  },
  routeLabels: { flex: 1 },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.md,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  explanation: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: colors.greenTint,
    borderRadius: radii.md,
    padding: spacing.sm + 2,
    marginTop: spacing.md,
    alignItems: 'flex-start',
  },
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
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
