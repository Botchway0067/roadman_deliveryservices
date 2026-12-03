import { StyleSheet, View } from 'react-native';
import { CheckCircle2, CircleAlert, Info } from 'lucide-react-native';

import { colors, radii, spacing } from '@/theme';
import { Text } from './Text';

type Tone = 'error' | 'success' | 'info' | 'warning';

const tones: Record<Tone, { bg: string; border: string; color: string }> = {
  error: { bg: '#FDF2F0', border: '#F3D2CD', color: colors.red },
  success: { bg: '#F1FAF5', border: '#CBEADB', color: colors.greenDark },
  info: { bg: '#F2F6FF', border: '#D5E2FF', color: colors.blue },
  warning: { bg: '#FDF6EA', border: '#F1DEBE', color: colors.amber },
};

export function Notice({
  message,
  tone = 'error',
  title,
}: {
  message: string;
  tone?: Tone;
  title?: string;
}) {
  const palette = tones[tone];
  const Icon = tone === 'error' ? CircleAlert : tone === 'info' ? Info : CheckCircle2;
  return (
    <View style={[styles.wrap, { backgroundColor: palette.bg, borderColor: palette.border }]}>
      <Icon size={18} color={palette.color} strokeWidth={2.2} />
      <View style={styles.textWrap}>
        {title ? (
          <Text variant="smallStrong" color={palette.color}>
            {title}
          </Text>
        ) : null}
        <Text variant="small" color={tone === 'success' ? colors.greenDark : colors.text}>
          {message}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.md,
  },
  textWrap: {
    flex: 1,
    gap: 2,
  },
});
