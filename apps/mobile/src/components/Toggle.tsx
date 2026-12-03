import { Pressable, StyleSheet, View } from 'react-native';

import { hapticTap } from '@/lib/device';
import { colors } from '@/theme';

export function Toggle({
  value,
  onValueChange,
  disabled = false,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => {
        hapticTap();
        onValueChange(!value);
      }}
      style={({ pressed }) => [
        styles.track,
        value && styles.trackOn,
        disabled && { opacity: 0.45 },
        pressed && !disabled && { opacity: 0.8 },
      ]}
    >
      <View style={[styles.knob, value && styles.knobOn]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: 54,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.borderStrong,
    padding: 4,
    justifyContent: 'center',
  },
  trackOn: {
    backgroundColor: colors.green,
  },
  knob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.white,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  knobOn: {
    alignSelf: 'flex-end',
  },
});
