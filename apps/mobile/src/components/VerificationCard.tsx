import { StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ImagePickerAsset } from 'expo-image-picker';
import { ShieldCheck, Upload } from 'lucide-react-native';

import { Button } from './Button';
import { Notice } from './Notice';
import { Badge, Card, SectionHeader } from './Surface';
import { Text } from './Text';
import { api, getErrorMessage } from '@/lib/api';
import { hapticError, hapticSuccess, pickKycImage } from '@/lib/device';
import { useToast } from '@/lib/toast';
import {
  VERIFICATION_STATUS_LABEL,
  uploadVerificationDocument,
  verificationKindLabel,
} from '@/lib/verification';
import { colors, spacing } from '@/theme';
import type { VerificationDocument, VerificationOverview } from '@/types/api';

function statusTone(status: VerificationDocument['status']) {
  if (status === 'approved') return 'green' as const;
  if (status === 'pending') return 'amber' as const;
  return 'red' as const;
}

export function VerificationCard({ subtitle }: { subtitle?: string }) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const overviewQuery = useQuery({
    queryKey: ['verification'],
    queryFn: async () => {
      const { data } = await api.get<VerificationOverview>('/verification');
      return data;
    },
  });

  const upload = useMutation({
    mutationFn: ({ kind, asset }: { kind: string; asset: ImagePickerAsset }) =>
      uploadVerificationDocument(kind, asset),
    onSuccess: (document) => {
      hapticSuccess();
      toast.show(`${verificationKindLabel(document.kind)} uploaded for review.`, 'success');
      void queryClient.invalidateQueries({ queryKey: ['verification'] });
    },
    onError: (error) => {
      hapticError();
      toast.show(getErrorMessage(error), 'error');
    },
  });

  const startUpload = async (kind: string) => {
    try {
      const asset = await pickKycImage();
      upload.mutate({ kind, asset });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not open your photos.';
      if (message !== 'No photo selected.') toast.show(message, 'error');
    }
  };

  const overview = overviewQuery.data;
  const kinds: string[] = [];
  overview?.required.forEach((kind) => kinds.push(kind));
  overview?.documents.forEach((document) => {
    if (!kinds.includes(document.kind)) kinds.push(document.kind);
  });

  return (
    <View style={styles.section}>
      <SectionHeader
        title="KYC verification"
        subtitle={
          subtitle
          ?? 'Upload clear photos of your documents. An admin reviews each one before you are approved.'
        }
      />

      {overviewQuery.isLoading ? (
        <Card>
          <Text variant="small">Loading your documents…</Text>
        </Card>
      ) : overviewQuery.isError ? (
        <Notice
          tone="error"
          title="Could not load verification"
          message={getErrorMessage(overviewQuery.error)}
        />
      ) : (
        <View style={styles.list}>
          {kinds.map((kind) => {
            const document = overview?.documents.find((item) => item.kind === kind) ?? null;
            const required = overview?.required.includes(kind);
            const busy = upload.isPending && upload.variables?.kind === kind;
            return (
              <Card key={kind} style={styles.rowCard}>
                <View style={styles.rowHeader}>
                  <View style={styles.flex}>
                    <Text variant="bodyStrong">{verificationKindLabel(kind)}</Text>
                    <Text variant="caption" style={{ marginTop: 2 }}>
                      {required ? 'Required' : 'Optional'} · JPEG or PNG photo
                    </Text>
                  </View>
                  <Badge
                    label={document ? VERIFICATION_STATUS_LABEL[document.status] ?? document.status : 'Not uploaded'}
                    tone={document ? statusTone(document.status) : 'gray'}
                  />
                </View>
                {document?.status === 'rejected' && document.review_note ? (
                  <Text variant="caption" color={colors.red} style={{ marginTop: spacing.xs }}>
                    Rejected: {document.review_note}
                  </Text>
                ) : null}
                <Button
                  label={document ? 'Replace photo' : 'Upload photo'}
                  icon={Upload}
                  variant="outline"
                  size="sm"
                  loading={busy}
                  style={{ marginTop: spacing.sm }}
                  onPress={() => void startUpload(kind)}
                />
              </Card>
            );
          })}

          {overview?.missing.length ? (
            <Notice
              tone="warning"
              title="Awaiting admin approval"
              message={overview.missing.join(', ')}
            />
          ) : (
            <Notice
              tone="success"
              title="Documents approved"
              message="Your required KYC documents have been approved."
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: {
    marginTop: spacing.xl,
  },
  list: {
    gap: spacing.sm + 2,
    marginTop: spacing.md,
  },
  rowCard: {
    gap: spacing.xs,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
});
