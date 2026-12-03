import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck, Smartphone } from 'lucide-react-native';

import { Button } from './Button';
import { OtpInput, TextField } from './Field';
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

export function PhoneVerificationCard() {
  const { user, refreshUser } = useAuth();
  const toast = useToast();
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);

  const savePhone = useMutation({
    mutationFn: async () => {
      const { data } = await api.patch<AuthUser>('/auth/phone', { phone: phone.trim() });
      return data;
    },
    onSuccess: async () => {
      hapticSuccess();
      setSent(false);
      await refreshUser();
      toast.show('Phone number saved. Send yourself a code to verify it.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const sendCode = useMutation({
    mutationFn: async () => {
      const { data } = await api.post<OtpResponse>('/auth/phone/send-otp');
      return data;
    },
    onSuccess: (data) => {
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
      const { data } = await api.post<AuthUser>('/auth/phone/verify-otp', { code });
      return data;
    },
    onSuccess: async () => {
      hapticSuccess();
      setSent(false);
      setCode('');
      setDevCode(null);
      await refreshUser();
      toast.show('Phone verified.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  if (user?.phone_verified) {
    return (
      <Card style={styles.verifiedCard}>
        <View style={styles.headerRow}>
          <View style={[styles.icon, { backgroundColor: colors.greenSoft }]}>
            <ShieldCheck size={18} color={colors.greenDark} strokeWidth={2.2} />
          </View>
          <View style={styles.flex}>
            <Text variant="bodyStrong">Phone verified</Text>
            <Text variant="small" style={{ marginTop: 2 }}>
              {user.phone ?? 'Verified number'}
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
          <Smartphone size={18} color={colors.amber} strokeWidth={2.2} />
        </View>
        <View style={styles.flex}>
          <Text variant="bodyStrong">Verify your phone number</Text>
          <Text variant="caption" style={{ marginTop: 2 }}>
            Required before placing orders or going online. This keeps fake accounts and fraudulent
            cash orders off RoadMan.
          </Text>
        </View>
      </View>

      <Notice
        tone="warning"
        title="Not verified yet"
        message="Save your number, then request a 6-digit code by SMS or email."
      />

      <TextField
        label="Phone number"
        value={phone}
        onChangeText={setPhone}
        placeholder={user?.phone ?? '024 123 4567'}
        keyboardType="phone-pad"
        hint={user?.phone ? `Saved on file: ${user.phone}` : 'Use the number you can receive SMS on.'}
      />
      <Button
        label="Save number"
        variant="outline"
        size="sm"
        loading={savePhone.isPending}
        disabled={!phone.trim()}
        onPress={() => savePhone.mutate()}
      />

      {user?.phone ? (
        <>
          <Button
            label={sent ? 'Resend code' : 'Send verification code'}
            variant="secondary"
            size="sm"
            loading={sendCode.isPending}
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
                label="Verify phone"
                loading={verifyCode.isPending}
                disabled={code.length !== 6}
                onPress={() => verifyCode.mutate()}
              />
            </View>
          ) : null}
        </>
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
