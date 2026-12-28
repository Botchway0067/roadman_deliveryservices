import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LogIn, Mail } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { AppHeader, Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { getErrorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hapticError, hapticSuccess } from '@/lib/device';
import { homeHrefForRole } from '@/lib/navigation';
import { colors, spacing } from '@/theme';

export default function LoginScreen() {
  const router = useRouter();
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const user = await signIn(email, password);
      hapticSuccess();
      router.replace(homeHrefForRole(user.role) as never);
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
        eyebrow="Sign in"
        title="Welcome back"
        subtitle="Pick up where you left off — orders, offers, and deliveries."
        fallbackHref="/(auth)/welcome"
      />

      {error ? <Notice message={error} tone="error" /> : null}

      <View style={styles.form}>
        <TextField
          label="Email address"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoComplete="email"
          icon={Mail}
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="Your password"
          secure
          autoComplete="current-password"
          returnKeyType="go"
          onSubmitEditing={() => {
            void submit();
          }}
        />
        <Button
          label="Sign in"
          icon={LogIn}
          size="lg"
          loading={loading}
          onPress={() => {
            void submit();
          }}
        />
      </View>

      <View style={styles.forgotRow}>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/(auth)/forgot-password' as never)}
          hitSlop={6}
        >
          <Text variant="smallStrong" color={colors.green}>
            Forgot your password?
          </Text>
        </Pressable>
      </View>

      <View style={styles.footer}>
        <Text variant="small">New to RoadMan?</Text>
        <Pressable
          accessibilityRole="link"
          onPress={() => router.push('/(auth)/register')}
          hitSlop={6}
        >
          <Text variant="smallStrong" color={colors.green}>
            Create an account
          </Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.lg,
    marginTop: spacing.lg,
  },
  forgotRow: {
    alignItems: 'center',
    marginTop: spacing.lg,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs + 2,
    marginTop: spacing.xl,
  },
});
