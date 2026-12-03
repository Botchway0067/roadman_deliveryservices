import { Redirect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowRight, Footprints, MapPin, ShieldCheck, Sparkles, Bike, Zap } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { BrandMark } from '@/components/Surface';
import { Text } from '@/components/Text';
import { useAuth } from '@/lib/auth';
import { homeHrefForRole } from '@/lib/navigation';
import { colors, fonts, radii, shadows, spacing } from '@/theme';

const MODES = [
  { icon: Footprints, label: 'Walk' },
  { icon: Bike, label: 'Cycle' },
  { icon: Zap, label: 'Moto' },
];

export default function WelcomeScreen() {
  const router = useRouter();
  const { user } = useAuth();

  if (user) return <Redirect href={homeHrefForRole(user.role) as never} />;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.topBar}>
        <BrandMark />
        <View style={styles.localPill}>
          <MapPin size={13} color={colors.greenDark} strokeWidth={2.4} />
          <Text style={styles.localText}>Local</Text>
        </View>
      </View>

      <View style={styles.hero}>
        <LinearGradient
          colors={[colors.greenDark, colors.green, '#0C9B6E']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroGlowOne} />
          <View style={styles.heroGlowTwo} />
          <View style={styles.heroBadge}>
            <Sparkles size={13} color={colors.white} strokeWidth={2.4} />
            <Text style={styles.heroBadgeText}>Anyone can deliver</Text>
          </View>
          <Text style={styles.heroTitle}>Your city,{'\n'}delivered by people nearby.</Text>
          <Text style={styles.heroBody}>
            Order from local vendors or earn on foot, by cycle, moto, or car — with clear offers
            before you accept.
          </Text>
          <View style={styles.modeRow}>
            {MODES.map(({ icon: Icon, label }) => (
              <View key={label} style={styles.modePill}>
                <Icon size={15} color={colors.white} strokeWidth={2.3} />
                <Text style={styles.modeText}>{label}</Text>
              </View>
            ))}
          </View>
        </LinearGradient>
      </View>

      <View style={styles.features}>
        <Feature
          icon={ShieldCheck}
          title="Secure handoff"
          body="Six-digit delivery PIN and private photo proof on every order."
        />
        <Feature
          icon={MapPin}
          title="Matched nearby"
          body="Riders only see offers that fit their mode and current location."
        />
      </View>

      <View style={styles.actions}>
        <Button
          label="Create an account"
          icon={ArrowRight}
          size="lg"
          onPress={() => router.push('/(auth)/register')}
        />
        <Button
          label="I already have an account"
          variant="outline"
          size="lg"
          onPress={() => router.push('/(auth)/login')}
        />
        <Text variant="caption" align="center" style={{ marginTop: spacing.xs }}>
          Customers, vendors, and delivery partners all start here.
        </Text>
      </View>
    </SafeAreaView>
  );
}

function Feature({
  icon: Icon,
  title,
  body,
}: {
  icon: typeof ShieldCheck;
  title: string;
  body: string;
}) {
  return (
    <View style={styles.feature}>
      <View style={styles.featureIcon}>
        <Icon size={18} color={colors.green} strokeWidth={2.2} />
      </View>
      <View style={styles.featureText}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="small" style={{ marginTop: 1 }}>
          {body}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  localPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.greenSoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  localText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.greenDark,
  },
  hero: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  heroCard: {
    borderRadius: radii.xxl,
    padding: spacing.xxl,
    overflow: 'hidden',
    ...shadows.floating,
  },
  heroGlowOne: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.10)',
    top: -80,
    right: -60,
  },
  heroGlowTwo: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.07)',
    bottom: -60,
    left: -40,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  heroBadgeText: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    color: colors.white,
    letterSpacing: 0.2,
  },
  heroTitle: {
    fontFamily: fonts.extrabold,
    fontSize: 32,
    lineHeight: 38,
    letterSpacing: -1.1,
    color: colors.white,
    marginTop: spacing.lg,
  },
  heroBody: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 21,
    color: 'rgba(255,255,255,0.86)',
    marginTop: spacing.md,
    maxWidth: 320,
  },
  modeRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  modeText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: colors.white,
  },
  features: {
    gap: spacing.md,
    marginBottom: spacing.xl,
  },
  feature: {
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.lg,
    padding: spacing.md + 2,
  },
  featureIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureText: { flex: 1 },
  actions: {
    gap: spacing.sm + 4,
  },
});
