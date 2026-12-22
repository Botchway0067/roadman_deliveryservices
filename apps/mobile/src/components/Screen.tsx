import type { ReactNode } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, CircleAlert, RefreshCw } from 'lucide-react-native';
import { useRouter } from 'expo-router';

import { hapticTap } from '@/lib/device';
import { colors, radii, spacing } from '@/theme';
import { Button } from './Button';
import { SkeletonList } from './Skeleton';
import { Text } from './Text';
import type { IconComponent } from './icons';

export function Screen({
  children,
  scroll = true,
  padded = true,
  contentStyle,
  refreshControl,
  style,
  edges = ['top', 'left', 'right'],
}: {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  refreshControl?: ScrollViewProps['refreshControl'];
  style?: StyleProp<ViewStyle>;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
}) {
  return (
    <SafeAreaView style={[styles.safe, style]} edges={edges}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[
            padded && styles.padded,
            { paddingBottom: 120 },
            contentStyle,
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshControl}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.flex, padded && styles.padded, contentStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function AppHeader({
  title,
  subtitle,
  eyebrow,
  back = false,
  fallbackHref = '/',
  right,
  style,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  back?: boolean;
  fallbackHref?: string;
  right?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const router = useRouter();
  return (
    <View style={[styles.header, style]}>
      <View style={styles.headerTop}>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => {
              hapticTap();
              if (router.canGoBack()) router.back();
              else router.replace(fallbackHref as never);
            }}
            style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}
          >
            <ArrowLeft size={20} color={colors.text} strokeWidth={2.4} />
          </Pressable>
        ) : null}
        <View style={styles.headerText}>
          {eyebrow ? (
            <Text variant="label" color={colors.green}>
              {eyebrow}
            </Text>
          ) : null}
          <Text variant="h1" style={eyebrow ? { marginTop: 5 } : undefined}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="small" style={{ marginTop: 5 }}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right ? <View style={styles.headerRight}>{right}</View> : null}
      </View>
    </View>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: IconComponent;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.state}>
      <View style={styles.stateIcon}>
        <Icon size={28} color={colors.green} strokeWidth={1.9} />
      </View>
      <Text variant="h3" align="center" style={{ marginTop: spacing.lg }}>
        {title}
      </Text>
      {description ? (
        <Text variant="small" align="center" style={styles.stateDescription}>
          {description}
        </Text>
      ) : null}
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          onPress={onAction}
          variant="primary"
          size="sm"
          fullWidth={false}
          style={{ marginTop: spacing.lg }}
        />
      ) : null}
    </View>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={styles.loadingWrap} accessibilityRole="progressbar" accessibilityLabel={label}>
      <SkeletonList rows={3} />
      <Text variant="caption" align="center" style={{ marginTop: spacing.md }}>
        {label}
      </Text>
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.state}>
      <View style={[styles.stateIcon, { backgroundColor: colors.redSoft }]}>
        <CircleAlert size={26} color={colors.red} strokeWidth={2} />
      </View>
      <Text variant="h3" align="center" style={{ marginTop: spacing.lg }}>
        Something needs attention
      </Text>
      <Text variant="small" align="center" style={styles.stateDescription}>
        {message}
      </Text>
      {onRetry ? (
        <Button
          label="Try again"
          onPress={onRetry}
          icon={RefreshCw}
          variant="secondary"
          size="sm"
          fullWidth={false}
          style={{ marginTop: spacing.lg }}
        />
      ) : null}
    </View>
  );
}

export function RefreshControlView({
  refreshing,
  onRefresh,
  children,
}: {
  refreshing: boolean;
  onRefresh: () => void;
  // ScrollView clones this element and injects itself as children, so they must be forwarded.
  children?: ReactNode;
}) {
  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={colors.green}
      colors={[colors.green]}
    >
      {children}
    </RefreshControl>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  flex: { flex: 1 },
  padded: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
  },
  header: {
    marginBottom: spacing.xl,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  headerText: {
    flex: 1,
  },
  headerRight: {
    paddingTop: 2,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  pressed: { opacity: 0.65, transform: [{ scale: 0.95 }] },
  state: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
  },
  stateIcon: {
    width: 66,
    height: 66,
    borderRadius: 22,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateDescription: {
    marginTop: spacing.xs,
    maxWidth: 300,
  },
  loadingWrap: {
    paddingVertical: spacing.md,
  },
});
