import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bike, Building2, Check, ShoppingBag, Store, UserPlus } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { AppHeader, Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { getErrorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hapticError, hapticSuccess, hapticTap } from '@/lib/device';
import { homeHrefForRole } from '@/lib/navigation';
import type { UserRole, VendorCategory } from '@/types/api';
import { colors, radii, spacing } from '@/theme';

type RegisterRole = Extract<UserRole, 'customer' | 'vendor' | 'rider'>;

const ROLES: {
  value: RegisterRole;
  label: string;
  description: string;
  icon: typeof ShoppingBag;
  color: string;
  tint: string;
}[] = [
  {
    value: 'customer',
    label: 'Customer',
    description: 'Order food, medicine, and local goods.',
    icon: ShoppingBag,
    color: colors.green,
    tint: colors.greenSoft,
  },
  {
    value: 'vendor',
    label: 'Vendor',
    description: 'Sell from a kitchen, shop, or pharmacy.',
    icon: Store,
    color: colors.amber,
    tint: colors.amberSoft,
  },
  {
    value: 'rider',
    label: 'Delivery partner',
    description: 'Earn on foot, cycle, moto, or car.',
    icon: Bike,
    color: colors.blue,
    tint: colors.blueSoft,
  },
];

const CATEGORIES: { value: VendorCategory; label: string }[] = [
  { value: 'food', label: 'Food' },
  { value: 'pharmacy', label: 'Pharmacy' },
  { value: 'local_store', label: 'Local store' },
  { value: 'auto_care', label: 'Auto care' },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function RegisterScreen() {
  const router = useRouter();
  const { register } = useAuth();
  const [role, setRole] = useState<RegisterRole>('customer');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState<VendorCategory>('food');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = () => {
    const next: Record<string, string> = {};
    if (fullName.trim().length < 2) next.fullName = 'Enter your full name.';
    if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Enter a valid email address.';
    if (password.length < 8) next.password = 'Use at least 8 characters.';
    if (role === 'vendor' && businessName.trim().length < 2) {
      next.businessName = 'Enter your business name.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async () => {
    setError(null);
    if (!validate()) return;
    setLoading(true);
    try {
      const user = await register({
        email,
        full_name: fullName,
        password,
        phone: phone || null,
        role,
        business_name: role === 'vendor' ? businessName : null,
        vendor_category: role === 'vendor' ? category : null,
      });
      hapticSuccess();
      if (role === 'rider') {
        router.replace('/(rider)/onboarding' as never);
      } else {
        router.replace(homeHrefForRole(user.role) as never);
      }
    } catch (err) {
      hapticError();
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <AppHeader
        back
        eyebrow="Create account"
        title="Join RoadMan"
        subtitle="Choose how you want to use the marketplace. You can add capabilities later."
        fallbackHref="/(auth)/welcome"
      />

      {error ? <Notice message={error} tone="error" /> : null}

      <View style={styles.roles}>
        {ROLES.map((item) => {
          const selected = role === item.value;
          const Icon = item.icon;
          return (
            <Pressable
              key={item.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => {
                hapticTap();
                setRole(item.value);
              }}
              style={({ pressed }) => [
                styles.roleCard,
                selected && { borderColor: item.color, backgroundColor: item.tint },
                pressed && { opacity: 0.85 },
              ]}
            >
              <View style={[styles.roleIcon, { backgroundColor: selected ? colors.card : item.tint }]}>
                <Icon size={20} color={item.color} strokeWidth={2.2} />
              </View>
              <View style={styles.roleText}>
                <Text variant="bodyStrong">{item.label}</Text>
                <Text variant="caption" style={{ marginTop: 1 }}>
                  {item.description}
                </Text>
              </View>
              <View style={[styles.check, selected && { backgroundColor: item.color, borderColor: item.color }]}>
                {selected ? <Check size={12} color={colors.white} strokeWidth={3} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.form}>
        <TextField
          label="Full name"
          value={fullName}
          onChangeText={setFullName}
          placeholder="Ama Mensah"
          autoCapitalize="words"
          autoComplete="name"
          error={errors.fullName}
        />
        <TextField
          label="Email address"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoComplete="email"
          error={errors.email}
        />
        <TextField
          label="Phone number (optional)"
          value={phone}
          onChangeText={setPhone}
          placeholder="+233 20 000 0000"
          keyboardType="phone-pad"
          autoComplete="tel"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="At least 8 characters"
          secure
          autoComplete="new-password"
          error={errors.password}
        />

        {role === 'vendor' ? (
          <>
            <TextField
              label="Business name"
              value={businessName}
              onChangeText={setBusinessName}
              placeholder="RoadMan Kitchen"
              autoCapitalize="words"
              icon={Building2}
              error={errors.businessName}
            />
            <View>
              <Text variant="smallStrong" style={styles.categoryLabel}>
                Vendor category
              </Text>
              <View style={styles.categories}>
                {CATEGORIES.map((item) => {
                  const selected = category === item.value;
                  return (
                    <Pressable
                      key={item.value}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      onPress={() => {
                        hapticTap();
                        setCategory(item.value);
                      }}
                      style={({ pressed }) => [
                        styles.categoryChip,
                        selected && { backgroundColor: colors.greenSoft, borderColor: colors.green },
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <Text
                        variant="smallStrong"
                        color={selected ? colors.greenDark : colors.textSecondary}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </>
        ) : null}

        <Button
          label={role === 'rider' ? 'Continue to rider setup' : 'Create account'}
          icon={UserPlus}
          size="lg"
          loading={loading}
          onPress={() => {
            void submit();
          }}
        />
        <Text variant="caption" align="center" style={{ lineHeight: 18 }}>
          By continuing you agree to RoadMan's terms of service and privacy policy. Delivery partners
          complete verification before receiving offers.
        </Text>
      </View>

      <View style={styles.footer}>
        <Text variant="small">Already have an account?</Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.replace('/(auth)/login')}
          hitSlop={6}
        >
          <Text variant="smallStrong" color={colors.green}>
            Sign in
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  roles: {
    gap: spacing.sm + 2,
    marginTop: spacing.sm,
  },
  roleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
    padding: spacing.md,
  },
  roleIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleText: { flex: 1 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  form: {
    gap: spacing.lg,
    marginTop: spacing.xxl,
  },
  categoryLabel: {
    marginBottom: 6,
    marginLeft: 2,
  },
  categories: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  categoryChip: {
    paddingHorizontal: spacing.md + 2,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    marginTop: spacing.xxl,
  },
});
