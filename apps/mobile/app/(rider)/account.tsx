import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, MapPin, RefreshCw, ShieldCheck, UserRound } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { DELIVERY_MODE_META, ModeOption } from '@/components/DeliveryMode';
import { Notice } from '@/components/Notice';
import { NotificationSettingsCard } from '@/components/NotificationSettingsCard';
import { PhoneVerificationCard } from '@/components/PhoneVerificationCard';
import { ErrorState, LoadingState, RefreshControlView, Screen, AppHeader } from '@/components/Screen';
import {
  Avatar,
  Badge,
  Card,
  Divider,
  KeyValueRow,
  SectionHeader,
  StatusPill,
} from '@/components/Surface';
import { Text } from '@/components/Text';
import { VerificationCard } from '@/components/VerificationCard';
import { api, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { hapticError, hapticSuccess } from '@/lib/device';
import { timeAgo } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useRiderProfile } from '@/lib/rider';
import { useToast } from '@/lib/toast';
import { colors, radii, spacing } from '@/theme';
import type { DeliveryMode, RiderProfile } from '@/types/api';

export default function RiderAccountScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const profileQuery = useRiderProfile();
  const profile = profileQuery.data;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);

  const modeMutation = useMutation({
    mutationFn: async (mode: DeliveryMode) => {
      const { data } = await api.patch<RiderProfile>('/rider/profile/mode', {
        active_mode: mode,
      });
      return data;
    },
    onSuccess: (next, mode) => {
      hapticSuccess();
      queryClient.setQueryData(queryKeys.riderProfile, next);
      toast.show(`${DELIVERY_MODE_META[mode].label} is now your active mode.`, 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/(auth)/welcome');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={profileQuery.isRefetching}
          onRefresh={() => void profileQuery.refetch()}
        />
      }
    >
      <AppHeader eyebrow="Partner account" title="Account" subtitle="Profile, modes, and verification." />

      {profileQuery.isLoading ? (
        <LoadingState label="Loading your account…" />
      ) : profileQuery.isError || !profile ? (
        <ErrorState
          message={getErrorMessage(profileQuery.error)}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : (
        <>
          <Card>
            <View style={styles.identityRow}>
              <Avatar name={user?.full_name} size={56} />
              <View style={styles.flex}>
                <Text variant="h2">{user?.full_name}</Text>
                <Text variant="small" style={{ marginTop: 2 }}>
                  {user?.email}
                </Text>
                <View style={styles.badgeRow}>
                  <Badge label="Rider" tone="green" icon={UserRound} />
                  <Badge
                    label={profile.is_verified ? 'Verified' : 'Pending verification'}
                    tone={profile.is_verified ? 'green' : 'amber'}
                    icon={ShieldCheck}
                  />
                </View>
              </View>
            </View>
            <Divider />
            <KeyValueRow
              label="Availability"
              value={
                <Badge
                  label={profile.is_available ? 'Online' : 'Offline'}
                  tone={profile.is_available ? 'green' : 'gray'}
                />
              }
            />
            <KeyValueRow
              label="Active mode"
              value={
                profile.active_mode ? (
                  DELIVERY_MODE_META[profile.active_mode].label
                ) : (
                  'Not selected'
                )
              }
            />
            <KeyValueRow label="Vehicle" value={profile.vehicle_type ?? '—'} />
            <KeyValueRow label="Plate number" value={profile.plate_number ?? '—'} />
            <KeyValueRow label="Home reference" value={profile.building_reference ?? '—'} />
            <KeyValueRow label="Compound" value={profile.compound_name ?? '—'} />
            <KeyValueRow
              label="Location"
              value={
                profile.latitude != null && profile.longitude != null
                  ? `${profile.latitude.toFixed(4)}, ${profile.longitude.toFixed(4)}`
                  : 'Not shared yet'
              }
            />
            <KeyValueRow
              label="Last location update"
              value={timeAgo(profile.location_updated_at)}
            />
          </Card>

          <PhoneVerificationCard />
          <NotificationSettingsCard />

          <VerificationCard subtitle="Upload your Ghana Card, selfie, and vehicle documents for moto or driving. Admins approve these before you can go online." />

          {!profile.is_verified ? (
            <View style={styles.noticeBlock}>
              <Notice
                tone="warning"
                title="Verification pending"
                message="An admin reviews rider accounts and modes. You can still prepare your modes below."
              />
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionHeader
              title="Delivery modes"
              subtitle="Tap an approved mode to make it active. Walking is perfect for short local runs."
            />
            {profile.modes.length === 0 ? (
              <Card style={styles.emptyModes}>
                <Text variant="bodyStrong">No modes yet</Text>
                <Text variant="small" align="center" style={{ marginTop: 4 }}>
                  Add walking, cycling, moto, or driving before you can go online.
                </Text>
              </Card>
            ) : (
              <View style={styles.modeList}>
                {profile.modes.map((mode) => {
                  const meta = DELIVERY_MODE_META[mode.mode];
                  const isActive = profile.active_mode === mode.mode && mode.status === 'approved';
                  const canUse = mode.status === 'approved' && !isActive;
                  return (
                    <ModeOption
                      key={mode.id}
                      mode={mode.mode}
                      selected={isActive}
                      disabled={!canUse || modeMutation.isPending}
                      subtitle={`${meta.label} · up to ${mode.max_weight_kg} kg · ${mode.max_item_count} items`}
                      onPress={() => modeMutation.mutate(mode.mode)}
                      right={
                        isActive ? (
                          <Badge label="Active" tone="green" />
                        ) : (
                          <StatusPill status={mode.status} />
                        )
                      }
                    />
                  );
                })}
              </View>
            )}
            <Button
              label="Update rider setup"
              icon={ShieldCheck}
              variant="secondary"
              style={{ marginTop: spacing.md }}
              onPress={() => router.push('/(rider)/onboarding' as never)}
            />
            <Text variant="caption" style={{ marginTop: spacing.sm }}>
              Submitting setup again re-sends your modes for admin review.
            </Text>
          </View>

          <Card style={[styles.locationCard, { marginTop: spacing.xl }]}>
            <View style={styles.locationHeader}>
              <View style={styles.locationIcon}>
                <MapPin size={18} color={colors.greenDark} strokeWidth={2.2} />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong">Operational location</Text>
                <Text variant="caption" style={{ marginTop: 2 }}>
                  Shared for nearby offers while online, and with the customer only during an active delivery.
                </Text>
              </View>
            </View>
          </Card>

          <Button
            label="Refresh profile"
            icon={RefreshCw}
            variant="outline"
            style={{ marginTop: spacing.lg }}
            onPress={() => void profileQuery.refetch()}
          />

          <Button
            label="Sign out"
            icon={LogOut}
            variant="danger"
            loading={signingOut}
            style={{ marginTop: spacing.sm }}
            onPress={() => void handleSignOut()}
          />

          <Text variant="caption" align="center" style={{ marginTop: spacing.xl }}>
            RoadMan Delivery · Rider partner
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  noticeBlock: {
    marginTop: spacing.md,
  },
  section: {
    marginTop: spacing.xl,
  },
  modeList: {
    gap: spacing.sm + 2,
  },
  emptyModes: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  locationCard: {
    padding: spacing.md + 2,
  },
  locationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  locationIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
