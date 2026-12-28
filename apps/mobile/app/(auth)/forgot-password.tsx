import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ArrowLeft, Mail, Send } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { AppHeader, Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess } from '@/lib/device';
import { colors, spacing } from '@/theme';

type ForgotResponse = { message: string; dev_token?: string | null };

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ForgotResponse | null>(null);

  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter the email address linked to your account.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const { data } = await api.post<ForgotResponse>('/auth/password/forgot', {
        email: email.trim().toLowerCase(),
      });
      hapticSuccess();
      setResult(data);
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
        eyebrow="Account recovery"
        title="Forgot password"
        subtitle="We will email you a secure, single-use link to choose a new password."
        fallbackHref="/(auth)/login"
      />

      {error ? <Notice message={error} tone="error" /> : null}

      {result ? (
        <View style={styles.stack}>
          <Notice message={result.message} tone="success" title="Check your email" />
          <Text variant="small">
            The link expires in 30 minutes. Check your spam or promotions folder if you do not see it.
          </Text>
          {result.dev_token ? (
            <Button
              label="Continue to reset password"
              icon={Send}
              onPress={() =>
                router.push(
                  `/(auth)/reset-password?token=${encodeURIComponent(result.dev_token ?? '')}` as never,
                )
              }
            />
          ) : null}
          <Button
            label="Back to sign in"
            icon={ArrowLeft}
            variant="outline"
            onPress={() => router.replace('/(auth)/login')}
          />
        </View>
      ) : (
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
          <Button
            label="Send reset link"
            icon={Send}
            size="lg"
            loading={loading}
            onPress={() => {
              void submit();
            }}
          />
        </View>
      )}

      {!result ? (
        <Pressable
          accessibilityRole="link"
          style={styles.footer}
          onPress={() => router.replace('/(auth)/login')}
          hitSlop={6}
        >
          <Text variant="smallStrong" color={colors.green}>
            Back to sign in
          </Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: {
    gap: spacing.lg,
    marginTop: spacing.lg,
  },
  stack: {
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  footer: {
    alignItems: 'center',
    marginTop: spacing.xl,
  },
});
