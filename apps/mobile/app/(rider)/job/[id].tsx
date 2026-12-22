import { useState } from 'react';
import { Image, Linking, Platform, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ImagePickerAsset } from 'expo-image-picker';
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  CircleCheck,
  ImagePlus,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  ShieldCheck,
  Timer,
} from 'lucide-react-native';

import { Button } from '@/components/Button';
import { OtpInput } from '@/components/Field';
import { Notice } from '@/components/Notice';
import { useRiderLocationShare } from '@/components/RiderLocationProvider';
import {
  AppHeader,
  EmptyState,
  ErrorState,
  LoadingState,
  RefreshControlView,
  Screen,
} from '@/components/Screen';
import { Badge, Card, Divider, KeyValueRow, StatusPill } from '@/components/Surface';
import { Text } from '@/components/Text';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess, pickProofImage } from '@/lib/device';
import { formatDate, formatMoney, timeAgo } from '@/lib/format';
import { queryKeys } from '@/lib/query';
import { useRiderJobs } from '@/lib/rider';
import { useToast } from '@/lib/toast';
import { colors, radii, spacing } from '@/theme';
import type { RiderJob } from '@/types/api';

export default function RiderJobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const jobId = String(id ?? '');
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const locationShare = useRiderLocationShare();
  const jobsQuery = useRiderJobs(true);
  const job = (jobsQuery.data ?? []).find((entry) => entry.id === jobId);

  const [pin, setPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [localProofUri, setLocalProofUri] = useState<string | null>(null);

  const updateJobCache = (next: RiderJob) => {
    queryClient.setQueryData<RiderJob[]>(queryKeys.riderJobs, (current) =>
      current?.map((entry) => (entry.id === next.id ? next : entry)),
    );
  };

  const pickupMutation = useMutation({
    mutationFn: async () => {
      const { data } = await api.patch<RiderJob>(`/rider/jobs/${jobId}/status`, {
        status: 'picked_up',
      });
      return data;
    },
    onSuccess: (next) => {
      hapticSuccess();
      updateJobCache(next);
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderJobs });
      toast.show('Order picked up. Deliver, then ask for the customer PIN.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const pinMutation = useMutation({
    mutationFn: async (code: string) => {
      const { data } = await api.post<RiderJob>(`/rider/jobs/${jobId}/verify-pin`, {
        delivery_pin: code,
      });
      return data;
    },
    onSuccess: (next) => {
      hapticSuccess();
      setPin('');
      setPinError(null);
      updateJobCache(next);
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderJobs });
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderOffers });
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderProfile });
      toast.show('Delivery completed. Payout recorded in your earnings.', 'success');
    },
    onError: (error) => {
      hapticError();
      setPinError(getErrorMessage(error));
    },
  });

  const proofMutation = useMutation({
    mutationFn: async (asset: ImagePickerAsset) => {
      const form = new FormData();
      if (Platform.OS === 'web') {
        const response = await fetch(asset.uri);
        const blob = await response.blob();
        form.append('upload', blob, asset.fileName ?? 'delivery-proof.jpg');
      } else {
        form.append(
          'upload',
          {
            uri: asset.uri,
            name: asset.fileName ?? 'delivery-proof.jpg',
            type: asset.mimeType ?? 'image/jpeg',
          } as unknown as Blob,
        );
      }
      const { data } = await api.post<RiderJob>(`/rider/jobs/${jobId}/proof`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return { job: data, uri: asset.uri };
    },
    onSuccess: ({ job: next, uri }) => {
      hapticSuccess();
      setLocalProofUri(uri);
      updateJobCache(next);
      void queryClient.invalidateQueries({ queryKey: queryKeys.riderJobs });
      toast.show('Private proof attached.', 'success');
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const attachProof = async (source: 'camera' | 'library') => {
    try {
      const asset = await pickProofImage(source);
      proofMutation.mutate(asset);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not open the camera.';
      if (message !== 'No photo selected.') toast.show(message, 'error');
    }
  };

  const handleVerify = () => {
    if (pin.length !== 6) {
      setPinError('Enter the 6-digit PIN shown to the customer.');
      return;
    }
    setPinError(null);
    pinMutation.mutate(pin);
  };

  const openPhone = (phone?: string | null) => {
    if (!phone) return;
    void Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`).catch(() => {
      toast.show('Could not open the phone app.', 'error');
    });
  };

  const openNavigation = (latitude?: number | null, longitude?: number | null) => {
    if (latitude == null || longitude == null) return;
    void Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`,
    ).catch(() => {
      toast.show('Could not open maps.', 'error');
    });
  };

  if (jobsQuery.isLoading) {
    return (
      <Screen>
        <AppHeader back title="Delivery" fallbackHref="/(rider)/home" />
        <LoadingState label="Loading delivery…" />
      </Screen>
    );
  }

  if (jobsQuery.isError) {
    return (
      <Screen>
        <AppHeader back title="Delivery" fallbackHref="/(rider)/home" />
        <ErrorState
          message={getErrorMessage(jobsQuery.error)}
          onRetry={() => void jobsQuery.refetch()}
        />
      </Screen>
    );
  }

  if (!job) {
    return (
      <Screen>
        <AppHeader back title="Delivery" fallbackHref="/(rider)/home" />
        <EmptyState
          icon={PackageCheck}
          title="Delivery not found"
          description="This job is not in your active or recent deliveries."
          actionLabel="Back to dashboard"
          onAction={() => router.replace('/(rider)/home' as never)}
        />
      </Screen>
    );
  }

  const delivered = job.status === 'delivered';
  const pickedUp = job.status === 'picked_up';
  const canUploadProof = !delivered;
  const proofDate = job.delivery_proof_uploaded_at;

  const steps = ['Accepted', 'Picked up', 'Delivered'];
  const stepIndex = delivered ? 2 : pickedUp ? 1 : 0;

  return (
    <Screen
      refreshControl={
        <RefreshControlView
          refreshing={jobsQuery.isRefetching}
          onRefresh={() => void jobsQuery.refetch()}
        />
      }
    >
      <AppHeader
        back
        eyebrow={delivered ? 'Completed delivery' : 'Active delivery'}
        title={job.vendor_name}
        subtitle={formatDate(job.created_at)}
        fallbackHref="/(rider)/home"
        right={<StatusPill status={job.status} />}
      />

      {delivered ? (
        <Card style={styles.successCard}>
          <View style={styles.successIcon}>
            <CheckCircle2 size={30} color={colors.green} strokeWidth={2.2} />
          </View>
          <Text variant="h2" align="center" style={{ marginTop: spacing.md }}>
            Delivery completed
          </Text>
          <Text variant="small" align="center" style={{ marginTop: 4 }}>
            The customer PIN was verified and your payout is recorded.
          </Text>
          <Text variant="display" align="center" color={colors.greenDark} style={{ marginTop: spacing.md }}>
            {formatMoney(job.partner_compensation_pesewas ?? 0)}
          </Text>
          {proofDate ? (
            <Badge label={`Proof · ${timeAgo(proofDate)}`} tone="green" />
          ) : (
            <Badge label="No proof attached" tone="gray" />
          )}
        </Card>
      ) : (
        <View style={styles.progress}>
          {steps.map((label, index) => {
            const done = index <= stepIndex;
            return (
              <View key={label} style={styles.progressStep}>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressDot, done && styles.progressDotDone]}>
                    {done ? <CircleCheck size={13} color={colors.white} strokeWidth={3} /> : null}
                  </View>
                  {index < steps.length - 1 ? (
                    <View style={[styles.progressLine, index < stepIndex && styles.progressLineDone]} />
                  ) : null}
                </View>
                <Text
                  variant="caption"
                  color={done ? colors.greenDark : colors.textMuted}
                  style={styles.progressLabel}
                >
                  {label}
                </Text>
              </View>
            );
          })}
        </View>
      )}

      {!delivered && locationShare.status !== 'idle' ? (
        <View style={{ marginBottom: spacing.md }}>
          {locationShare.status === 'sharing' ? (
            <Notice
              tone="success"
              title="Live location sharing on"
              message="The customer can follow your position while this delivery is active. Sharing stops automatically at handover."
            />
          ) : locationShare.status === 'denied' ? (
            <>
              <Notice
                tone="warning"
                title="Location sharing is off"
                message="Allow location access so the customer can track this delivery. Open your device settings to enable it."
              />
              {Platform.OS !== 'web' ? (
                <Button
                  label="Open location settings"
                  icon={MapPin}
                  variant="outline"
                  size="sm"
                  style={{ marginTop: spacing.sm }}
                  onPress={() => {
                    void Linking.openSettings().catch(() => {
                      toast.show('Could not open settings.', 'error');
                    });
                  }}
                />
              ) : (
                <Button
                  label="Try again"
                  variant="outline"
                  size="sm"
                  style={{ marginTop: spacing.sm }}
                  onPress={locationShare.retry}
                />
              )}
            </>
          ) : locationShare.status === 'unavailable' ? (
            <>
              <Notice
                tone="warning"
                title="Location sharing is off"
                message="Turn on location services so the customer can follow this delivery."
              />
              <Button
                label="Try again"
                variant="outline"
                size="sm"
                style={{ marginTop: spacing.sm }}
                onPress={locationShare.retry}
              />
            </>
          ) : (
            <Notice
              tone="info"
              title="Starting live location"
              message="Allow location access to share your position with the customer during this delivery."
            />
          )}
        </View>
      ) : null}

      <View style={styles.earnRow}>
        <View style={styles.earnBlock}>
          <Text variant="label">You earn</Text>
          <Text variant="h2" color={colors.greenDark} style={{ marginTop: 2 }}>
            {formatMoney(job.partner_compensation_pesewas ?? 0)}
          </Text>
        </View>
        <View style={styles.earnBlock}>
          <Text variant="label">Distance</Text>
          <Text variant="h2" style={{ marginTop: 2 }}>
            {job.distance_km != null ? `${job.distance_km.toFixed(1)} km` : '—'}
          </Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text variant="label" style={styles.sectionLabel}>
          Pickup
        </Text>
        <Card style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <View style={styles.detailIcon}>
              <PackageCheck size={18} color={colors.greenDark} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong">{job.vendor_name}</Text>
              <Text variant="small" style={{ marginTop: 2 }}>
                {job.pickup_address ?? 'Ask at the vendor counter'}
              </Text>
            </View>
          </View>
          {job.vendor_phone ? (
            <View style={styles.contactRow}>
              <Button
                label="Call vendor"
                icon={Phone}
                variant="outline"
                size="sm"
                fullWidth={false}
                onPress={() => openPhone(job.vendor_phone)}
              />
            </View>
          ) : null}
          <Divider />
          <KeyValueRow label="Landmark" value={job.pickup_landmark ?? '—'} />
          <KeyValueRow label="Building ref." value={job.pickup_building_reference ?? '—'} />
          {job.pickup_instructions ? (
            <View style={styles.instruction}>
              <Text variant="caption">{job.pickup_instructions}</Text>
            </View>
          ) : null}
        </Card>
      </View>

      <View style={styles.section}>
        <Text variant="label" style={styles.sectionLabel}>
          Deliver to
        </Text>
        <Card style={styles.detailCard}>
          <View style={styles.detailHeader}>
            <View style={[styles.detailIcon, { backgroundColor: colors.amberSoft }]}>
              <MapPin size={18} color={colors.amber} strokeWidth={2.2} />
            </View>
            <View style={styles.flex}>
              <Text variant="bodyStrong">{job.delivery_address}</Text>
              {job.destination_landmark ? (
                <Text variant="small" style={{ marginTop: 2 }}>
                  {job.destination_landmark}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.contactRow}>
            {job.customer_phone ? (
              <Button
                label={job.customer_name ? `Call ${job.customer_name.split(' ')[0]}` : 'Call customer'}
                icon={Phone}
                variant="outline"
                size="sm"
                fullWidth={false}
                onPress={() => openPhone(job.customer_phone)}
              />
            ) : null}
            {job.delivery_latitude != null && job.delivery_longitude != null ? (
              <Button
                label="Navigate"
                icon={Navigation}
                variant="secondary"
                size="sm"
                fullWidth={false}
                onPress={() => openNavigation(job.delivery_latitude, job.delivery_longitude)}
              />
            ) : null}
          </View>
          <Divider />
          <KeyValueRow
            label="Payment"
            value={
              job.payment_method === 'cash'
                ? 'Cash on delivery'
                : job.payment_method === 'momo'
                  ? 'Mobile money'
                  : 'Card'
            }
          />
          <KeyValueRow label="Building" value={job.building_name ?? '—'} />
          <KeyValueRow label="Building ref." value={job.building_reference ?? '—'} />
          <KeyValueRow label="Compound" value={job.compound_name ?? '—'} />
          <KeyValueRow label="Unit / floor" value={[job.unit_number, job.floor].filter(Boolean).join(' · ') || '—'} />
          <KeyValueRow label="Entrance" value={job.entrance ?? '—'} />
          {job.delivery_notes ? (
            <View style={styles.instruction}>
              <Text variant="caption">Customer note: {job.delivery_notes}</Text>
            </View>
          ) : null}
        </Card>
      </View>

      <View style={styles.section}>
        <Text variant="label" style={styles.sectionLabel}>
          Order items
        </Text>
        <Card style={styles.detailCard}>
          {job.items.length === 0 ? (
            <Text variant="small">No item details shared.</Text>
          ) : (
            job.items.map((item, index) => (
              <View
                key={`${item.product_name}-${index}`}
                style={[styles.itemRow, index > 0 && styles.itemRowBorder]}
              >
                <Text variant="smallStrong" style={styles.flex} numberOfLines={2}>
                  {item.product_name}
                </Text>
                <Badge label={`×${item.quantity}`} tone="gray" />
              </View>
            ))
          )}
        </Card>
      </View>

      {!delivered ? (
        <View style={styles.section}>
          <Text variant="label" style={styles.sectionLabel}>
            Delivery photo
          </Text>
          <Card style={styles.detailCard}>
            <View style={styles.proofRow}>
              {localProofUri ? (
                <Image source={{ uri: localProofUri }} style={styles.proofImage} />
              ) : (
                <View style={[styles.proofImage, styles.proofPlaceholder]}>
                  <ImagePlus size={20} color={colors.textMuted} strokeWidth={2} />
                </View>
              )}
              <View style={styles.flex}>
                <Text variant="bodyStrong">
                  {proofDate ? 'Proof attached' : 'Attach private proof'}
                </Text>
                <Text variant="caption" style={{ marginTop: 2 }}>
                  {proofDate
                    ? `Uploaded ${timeAgo(proofDate)}. Visible only to the customer and admins.`
                    : 'Optional but recommended. Never post customer photos publicly.'}
                </Text>
              </View>
            </View>
            {canUploadProof ? (
              <View style={styles.proofActions}>
                <Button
                  label="Camera"
                  icon={Camera}
                  variant="secondary"
                  size="sm"
                  fullWidth={false}
                  loading={proofMutation.isPending}
                  onPress={() => void attachProof('camera')}
                />
                <Button
                  label="Gallery"
                  icon={ImagePlus}
                  variant="outline"
                  size="sm"
                  fullWidth={false}
                  disabled={proofMutation.isPending}
                  onPress={() => void attachProof('library')}
                />
              </View>
            ) : null}
          </Card>
        </View>
      ) : null}

      {!delivered && !pickedUp ? (
        <Button
          label="Mark picked up"
          icon={PackageCheck}
          size="lg"
          loading={pickupMutation.isPending}
          style={{ marginTop: spacing.xl }}
          onPress={() => pickupMutation.mutate()}
        />
      ) : null}

      {pickedUp ? (
        <View style={styles.section}>
          <Text variant="label" style={styles.sectionLabel}>
            Complete delivery
          </Text>
          <Card style={styles.pinCard}>
            <View style={styles.pinHeader}>
              <View style={styles.pinIcon}>
                <ShieldCheck size={18} color={colors.greenDark} strokeWidth={2.2} />
              </View>
              <View style={styles.flex}>
                <Text variant="bodyStrong">Enter the customer PIN</Text>
                <Text variant="caption" style={{ marginTop: 2 }}>
                  Ask the customer to open their order and read the 6-digit code.
                </Text>
              </View>
            </View>
            <View style={{ marginTop: spacing.md }}>
              <OtpInput value={pin} onChange={setPin} error={pinError} />
            </View>
            <Button
              label="Verify & complete"
              icon={CheckCircle2}
              size="lg"
              loading={pinMutation.isPending}
              style={{ marginTop: spacing.md }}
              onPress={handleVerify}
            />
            <View style={styles.pinNote}>
              <Timer size={13} color={colors.textMuted} strokeWidth={2.1} />
              <Text variant="caption" style={styles.flex}>
                PINs expire. If it fails repeatedly, ask the customer to generate a new one.
              </Text>
            </View>
          </Card>
        </View>
      ) : null}

      {delivered ? (
        <>
          <View style={styles.section}>
            <Notice
              tone="success"
              title="Payout recorded"
              message="This delivery now appears in your earnings. New offers keep coming while you are online."
            />
          </View>
          <Button
            label="Back to dashboard"
            icon={ChevronRight}
            size="lg"
            style={{ marginTop: spacing.lg }}
            onPress={() => router.replace('/(rider)/home' as never)}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: {
    marginTop: spacing.xl,
  },
  sectionLabel: {
    marginBottom: spacing.sm,
  },
  successCard: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
  },
  successIcon: {
    width: 62,
    height: 62,
    borderRadius: 22,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: {
    flexDirection: 'row',
    marginBottom: spacing.sm,
  },
  progressStep: {
    flex: 1,
  },
  progressTrack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.skeleton,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressDotDone: {
    backgroundColor: colors.green,
  },
  progressLine: {
    flex: 1,
    height: 2,
    backgroundColor: colors.border,
    marginHorizontal: 4,
  },
  progressLineDone: {
    backgroundColor: colors.green,
  },
  progressLabel: {
    marginTop: 6,
  },
  earnRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  earnBlock: {
    flex: 1,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    padding: spacing.lg,
  },
  detailCard: {
    padding: spacing.md + 2,
  },
  detailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  contactRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  detailIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  instruction: {
    backgroundColor: colors.greenTint,
    borderRadius: radii.md,
    padding: spacing.sm + 2,
    marginTop: spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 1,
  },
  itemRowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  proofRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  proofImage: {
    width: 56,
    height: 56,
    borderRadius: 14,
  },
  proofPlaceholder: {
    backgroundColor: colors.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proofActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  pinCard: {
    padding: spacing.lg,
  },
  pinHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  pinIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.md,
  },
});
