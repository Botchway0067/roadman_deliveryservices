import { StyleSheet, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { LogOut, ShieldAlert } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { Skeleton } from '@/components/Skeleton';
import { BrandMark } from '@/components/Surface';
import { Text } from '@/components/Text';
import { useAuth } from '@/lib/auth';
import { homeHrefForRole } from '@/lib/navigation';
import { colors, spacing } from '@/theme';

export default function Index() {
  const { user, hydrated, signOut } = useAuth();

  if (!hydrated) return <BootScreen />;
  if (!user) return <Redirect href="/(auth)/welcome" />;
  if (user.role === 'admin') return <AdminNotice onSignOut={signOut} />;
  return <Redirect href={homeHrefForRole(user.role) as never} />;
}

function BootScreen() {
  return (
    <View style={styles.boot}>
      <BrandMark />
      <View style={styles.bootSkeleton} accessibilityLabel="Loading RoadMan">
        <Skeleton width={180} height={13} />
        <Skeleton width={120} height={11} />
        <Skeleton width={150} height={11} />
      </View>
      <Text variant="small" style={{ marginTop: spacing.md }}>
        Preparing your workspace…
      </Text>
    </View>
  );
}

function AdminNotice({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const router = useRouter();
  return (
    <View style={styles.boot}>
      <View style={styles.adminIcon}>
        <ShieldAlert size={28} color={colors.amber} strokeWidth={2.1} />
      </View>
      <Text variant="h2" align="center" style={{ marginTop: spacing.lg }}>
        Administrator account
      </Text>
      <Text variant="small" align="center" style={{ marginTop: spacing.xs, maxWidth: 300 }}>
        System administration is available on the RoadMan web app at /admin. Sign in there to manage
        partners, pricing, and dispatch.
      </Text>
      <Button
        label="Sign out"
        icon={LogOut}
        variant="secondary"
        fullWidth={false}
        style={{ marginTop: spacing.xl }}
        onPress={() => {
          void onSignOut().then(() => router.replace('/(auth)/welcome'));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  boot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    padding: spacing.xl,
  },
  bootSkeleton: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  adminIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
