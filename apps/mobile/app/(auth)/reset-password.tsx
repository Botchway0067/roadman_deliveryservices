import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, KeyRound, Lock } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { AppHeader, Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess } from '@/lib/device';
import { colors, spacing } from '@/theme';

export default function ResetPasswordScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string }>();
  const initialToken = typeof params.token === 'string' ? params.token : '';
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async () => {
    if (!token.trim()) {
      setError('Enter the reset token from your email link.');
      return;
    }
    if (password.length < 8) {
      setError('Use at least 8 characters for your new password.');
      return;
    }
    if (password !== confirm) {
      setError('The passwords do not match.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await api.post('/auth/password/reset', {
        token: token.trim(),
        new_password: password,
      });
      hapticSuccess();
      setDone(true);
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
        eyebrow="Account security"
        title="Reset password"
        subtitle="Choose a new password for your RoadMan account."
        fallbackHref="/(auth)/login"
      />

      {error ? <Notice message={error} tone="error" /> : null}

      {done ? (
        <View style={styles.stack}>
          <Notice
            message="Password updated. You can now sign in with your new password."
            tone="success"
            title="All set"
          />
          <Button
            label="Go to sign in"
            icon={ArrowRight}
            size="lg"
            onPress={() => router.replace('/(auth)/login')}
          />
        </View>
      ) : (
        <View style={styles.form}>
          <TextField
            label="Reset token"
            value={token}
            onChangeText={setToken}
            placeholder="Paste the token from your email link"
            autoCapitalize="none"
            autoComplete="off"
            icon={KeyRound}
            hint="If you opened a reset link, the token is filled in automatically."
          />
          <TextField
            label="New password"
            value={password}
            onChangeText={setPassword}
            placeholder="At least 8 characters"
            secure
            autoComplete="new-password"
            icon={Lock}
          />
          <TextField
            label="Confirm new password"
            value={confirm}
            onChangeText={setConfirm}
            placeholder="Repeat your new password"
            secure
            autoComplete="new-password"
            returnKeyType="go"
            onSubmitEditing={() => {
              void submit();
            }}
          />
          <Button
            label="Update password"
            icon={ArrowRight}
            size="lg"
            loading={loading}
            onPress={() => {
              void submit();
            }}
          />
          <Text variant="caption" align="center">
            Reset links expire after 30 minutes and can only be used once.
          </Text>
        </View>
      )}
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
});
