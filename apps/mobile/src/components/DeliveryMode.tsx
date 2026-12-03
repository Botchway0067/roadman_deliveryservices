import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Bike, Car, Check, Footprints, Zap } from 'lucide-react-native';

import { hapticTap } from '@/lib/device';
import { colors, radii, spacing } from '@/theme';
import type { DeliveryMode } from '@/types/api';
import { Text } from './Text';
import type { IconComponent } from './icons';

type ModeMeta = {
  label: string;
  description: string;
  icon: IconComponent;
  color: string;
  tint: string;
  defaultWeightKg: number;
  defaultItems: number;
  packages: string[];
};

export const DELIVERY_MODE_ORDER: DeliveryMode[] = ['walk', 'cycle', 'moto', 'drive'];

export const DELIVERY_MODE_META: Record<DeliveryMode, ModeMeta> = {
  walk: {
    label: 'Walk',
    description: 'No vehicle needed. Ideal for short, local deliveries.',
    icon: Footprints,
    color: colors.green,
    tint: colors.greenSoft,
    defaultWeightKg: 10,
    defaultItems: 8,
    packages: ['small', 'medium'],
  },
  cycle: {
    label: 'Cycle',
    description: 'Bicycle or e-bike. Great for nearby neighbourhood runs.',
    icon: Bike,
    color: colors.blue,
    tint: colors.blueSoft,
    defaultWeightKg: 20,
    defaultItems: 12,
    packages: ['small', 'medium', 'large'],
  },
  moto: {
    label: 'Moto',
    description: 'Motorcycle for fast, medium-weight deliveries.',
    icon: Zap,
    color: colors.amber,
    tint: colors.amberSoft,
    defaultWeightKg: 25,
    defaultItems: 20,
    packages: ['small', 'medium', 'large'],
  },
  drive: {
    label: 'Drive',
    description: 'Car or van for bulky, heavy, and larger orders.',
    icon: Car,
    color: colors.purple,
    tint: colors.purpleSoft,
    defaultWeightKg: 150,
    defaultItems: 50,
    packages: ['small', 'medium', 'large', 'extra_large'],
  },
};

export function ModeIcon({
  mode,
  size = 20,
  color,
}: {
  mode: DeliveryMode;
  size?: number;
  color?: string;
}) {
  const Icon = DELIVERY_MODE_META[mode].icon;
  return <Icon size={size} color={color ?? DELIVERY_MODE_META[mode].color} strokeWidth={2.2} />;
}

export function ModeIconBadge({ mode, size = 44 }: { mode: DeliveryMode; size?: number }) {
  const meta = DELIVERY_MODE_META[mode];
  return (
    <View
      style={[
        styles.iconBadge,
        {
          width: size,
          height: size,
          borderRadius: size * 0.32,
          backgroundColor: meta.tint,
        },
      ]}
    >
      <ModeIcon mode={mode} size={size * 0.46} />
    </View>
  );
}

export function ModeChip({ mode, muted = false }: { mode: DeliveryMode; muted?: boolean }) {
  const meta = DELIVERY_MODE_META[mode];
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: muted ? '#F0F2EF' : meta.tint },
      ]}
    >
      <ModeIcon mode={mode} size={13} color={muted ? colors.textMuted : meta.color} />
      <Text
        style={[styles.chipText, { color: muted ? colors.textMuted : meta.color }]}
      >
        {meta.label}
      </Text>
    </View>
  );
}

export function ModePicker({
  selected,
  onToggle,
  modes = DELIVERY_MODE_ORDER,
}: {
  selected: DeliveryMode[];
  onToggle: (mode: DeliveryMode) => void;
  modes?: DeliveryMode[];
}) {
  return (
    <View style={styles.grid}>
      {modes.map((mode) => {
        const meta = DELIVERY_MODE_META[mode];
        const isSelected = selected.includes(mode);
        return (
          <Pressable
            key={mode}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isSelected }}
            onPress={() => {
              hapticTap();
              onToggle(mode);
            }}
            style={({ pressed }) => [
              styles.modeCard,
              isSelected && { borderColor: meta.color, backgroundColor: meta.tint },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={styles.modeCardTop}>
              <ModeIconBadge mode={mode} size={42} />
              <View style={[styles.check, isSelected && { backgroundColor: meta.color, borderColor: meta.color }]}>
                {isSelected ? <Check size={13} color={colors.white} strokeWidth={3} /> : null}
              </View>
            </View>
            <Text variant="h3" style={{ marginTop: spacing.md }}>
              {meta.label}
            </Text>
            <Text variant="caption" style={{ marginTop: 3, lineHeight: 17 }}>
              {meta.description}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ModeOption({
  mode,
  selected,
  onPress,
  disabled = false,
  subtitle,
  right,
}: {
  mode: DeliveryMode;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  subtitle?: string;
  right?: ReactNode;
}) {
  const meta = DELIVERY_MODE_META[mode];
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={() => {
        hapticTap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.option,
        selected && { borderColor: meta.color, backgroundColor: meta.tint },
        disabled && { opacity: 0.45 },
        pressed && !disabled && { opacity: 0.85 },
      ]}
    >
      <ModeIconBadge mode={mode} size={42} />
      <View style={styles.optionText}>
        <Text variant="bodyStrong">{meta.label}</Text>
        <Text variant="caption" style={{ marginTop: 2 }}>
          {subtitle ?? meta.description}
        </Text>
      </View>
      {right ?? (
        <View style={[styles.radio, selected && { borderColor: meta.color }]}>
          {selected ? <View style={[styles.radioDot, { backgroundColor: meta.color }]} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm + 2,
  },
  modeCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radii.xl,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: spacing.md + 2,
  },
  modeCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  iconBadge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.full,
    alignSelf: 'flex-start',
  },
  chipText: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 11,
    lineHeight: 14,
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    borderRadius: radii.lg,
    padding: spacing.md + 2,
  },
  optionText: {
    flex: 1,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
});
