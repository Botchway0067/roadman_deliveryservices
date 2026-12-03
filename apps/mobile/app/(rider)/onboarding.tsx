import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bike, ShieldCheck } from 'lucide-react-native';

import { Button } from '@/components/Button';
import {
  DELIVERY_MODE_META,
  ModeIconBadge,
  ModeOption,
  ModePicker,
} from '@/components/DeliveryMode';
import { TextField } from '@/components/Field';
import { Notice } from '@/components/Notice';
import {
  AppHeader,
  ErrorState,
  LoadingState,
  Screen,
} from '@/components/Screen';
import { Card, SectionHeader } from '@/components/Surface';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess } from '@/lib/device';
import { queryKeys } from '@/lib/query';
import { useRiderProfile } from '@/lib/rider';
import { useToast } from '@/lib/toast';
import { colors, radii, spacing } from '@/theme';
import type { DeliveryMode, RiderProfile } from '@/types/api';

type Limits = Partial<Record<DeliveryMode, { weight: string; items: string }>>;

const defaultWeight = (mode: DeliveryMode) => String(DELIVERY_MODE_META[mode].defaultWeightKg);
const defaultItems = (mode: DeliveryMode) => String(DELIVERY_MODE_META[mode].defaultItems);

export default function RiderOnboardingScreen() {
  const router = useRouter();
  const profileQuery = useRiderProfile();
  const profile = profileQuery.data;
  const queryClient = useQueryClient();
  const toast = useToast();

  const [initialized, setInitialized] = useState(false);
  const [selected, setSelected] = useState<DeliveryMode[]>([]);
  const [limits, setLimits] = useState<Limits>({});
  const [activeMode, setActiveMode] = useState<DeliveryMode | null>(null);
  const [vehicleType, setVehicleType] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [buildingReference, setBuildingReference] = useState('');
  const [compoundName, setCompoundName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile || initialized) return;
    const modes = profile.modes.map((mode) => mode.mode);
    const nextLimits: Limits = {};
    for (const mode of profile.modes) {
      nextLimits[mode.mode] = {
        weight: String(mode.max_weight_kg),
        items: String(mode.max_item_count),
      };
    }
    setSelected(modes);
    setLimits(nextLimits);
    setActiveMode(profile.active_mode ?? modes[0] ?? null);
    setVehicleType(profile.vehicle_type ?? '');
    setPlateNumber(profile.plate_number ?? '');
    setBuildingReference(profile.building_reference ?? '');
    setCompoundName(profile.compound_name ?? '');
    setInitialized(true);
  }, [profile, initialized]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!activeMode || selected.length === 0) {
        throw new Error('Choose at least one mode and an active mode.');
      }
      const modes = selected.map((mode) => {
        const meta = DELIVERY_MODE_META[mode];
        const existing = profile?.modes.find((entry) => entry.mode === mode);
        const weight = Number(limits[mode]?.weight);
        const items = Number(limits[mode]?.items);
        return {
          mode,
          max_weight_kg: weight > 0 ? weight : existing?.max_weight_kg ?? meta.defaultWeightKg,
          max_item_count:
            items >= 1 ? Math.round(items) : existing?.max_item_count ?? meta.defaultItems,
          allowed_package_sizes:
            existing?.allowed_package_sizes?.length ? existing.allowed_package_sizes : meta.packages,
          licence_reference: existing?.licence_reference ?? null,
          insurance_reference: existing?.insurance_reference ?? null,
          vehicle_reference: existing?.vehicle_reference ?? null,
        };
      });
      const { data } = await api.patch<RiderProfile>('/rider/profile/onboarding', {
        vehicle_type: vehicleType.trim() || null,
        plate_number: plateNumber.trim() || null,
        building_reference: buildingReference.trim() || null,
        compound_name: compoundName.trim() || null,
        active_mode: activeMode,
        modes,
      });
      return data;
    },
    onSuccess: (next) => {
      hapticSuccess();
      queryClient.setQueryData(queryKeys.riderProfile, next);
      toast.show('Setup submitted. Modes are pending admin review.', 'success');
      router.replace('/(rider)/home' as never);
    },
    onError: (error) => {
      hapticError();
      setFormError(getErrorMessage(error));
    },
  });

  const toggleMode = (mode: DeliveryMode) => {
    setFormError(null);
    setSelected((current) => {
      if (current.includes(mode)) {
        const next = current.filter((item) => item !== mode);
        if (activeMode === mode) setActiveMode(next[0] ?? null);
        return next;
      }
      setLimits((prev) => ({
        ...prev,
        [mode]: prev[mode] ?? { weight: defaultWeight(mode), items: defaultItems(mode) },
      }));
      if (!activeMode) setActiveMode(mode);
      return [...current, mode];
    });
  };

  const updateLimit = (mode: DeliveryMode, patch: Partial<{ weight: string; items: string }>) => {
    setLimits((current) => ({
      ...current,
      [mode]: {
        weight: current[mode]?.weight ?? defaultWeight(mode),
        items: current[mode]?.items ?? defaultItems(mode),
        ...patch,
      },
    }));
  };

  const handleSubmit = () => {
    if (selected.length === 0) {
      setFormError('Choose at least one delivery mode.');
      return;
    }
    if (!activeMode || !selected.includes(activeMode)) {
      setFormError('Select which mode you will use right now.');
      return;
    }
    setFormError(null);
    saveMutation.mutate();
  };

  return (
    <Screen>
      <AppHeader
        back
        eyebrow="Rider setup"
        title="Modes & capacity"
        subtitle="Tell dispatch how you deliver and what you can carry."
        fallbackHref="/(rider)/home"
      />

      {profileQuery.isLoading ? (
        <LoadingState label="Loading your rider profile…" />
      ) : profileQuery.isError || !profile ? (
        <ErrorState
          message={getErrorMessage(profileQuery.error)}
          onRetry={() => void profileQuery.refetch()}
        />
      ) : (
        <>
          <SectionHeader title="How you deliver" subtitle="Select every mode you can use." />
          <ModePicker selected={selected} onToggle={toggleMode} />

          {selected.length ? (
            <View style={styles.section}>
              <SectionHeader
                title="Carrying capacity"
                subtitle="Defaults are tuned per mode — adjust for your vehicle."
              />
              <View style={styles.capacityList}>
                {selected.map((mode) => (
                  <Card key={mode} style={styles.capacityCard}>
                    <View style={styles.capacityHeader}>
                      <ModeIconBadge mode={mode} size={38} />
                      <View style={styles.flex}>
                        <Text variant="bodyStrong">{DELIVERY_MODE_META[mode].label}</Text>
                        <Text variant="caption" style={{ marginTop: 1 }}>
                          {DELIVERY_MODE_META[mode].description}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.capacityFields}>
                      <TextField
                        label="Max weight (kg)"
                        value={limits[mode]?.weight ?? ''}
                        onChangeText={(value) =>
                          updateLimit(mode, { weight: value.replace(/[^\d.]/g, '') })
                        }
                        keyboardType="decimal-pad"
                        placeholder={defaultWeight(mode)}
                        style={styles.flex}
                      />
                      <TextField
                        label="Max items"
                        value={limits[mode]?.items ?? ''}
                        onChangeText={(value) =>
                          updateLimit(mode, { items: value.replace(/\D/g, '') })
                        }
                        keyboardType="number-pad"
                        placeholder={defaultItems(mode)}
                        style={styles.flex}
                      />
                    </View>
                  </Card>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <SectionHeader
              title="Active mode"
              subtitle="The mode dispatch matches you with right now."
            />
            {selected.length === 0 ? (
              <Card style={styles.hintCard}>
                <Text variant="small">
                  Select a delivery mode above to choose your active mode.
                </Text>
              </Card>
            ) : (
              <View style={styles.modeList}>
                {selected.map((mode) => (
                  <ModeOption
                    key={mode}
                    mode={mode}
                    selected={activeMode === mode}
                    onPress={() => setActiveMode(mode)}
                  />
                ))}
              </View>
            )}
          </View>

          <View style={styles.section}>
            <SectionHeader title="Vehicle & pickup details" subtitle="Optional, but helps riders and dispatch." />
            <Card style={styles.formCard}>
              <TextField
                label="Vehicle type"
                value={vehicleType}
                onChangeText={setVehicleType}
                placeholder="On foot, bicycle, motorbike, car…"
                autoCapitalize="words"
                maxLength={40}
                icon={Bike}
              />
              <TextField
                label="Plate number"
                value={plateNumber}
                onChangeText={setPlateNumber}
                placeholder="e.g. GX 1234-24"
                autoCapitalize="characters"
                maxLength={40}
                hint="Leave blank if you deliver on foot or by bicycle."
              />
              <TextField
                label="Home building / landmark"
                value={buildingReference}
                onChangeText={setBuildingReference}
                placeholder="e.g. Adenta Housing Down"
                autoCapitalize="words"
                maxLength={80}
              />
              <TextField
                label="Compound name"
                value={compoundName}
                onChangeText={setCompoundName}
                placeholder="e.g. Peace Court"
                autoCapitalize="words"
                maxLength={160}
              />
            </Card>
          </View>

          <Notice
            tone="info"
            title="Admin review"
            message="Submitting setup re-sends your modes for approval. You can go online once your account and active mode are verified."
          />

          {formError ? (
            <View style={styles.formError}>
              <Notice tone="error" message={formError} />
            </View>
          ) : null}

          <Button
            label="Submit setup"
            icon={ShieldCheck}
            size="lg"
            loading={saveMutation.isPending}
            style={{ marginTop: spacing.lg }}
            onPress={handleSubmit}
          />
          <Text variant="caption" align="center" style={{ marginTop: spacing.sm }}>
            Walking riders are welcome — no vehicle required.
          </Text>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: {
    marginTop: spacing.xxl,
  },
  capacityList: {
    gap: spacing.md,
  },
  capacityCard: {
    padding: spacing.md + 2,
    borderRadius: radii.lg,
  },
  capacityHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  capacityFields: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  modeList: {
    gap: spacing.sm + 2,
  },
  hintCard: {
    paddingVertical: spacing.lg,
  },
  formCard: {
    gap: spacing.md,
  },
  formError: {
    marginTop: spacing.md,
  },
});
