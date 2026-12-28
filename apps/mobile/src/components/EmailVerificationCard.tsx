import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { Mail, ShieldCheck } from 'lucide-react-native';

import { Button } from './Button';
import { OtpInput } from './Field';
import { Notice } from './Notice';
import { Badge, Card } from './Surface';
import { Text } from './Text';
import { api, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hapticError, hapticSuccess } from '@/lib/device';
import { useToast } from '@/lib/toast';
import { colors, spacing } from '@/theme';
import type { AuthUser } from '@/types/api';

type OtpResponse = { message: string; expires_at: string; dev_code?: string | null };

export function EmailVerificationCard() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);

  const sendCode = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<OtpResponse>('/auth/email/send-otp');
      return data;
    },
    onSuccess: (data) => {
      hapticSuccess();
      setSent(true);
      setDevCode(data.dev_code ?? null);
      toast.show(data.message || 'Verification code sent.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const verifyCode = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<AuthUser>('/auth/email/verify-otp', { code });
      return data;
    },
    onSuccess: async () => {
      hapticSuccess();
      setSent(false);
      setCode('');
      setDevCode(null);
      await refreshUser();
      toast.show('Email verified.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  if (user?.email_verified) {
    return (
      <Card style={styles.verifiedCard}>
        <View style={styles.headerRow}>
          <View style={[styles.icon, { backgroundColor: colors.greenSoft }]}>
            <ShieldCheck size={18} color={colors.greenDark} strokeWidth={2.2} />
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">Email verified</Text>
            <Text variant="small" style={{ marginTop: 2 }}>
              {user.email ?? 'Verified email'}
            </Text>
          </View>
          <Badge label="Verified" tone="green" icon={ShieldCheck} />
        </View>
      </Card>
    );
  }

  return (
    <Card style={styles.card}>
      <View style={styles.headerRow}>
        <View style={[styles.icon, { backgroundColor: colors.amberSoft }]}>
          <Mail size={18} color={colors.amber} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">Verify your email address</Text>
          <Text variant="caption" style={{ marginTop: 2 }}>
            Required before placing orders or going online. We will send a 6-digit code to{' '}
            {user?.email ?? 'your email'}.
          </Text>
        </View>
      </View>

      <Notice
        tone="warning"
        title="Not verified yet"
        message="Request a 6-digit code by email and enter it below. Check your spam folder if it does not arrive."
      />

      <Button
        label={sent ? 'Resend code' : 'Send verification code'}
        variant="secondary"
        size="sm"
        loading={sendCode.isPending}
        disabled={!user?.email}
        onPress={() => sendCode.mutate()}
      />

      {devCode ? (
        <Text variant="caption" align="center">
          Dev code: {devCode}
        </Text>
      ) : null}

      {sent ? (
        <View style={styles.codeBlock}>
          <Text variant="smallStrong">Enter the 6-digit code</Text>
          <OtpInput value={code} onChange={setCode} autoFocus />
          <Button
            label="Verify email"
            loading={verifyCode.isPending}
            disabled={code.length !== 6}
            onPress={() => verifyCode.mutate()}
          />
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  verifiedCard: {
    marginTop: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeBlock: {
    gap: spacing.sm,
  },
});
