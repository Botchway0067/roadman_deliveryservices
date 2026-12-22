import { useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { hapticTap } from '@/lib/device';
import { useReduceMotion } from '@/lib/motion';
import { colors, fonts, radii, shadows, spacing } from '@/theme';
import { Text } from './Text';
import type { IconComponent } from './icons';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'dark' | 'lime';
type Size = 'sm' | 'md' | 'lg';

type Props = {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  size?: Size;
  icon?: IconComponent;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
};

const variantStyles: Record<Variant, { bg: string; border: string; text: string }> = {
  primary: { bg: colors.green, border: colors.green, text: colors.white },
  secondary: { bg: colors.greenSoft, border: colors.greenSoft, text: colors.greenDark },
  outline: { bg: colors.card, border: colors.borderStrong, text: colors.text },
  ghost: { bg: 'transparent', border: 'transparent', text: colors.green },
  danger: { bg: colors.redSoft, border: colors.redSoft, text: colors.red },
  dark: { bg: colors.ink, border: colors.ink, text: colors.white },
  lime: { bg: colors.lime, border: colors.lime, text: colors.ink },
};

const heights: Record<Size, number> = { sm: 42, md: 52, lg: 58 };

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  loading = false,
  disabled = false,
  fullWidth = true,
  style,
}: Props) {
  const tone = variantStyles[variant];
  const isDisabled = disabled || loading;
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;

  const springTo = (value: number) => {
    if (reduceMotion) return;
    Animated.spring(scale, {
      toValue: value,
      useNativeDriver: true,
      speed: 32,
      bounciness: 5,
    }).start();
  };

  return (
    <Animated.View
      style={[
        {
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
          transform: [{ scale }],
        },
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        disabled={isDisabled}
        onPressIn={() => springTo(0.965)}
        onPressOut={() => springTo(1)}
        onPress={() => {
          if (isDisabled) return;
          hapticTap();
          onPress?.();
        }}
        style={({ pressed }) => [
          styles.base,
          {
            backgroundColor: tone.bg,
            borderColor: tone.border,
            minHeight: heights[size],
            paddingHorizontal: size === 'sm' ? spacing.lg : spacing.xl,
          },
          variant === 'primary' || variant === 'dark' || variant === 'lime'
            ? shadows.soft
            : null,
          pressed && !isDisabled && { opacity: 0.92 },
          isDisabled && { opacity: 0.5 },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={tone.text} />
        ) : (
          <View style={styles.content}>
            {Icon ? (
              <Icon size={size === 'sm' ? 16 : 18} color={tone.text} strokeWidth={2.4} />
            ) : null}
            <Text
              style={[
                styles.label,
                { color: tone.text, fontSize: size === 'sm' ? 13 : 15 },
              ]}
            >
              {label}
            </Text>
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

type IconButtonProps = {
  icon: IconComponent;
  onPress?: () => void;
  accessibilityLabel: string;
  tone?: 'soft' | 'ghost' | 'dark';
  size?: number;
};

export function IconButton({
  icon: Icon,
  onPress,
  accessibilityLabel,
  tone = 'soft',
  size = 44,
}: IconButtonProps) {
  const palette =
    tone === 'dark'
      ? { bg: colors.ink, color: colors.lime }
      : tone === 'ghost'
        ? { bg: 'transparent', color: colors.text }
        : { bg: colors.card, color: colors.text };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        hapticTap();
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.iconButton,
        { width: size, height: size, backgroundColor: palette.bg },
        tone === 'soft' && { borderWidth: 1, borderColor: colors.border },
        pressed && { opacity: 0.7, transform: [{ scale: 0.95 }] },
      ]}
    >
      <Icon size={size * 0.44} color={palette.color} strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  label: {
    fontFamily: fonts.bold,
    letterSpacing: -0.1,
  },
  iconButton: {
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
