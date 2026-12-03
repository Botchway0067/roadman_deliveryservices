import { StyleSheet, View } from 'react-native';
import { Link, Stack } from 'expo-router';
import { Compass } from 'lucide-react-native';

import { Text } from '@/components/Text';
import { colors, spacing } from '@/theme';

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Not found' }} />
      <View style={styles.container}>
        <View style={styles.icon}>
          <Compass size={28} color={colors.green} strokeWidth={2.1} />
        </View>
        <Text variant="h2" style={{ marginTop: spacing.lg }}>
          This route is off the map
        </Text>
        <Text variant="small" align="center" style={{ marginTop: spacing.xs }}>
          The screen you followed does not exist in RoadMan.
        </Text>
        <Link href="/" style={styles.link}>
          Back to RoadMan
        </Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    padding: spacing.xl,
  },
  icon: {
    width: 62,
    height: 62,
    borderRadius: 22,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    marginTop: spacing.xl,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 14,
    backgroundColor: colors.greenSoft,
    color: colors.greenDark,
    fontFamily: 'PlusJakartaSans_700Bold',
    overflow: 'hidden',
  },
});
