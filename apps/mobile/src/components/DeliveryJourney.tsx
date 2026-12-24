import { Pressable, Share, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Share2, Sparkles } from 'lucide-react-native';

import { DELIVERY_MODE_META } from '@/components/DeliveryMode';
import { Text } from '@/components/Text';
import { formatMoney } from '@/lib/format';
import { formatJourneyDuration, modeNoun, type JourneyTone } from '@/lib/journey';
import { formatDistanceKm, haversineKm } from '@/lib/tracking';
import { colors, fonts, radii, spacing } from '@/theme';
import type { DeliveryTracking, Order } from '@/types/api';

export function JourneyToneToggle({
  tone,
  onChange,
}: {
  tone: JourneyTone;
  onChange: (tone: JourneyTone) => void;
}) {
  return (
    <View style={styles.toneToggle} accessibilityRole="radiogroup">
      {(['pidgin', 'plain'] as JourneyTone[]).map((option) => {
        const active = tone === option;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option)}
            style={[styles.toneOption, active && styles.toneOptionActive]}
          >
            <Text style={[styles.toneText, active && styles.toneTextActive]}>
              {option === 'pidgin' ? 'Pidgin' : 'Plain'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function DeliveryStory({
  order,
  tracking,
  style,
}: {
  order: Order;
  tracking?: DeliveryTracking;
  style?: StyleProp<ViewStyle>;
}) {
  const deliveredAt = tracking?.delivered_at ?? null;
  const mode = tracking?.partner_mode ?? tracking?.delivery_mode ?? order.delivery_mode;
  const modeLabel = mode ? DELIVERY_MODE_META[mode].label : 'RoadMan delivery';
  const partnerName = tracking?.partner_name?.trim();
  const partner = partnerName || `your RoadMan ${modeNoun(mode)}`;
  const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
  const itemNames = order.items
    .map((item) => item.product_name)
    .slice(0, 2)
    .join(' + ');
  const duration = formatJourneyDuration(order.created_at, deliveredAt);
  const distance =
    tracking?.pickup_latitude != null &&
    tracking.pickup_longitude != null &&
    tracking.delivery_latitude != null &&
    tracking.delivery_longitude != null
      ? haversineKm(
          { latitude: tracking.pickup_latitude, longitude: tracking.pickup_longitude },
          { latitude: tracking.delivery_latitude, longitude: tracking.delivery_longitude },
        )
      : null;
  const distanceLabel = distance != null ? formatDistanceKm(distance) : null;

  const shareStory = async () => {
    const message = [
      `My RoadMan order #${order.id.slice(0, 8).toUpperCase()} is delivered!`,
      `${itemCount} item${itemCount === 1 ? '' : 's'}${duration ? ` · ${duration}` : ''} · ${modeLabel}`,
      `Delivered by ${partner}.`,
    ].join('\n');
    try {
      await Share.share({ title: 'My RoadMan delivery story', message });
    } catch {
      // Sharing is optional and can be dismissed.
    }
  };

  return (
    <LinearGradient
      colors={['#082A20', '#0A4837', '#0E6B4F']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.story, style]}
    >
      <View style={styles.storyBadge}>
        <Sparkles size={12} color={colors.lime} strokeWidth={2.4} />
        <Text style={styles.storyBadgeText}>Delivery story</Text>
      </View>
      <Text style={styles.storyTitle}>E don reach! 🎉</Text>
      <Text style={styles.storySubtitle}>
        Delivered by {partner} · {modeLabel}
      </Text>

      <View style={styles.storyStats}>
        <View style={styles.storyStat}>
          <Text style={styles.storyStatLabel}>Items</Text>
          <Text style={styles.storyStatValue}>{itemCount}</Text>
          <Text style={styles.storyStatHint} numberOfLines={1}>
            {itemNames || 'Order'}
          </Text>
        </View>
        <View style={styles.storyStat}>
          <Text style={styles.storyStatLabel}>Travel time</Text>
          <Text style={styles.storyStatValue}>{duration ?? '—'}</Text>
          <Text style={styles.storyStatHint}>Order to doorstep</Text>
        </View>
        <View style={styles.storyStat}>
          <Text style={styles.storyStatLabel}>Distance</Text>
          <Text style={styles.storyStatValue}>{distanceLabel ?? '—'}</Text>
          <Text style={styles.storyStatHint}>Pickup to drop-off</Text>
        </View>
        <View style={styles.storyStat}>
          <Text style={styles.storyStatLabel}>Handover</Text>
          <Text style={[styles.storyStatValue, styles.storyStatValueText]}>PIN verified</Text>
          <Text style={styles.storyStatHint}>Total {formatMoney(order.total_pesewas)}</Text>
        </View>
      </View>

      <View style={styles.storyFooter}>
        <Text style={styles.storyStamp}>RoadMan Fresh · Accra</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Share delivery story"
          onPress={() => void shareStory()}
          style={({ pressed }) => [styles.shareButton, pressed && { opacity: 0.85 }]}
        >
          <Share2 size={13} color="#10261C" strokeWidth={2.4} />
          <Text style={styles.shareButtonText}>Share story</Text>
        </Pressable>
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  toneToggle: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    padding: 3,
    borderRadius: radii.full,
    backgroundColor: colors.soft,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toneOption: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  toneOptionActive: {
    backgroundColor: colors.green,
  },
  toneText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 13,
    color: colors.textSecondary,
  },
  toneTextActive: {
    color: colors.white,
  },
  story: {
    borderRadius: radii.xl,
    padding: spacing.xl,
    overflow: 'hidden',
  },
  storyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
    backgroundColor: 'rgba(217,242,124,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(217,242,124,0.25)',
  },
  storyBadgeText: {
    fontFamily: fonts.extrabold,
    fontSize: 9,
    lineHeight: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: colors.lime,
  },
  storyTitle: {
    marginTop: spacing.md,
    fontFamily: fonts.display,
    fontSize: 32,
    lineHeight: 36,
    letterSpacing: -1.2,
    color: colors.white,
  },
  storySubtitle: {
    marginTop: 6,
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: 'rgba(255,255,255,0.72)',
  },
  storyStats: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  storyStat: {
    flexGrow: 1,
    flexBasis: '46%',
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  storyStatLabel: {
    fontFamily: fonts.extrabold,
    fontSize: 8.5,
    lineHeight: 12,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.56)',
  },
  storyStatValue: {
    marginTop: 4,
    fontFamily: fonts.display,
    fontSize: 21,
    lineHeight: 25,
    letterSpacing: -0.6,
    color: colors.white,
  },
  storyStatValueText: {
    fontSize: 15,
    lineHeight: 25,
  },
  storyStatHint: {
    marginTop: 3,
    fontFamily: fonts.regular,
    fontSize: 10,
    lineHeight: 14,
    color: 'rgba(255,255,255,0.58)',
  },
  storyFooter: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  storyStamp: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: 'rgba(255,255,255,0.68)',
  },
  shareButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.full,
    backgroundColor: colors.lime,
  },
  shareButtonText: {
    fontFamily: fonts.extrabold,
    fontSize: 11,
    color: '#10261C',
  },
});
