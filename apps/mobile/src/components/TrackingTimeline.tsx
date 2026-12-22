import { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';

import { useReduceMotion } from '@/lib/motion';
import { TRACKING_STEPS, trackingStepIndex } from '@/lib/tracking';
import { colors, fonts, spacing } from '@/theme';
import type { DeliveryTracking } from '@/types/api';
import { Text } from './Text';

const ROW_HEIGHT = 46;
const DOT_SIZE = 26;

export function TrackingTimeline({
  stage,
  tracking,
  compact = false,
}: {
  stage: string;
  tracking?: DeliveryTracking;
  compact?: boolean;
}) {
  const reduceMotion = useReduceMotion();
  const currentIndex = trackingStepIndex(stage);
  const delivered = stage === 'delivered';
  const lastIndex = TRACKING_STEPS.length - 1;
  const progress = delivered ? 1 : Math.max(0, Math.min(1, currentIndex / lastIndex));
  const totalHeight = lastIndex * ROW_HEIGHT;

  const fill = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduceMotion) {
      fill.setValue(progress);
      return;
    }
    const animation = Animated.timing(fill, {
      toValue: progress,
      duration: 650,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [fill, progress, reduceMotion]);

  useEffect(() => {
    if (reduceMotion || delivered) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1500,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [delivered, pulse, reduceMotion]);

  const fillHeight = fill.interpolate({
    inputRange: [0, 1],
    outputRange: [0, totalHeight],
  });
  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.55] });
  const pulseOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] });

  return (
    <View>
      <View>
        <View pointerEvents="none" style={styles.track}>
          <Animated.View style={[styles.trackFill, { height: fillHeight }]} />
        </View>
        {TRACKING_STEPS.map((step, index) => {
          const complete = delivered ? true : index < currentIndex;
          const current = !delivered && index === currentIndex;
          return (
            <View
              key={step.key}
              style={styles.row}
              accessibilityState={{ selected: current }}
              accessibilityLabel={`${step.label}${complete ? ', completed' : current ? ', current step' : ''}`}
            >
              <View style={styles.dotColumn}>
                {current && !reduceMotion ? (
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.pulseRing,
                      { opacity: pulseOpacity, transform: [{ scale: pulseScale }] },
                    ]}
                  />
                ) : null}
                <View
                  style={[
                    styles.dot,
                    complete && styles.dotComplete,
                    current && styles.dotCurrent,
                  ]}
                >
                  {complete ? (
                    <Check size={13} color={colors.white} strokeWidth={3} />
                  ) : current ? (
                    <View style={styles.dotCore} />
                  ) : null}
                </View>
              </View>
              <View style={styles.copy}>
                <Text
                  style={[
                    styles.label,
                    complete && styles.labelComplete,
                    current && styles.labelCurrent,
                    !complete && !current && styles.labelUpcoming,
                  ]}
                  numberOfLines={1}
                >
                  {step.label}
                </Text>
                {!compact ? (
                  <Text style={styles.hint} numberOfLines={1}>
                    {step.hint}
                  </Text>
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
      {tracking?.active_delivery ? (
        <Text variant="caption" style={styles.note}>
          {tracking.partner_location_fresh
            ? 'Live updates are on while your delivery is active.'
            : 'Waiting for a fresh GPS signal from your partner; showing the last known position.'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    position: 'absolute',
    left: (DOT_SIZE - 2) / 2,
    top: ROW_HEIGHT / 2,
    width: 2,
    height: (TRACKING_STEPS.length - 1) * ROW_HEIGHT,
    borderRadius: 2,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  trackFill: {
    width: '100%',
    borderRadius: 2,
    backgroundColor: colors.green,
  },
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  dotColumn: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotComplete: {
    borderColor: colors.green,
    backgroundColor: colors.green,
  },
  dotCurrent: {
    borderColor: colors.green,
    backgroundColor: colors.green,
  },
  dotCore: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.white,
  },
  pulseRing: {
    position: 'absolute',
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 2,
    borderColor: 'rgba(8,127,91,0.45)',
  },
  copy: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
  },
  labelComplete: {
    color: colors.text,
  },
  labelCurrent: {
    fontFamily: fonts.extrabold,
    color: colors.greenDark,
  },
  labelUpcoming: {
    color: colors.textMuted,
    fontFamily: fonts.medium,
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 15,
    color: colors.textMuted,
  },
  note: {
    marginTop: spacing.sm,
    marginLeft: DOT_SIZE + spacing.md,
    lineHeight: 17,
  },
});
