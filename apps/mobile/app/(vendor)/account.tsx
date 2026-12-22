import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LogOut, MapPin, Save, ShieldCheck, Store } from 'lucide-react-native';

import { Button } from '@/components/Button';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { NotificationSettingsCard } from '@/components/NotificationSettingsCard';
import { PhoneVerificationCard } from '@/components/PhoneVerificationCard';
import {
  AppHeader,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Avatar, Badge, Card, Divider, KeyValueRow } from '@/components/Surface';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getCurrentCoordinates, hapticError, hapticSuccess } from '@/lib/device';
import { categoryLabel } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useToast } from '@/lib/toast';
import { useVendorProfile } from '@/lib/vendor';
import { colors, spacing } from '@/theme';
import type { VendorProfile } from '@/types/api';
import { VerificationCard } from '@/components/VerificationCard';

export default function VendorAccountScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const profileQuery = useVendorProfile();
  const profile = profileQuery.data;

  const [initialized, setInitialized] = useState(false);
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [instructions, setInstructions] = useState('');
  const [buildingName, setBuildingName] = useState('');
  const [buildingRef, setBuildingRef] = useState('');
  const [compound, setCompound] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!profile || initialized) return;
    setAddress(profile.address ?? '');
    setLandmark(profile.pickup_landmark ?? '');
    setInstructions(profile.pickup_instructions ?? '');
    setBuildingName(profile.building_name ?? '');
    setBuildingRef(profile.building_reference ?? '');
    setCompound(profile.compound_name ?? '');
    setCoords(
      profile.pickup_latitude != null && profile.pickup_longitude != null
        ? { latitude: profile.pickup_latitude, longitude: profile.pickup_longitude }
        : null,
    );
    setInitialized(true);
  }, [profile, initialized]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!address.trim()) {
        throw new Error('Add your street address so riders can find the store.');
      }
      const { data } = await api.patch<VendorProfile>('/vendor/profile/pickup', {
        address: address.trim(),
        pickup_latitude: coords?.latitude ?? null,
        pickup_longitude: coords?.longitude ?? null,
        pickup_landmark: landmark.trim() || null,
        pickup_instructions: instructions.trim() || null,
        building_name: buildingName.trim() || null,
        building_reference: buildingRef.trim() || null,
        compound_name: compound.trim() || null,
      });
      return data;
    },
    onSuccess: (next) => {
      hapticSuccess();
      queryClient.setQueryData(queryKeys.vendorProfile, next);
      toast.show('Pickup details saved.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const captureGps = async () => {
    setLocating(true);
    try {
      const position = await getCurrentCoordinates();
      setCoords(position);
      toast.show('Pickup GPS captured. Save to apply.', 'success');
    } catch (error) {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    } finally {
      setLocating(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
      router.replace('/(auth)/welcome');
    } finally {
      setSigningOut(false);
    }
  };

  const commission =
    profile != null
      ? `${(Number(profile.commission_rate) * 100).toFixed(1)}%`
      : '—';

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={profileQuery.isRefetching}
          onRefresh={() => void profileQuery.refetch()}
        />
      }
    >
      <AppHeader
        eyebrow="Storefront"
        title="Account"
        subtitle="Pickup details and storefront status."
      />

      {profileQuery.isLoading ? (
        <LoadingState label="Loading your storefront…" />
      ) : profileQuery.isError || !profile ? (
        <ErrorState
          message={getErrorMessage(profileQuery.error)}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : (
        <>
          <Card>
            <View style={styles.identityRow}>
              <Avatar name={profile.name} size={56} />
              <View style={styles.flex}>
                <Text variant="h2">{profile.name}</Text>
                <Text variant="small" style={{ marginTop: 2 }}>
                  {categoryLabel(profile.category)}
                </Text>
                <View style={styles.badgeRow}>
                  <Badge
                    label={profile.is_verified ? 'Verified' : 'Pending verification'}
                    tone={profile.is_verified ? 'green' : 'amber'}
                    icon={ShieldCheck}
                  />
                  <Badge
                    label={profile.is_active ? 'Active' : 'Inactive'}
                    tone={profile.is_active ? 'green' : 'gray'}
                  />
                </View>
              </View>
            </View>
            <Divider />
            <KeyValueRow label="Owner" value={user?.full_name ?? '—'} />
            <KeyValueRow label="Email" value={user?.email ?? '—'} />
            <KeyValueRow label="Storefront slug" value={profile.slug} />
            <KeyValueRow label="Platform commission" value={commission} />
          </Card>

          <PhoneVerificationCard />
          <NotificationSettingsCard />

          <VerificationCard subtitle="Upload your business registration, category licence, and a premises photo. Admins approve these before your store is verified." />

          {!profile.is_verified ? (
            <View style={styles.notice}>
              <Notice
                tone="warning"
                title="Verification pending"
                message="An admin reviews new storefronts before they appear in the customer app."
              />
            </View>
          ) : null}

          <View style={styles.section}>
            <Text variant="h2">Pickup details</Text>
            <Text variant="small" style={{ marginTop: 2 }}>
              Riders use these details to collect orders. Keep them precise.
            </Text>

            <Card style={styles.formCard}>
              <TextField
                label="Street address"
                value={address}
                onChangeText={setAddress}
                placeholder="e.g. 12 Kofi Avenue, East Legon"
                autoCapitalize="sentences"
                maxLength={255}
                icon={Store}
              />
              <TextField
                label="Pickup landmark"
                value={landmark}
                onChangeText={setLandmark}
                placeholder="e.g. Opposite the green pharmacy"
                autoCapitalize="sentences"
                maxLength={255}
              />
              <TextField
                label="Pickup instructions"
                value={instructions}
                onChangeText={setInstructions}
                placeholder="e.g. Use the side gate, ask for Ama"
                autoCapitalize="sentences"
                multiline
                maxLength={1000}
              />
              <TextField
                label="Building name"
                value={buildingName}
                onChangeText={setBuildingName}
                autoCapitalize="words"
                maxLength={160}
              />
              <TextField
                label="Building reference"
                value={buildingRef}
                onChangeText={setBuildingRef}
                autoCapitalize="sentences"
                maxLength={80}
              />
              <TextField
                label="Compound"
                value={compound}
                onChangeText={setCompound}
                autoCapitalize="words"
                maxLength={160}
              />
            </Card>

            <Card style={styles.gpsCard}>
              <View style={styles.gpsHeader}>
                <View style={styles.gpsIcon}>
                  <MapPin size={18} color={colors.greenDark} strokeWidth={2.2} />
                </View>
                <View style={styles.flex}>
                  <Text variant="bodyStrong">
                    {coords ? 'Pickup GPS attached' : 'No pickup GPS yet'}
                  </Text>
                  <Text variant="caption" style={{ marginTop: 2 }}>
                    {coords
                      ? `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
                      : 'Quotes and dispatch rely on accurate pickup coordinates.'}
                  </Text>
                </View>
              </View>
              <Button
                label={coords ? 'Recapture pickup GPS' : 'Capture pickup GPS'}
                icon={MapPin}
                variant="secondary"
                size="sm"
                loading={locating}
                style={{ marginTop: spacing.md }}
                onPress={() => void captureGps()}
              />
            </Card>

            <Button
              label="Save pickup details"
              icon={Save}
              size="lg"
              loading={saveMutation.isPending}
              style={{ marginTop: spacing.md }}
              onPress={() => saveMutation.mutate()}
            />
          </View>

          <Button
            label="Sign out"
            icon={LogOut}
            variant="danger"
            loading={signingOut}
            style={{ marginTop: spacing.xl }}
            onPress={() => void handleSignOut()}
          />

          <Text variant="caption" align="center" style={{ marginTop: spacing.lg }}>
            RoadMan Delivery · Vendor partner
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
  notice: {
    marginTop: spacing.md,
  },
  section: {
    marginTop: spacing.xl,
  },
  formCard: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  gpsCard: {
    marginTop: spacing.md,
    padding: spacing.md + 2,
  },
  gpsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  gpsIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
