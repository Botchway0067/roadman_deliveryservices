import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Clock3 } from 'lucide-react-native';

import { colors, radii, spacing } from '@/theme';
import { Text } from './Text';

export function useCountdown(expiresAt: string | null | undefined) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!expiresAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  if (!expiresAt) return 0;
  const target = new Date(expiresAt).getTime();
  if (Number.isNaN(target)) return 0;
  return Math.max(0, Math.ceil((target - now) / 1000));
}

export function formatCountdown(seconds: number) {
  if (seconds <= 0) return 'Expired';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function Countdown({
  expiresAt,
  prefix = '',
  suffix = 'left',
  compact = false,
}: {
  expiresAt: string;
  prefix?: string;
  suffix?: string;
  compact?: boolean;
}) {
  const seconds = useCountdown(expiresAt);
  const expired = seconds <= 0;
  const urgent = !expired && seconds <= 60;
  const palette = expired
    ? { bg: '#F0F2EF', text: colors.textMuted }
    : urgent
      ? { bg: colors.redSoft, text: colors.red }
      : { bg: colors.amberSoft, text: colors.amber };

  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }, compact && styles.pillCompact]}>
      <Clock3 size={compact ? 11 : 12} color={palette.text} strokeWidth={2.5} />
      <Text style={[styles.text, { color: palette.text }, compact && { fontSize: 10 }]}>
        {expired ? 'Expired' : `${prefix}${formatCountdown(seconds)}${suffix ? ` ${suffix}` : ''}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
  },
  pillCompact: { paddingVertical: 3, paddingHorizontal: 6 },
  text: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 11,
    lineHeight: 14,
  },
});
