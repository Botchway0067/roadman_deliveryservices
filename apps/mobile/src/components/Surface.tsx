import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { ChevronRight, Navigation } from 'lucide-react-native';

import { hapticTap } from '@/lib/device';
import { initials, statusLabel } from '@/lib/format';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import { Text } from './Text';
import type { IconComponent } from './icons';

export function Card({
  children,
  style,
  padded = true,
  elevated = true,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  padded?: boolean;
  elevated?: boolean;
}) {
  return (
    <View
      style={[
        styles.card,
        padded && styles.cardPadded,
        elevated && shadows.card,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function PressableCard({
  children,
  onPress,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        hapticTap();
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.card,
        styles.cardPadded,
        shadows.card,
        pressed && { opacity: 0.9, transform: [{ scale: 0.997 }] },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.divider, style]} />;
}

type BadgeTone = 'green' | 'amber' | 'red' | 'blue' | 'gray' | 'purple';

const badgeTones: Record<BadgeTone, { bg: string; text: string }> = {
  green: { bg: colors.greenSoft, text: colors.greenDark },
  amber: { bg: colors.amberSoft, text: colors.amber },
  red: { bg: colors.redSoft, text: colors.red },
  blue: { bg: colors.blueSoft, text: colors.blue },
  purple: { bg: colors.purpleSoft, text: colors.purple },
  gray: { bg: '#F0F2EF', text: colors.textSecondary },
};

export function Badge({
  label,
  tone = 'gray',
  icon: Icon,
}: {
  label: string;
  tone?: BadgeTone;
  icon?: IconComponent;
}) {
  const palette = badgeTones[tone];
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      {Icon ? <Icon size={12} color={palette.text} strokeWidth={2.4} /> : null}
      <Text style={[styles.badgeText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

export function statusTone(status: string | null | undefined): BadgeTone {
  if (!status) return 'gray';
  if (['delivered', 'completed', 'approved', 'paid', 'available', 'accepted'].includes(status)) {
    return 'green';
  }
  if (
    [
      'placed',
      'preparing',
      'ready',
      'rider_assigned',
      'picked_up',
      'pending',
      'searching',
      'offered',
      'awaiting_confirmation',
    ].includes(status)
  ) {
    return 'amber';
  }
  if (['assigned'].includes(status)) return 'blue';
  if (['cancelled', 'rejected', 'suspended', 'expired', 'failed', 'declined', 'payment_failed'].includes(status)) {
    return 'red';
  }
  return 'gray';
}

export function StatusPill({ status, label }: { status: string; label?: string }) {
  return <Badge label={label ?? statusLabel(status)} tone={statusTone(status)} />;
}

export function Avatar({
  name,
  size = 44,
  tone = 'green',
}: {
  name: string | null | undefined;
  size?: number;
  tone?: 'green' | 'dark';
}) {
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: tone === 'dark' ? colors.text : colors.greenSoft,
        },
      ]}
    >
      <Text
        style={{
          fontFamily: fonts.bold,
          fontSize: size * 0.34,
          color: tone === 'dark' ? colors.white : colors.greenDark,
        }}
      >
        {initials(name)}
      </Text>
    </View>
  );
}

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <View style={styles.brand}>
      <View style={[styles.brandMark, compact && styles.brandMarkCompact]}>
        <Navigation size={compact ? 16 : 19} color={colors.white} strokeWidth={2.6} />
      </View>
      <View>
        <Text style={[styles.brandName, compact && { fontSize: 16 }]}>RoadMan</Text>
        {!compact ? <Text style={styles.brandTag}>Delivery</Text> : null}
      </View>
    </View>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
  style,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <View style={styles.flex}>
        <Text variant="h2">{title}</Text>
        {subtitle ? (
          <Text variant="small" style={{ marginTop: 2 }}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            hapticTap();
            onAction();
          }}
          style={({ pressed }) => [styles.sectionAction, pressed && { opacity: 0.6 }]}
        >
          <Text variant="smallStrong" color={colors.green}>
            {actionLabel}
          </Text>
          <ChevronRight size={14} color={colors.green} strokeWidth={2.6} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'green',
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: IconComponent;
  tone?: BadgeTone;
}) {
  const palette = badgeTones[tone];
  return (
    <View style={styles.stat}>
      {Icon ? (
        <View style={[styles.statIcon, { backgroundColor: palette.bg }]}>
          <Icon size={18} color={palette.text} strokeWidth={2.3} />
        </View>
      ) : null}
      <Text variant="h2" style={{ marginTop: spacing.sm }}>
        {value}
      </Text>
      <Text variant="smallStrong" style={{ marginTop: 1 }}>
        {label}
      </Text>
      {hint ? (
        <Text variant="caption" style={{ marginTop: 2 }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function KeyValueRow({
  label,
  value,
  strong,
  valueColor,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
  valueColor?: string;
}) {
  return (
    <View style={styles.keyValueRow}>
      <Text variant="small">{label}</Text>
      {typeof value === 'string' ? (
        <Text variant={strong ? 'bodyStrong' : 'smallStrong'} color={valueColor} style={styles.keyValueText}>
          {value}
        </Text>
      ) : (
        <View style={styles.keyValueNode}>{value}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardPadded: { padding: spacing.lg },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.md,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm + 1,
    paddingVertical: 5,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 14,
  },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
  },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-8deg' }],
  },
  brandMarkCompact: { width: 32, height: 32, borderRadius: 10 },
  brandName: {
    fontFamily: fonts.extrabold,
    fontSize: 20,
    lineHeight: 22,
    letterSpacing: -0.5,
    color: colors.text,
  },
  brandTag: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 1.6,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  sectionAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingBottom: 2,
  },
  stat: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
  },
  statIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyValueRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: 7,
  },
  keyValueText: {
    flex: 1,
    textAlign: 'right',
  },
  keyValueNode: {
    flex: 1,
    alignItems: 'flex-end',
  },
});
